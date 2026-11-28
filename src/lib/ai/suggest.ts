import { prisma } from "@/lib/db";
import { inferAccountType } from "@/lib/account-type";
import { equalsCI } from "@/lib/db-compat";

export type AccountSuggestion = {
  debitAccountName?: string;
  creditAccountName?: string;
  reason: string;
};

const RULES: { test: RegExp; debit: string; credit: string }[] = [
  { test: /petrol|fuel|diesel/i, debit: "Petrol Expense", credit: "Cash" },
  { test: /electric|wrd|k-electric|lesco|mepco/i, debit: "Electricity Expense", credit: "Bank" },
  { test: /salary|wages|payroll/i, debit: "Salaries Expense", credit: "Bank" },
  { test: /rent/i, debit: "Rent Expense", credit: "Bank" },
  { test: /purchase|supplier|vendor bill/i, debit: "Purchases", credit: "Accounts Payable" },
  { test: /sale|customer|invoice received cash/i, debit: "Cash", credit: "Sales" },
  { test: /bank (transfer|deposit)|deposited/i, debit: "Bank", credit: "Cash" },
  { test: /withdraw|cash from bank/i, debit: "Cash", credit: "Bank" },
  { test: /freight|shipping|courier/i, debit: "Freight Expense", credit: "Cash" },
  { test: /repair|maintenance/i, debit: "Repair & Maintenance", credit: "Cash" },
  { test: /internet|phone|ptcl|jazz/i, debit: "Telephone & Internet", credit: "Bank" },
];

export async function suggestAccounts(input: {
  narration?: string;
  vendorName?: string;
  voucherType?: string;
}): Promise<AccountSuggestion> {
  const text = `${input.narration ?? ""} ${input.vendorName ?? ""}`;
  const rule = RULES.find((r) => r.test.test(text));

  if (rule) {
    return {
      debitAccountName: rule.debit,
      creditAccountName: rule.credit,
      reason: "Matched from narration keywords",
    };
  }

  if (input.voucherType === "PAYMENT") {
    return {
      debitAccountName: "Miscellaneous Expense",
      creditAccountName: "Bank",
      reason: "Payment voucher default: expense vs bank",
    };
  }
  if (input.voucherType === "RECEIPT") {
    return {
      debitAccountName: "Cash",
      creditAccountName: "Sales",
      reason: "Receipt voucher default: cash vs sales",
    };
  }
  if (input.voucherType === "CONTRA") {
    return {
      debitAccountName: "Cash",
      creditAccountName: "Bank",
      reason: "Contra voucher default: cash vs bank",
    };
  }

  if (input.vendorName) {
    const prior = await prisma.voucher.findFirst({
      where: {
        vendorName: equalsCI(input.vendorName),
        isDeleted: false,
        status: { in: ["APPROVED", "POSTED"] },
      },
      include: { entries: { include: { account: true }, orderBy: { lineNumber: "asc" } } },
      orderBy: { date: "desc" },
    });
    if (prior?.entries.length) {
      const debit = prior.entries.find((e) => Number(e.debit) > 0)?.account.name;
      const credit = prior.entries.find((e) => Number(e.credit) > 0)?.account.name;
      return {
        debitAccountName: debit,
        creditAccountName: credit,
        reason: `Based on previous vouchers for ${input.vendorName}`,
      };
    }
  }

  return {
    reason: inferAccountType(text) === "EXPENSE"
      ? "No strong match; review expense vs cash"
      : "No strong match",
  };
}

export function generateNarration(input: {
  vendorName?: string | null;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  amount?: number | null;
  textHint?: string | null;
}) {
  const parts = [];
  if (input.vendorName) parts.push(`Being payment / bill of ${input.vendorName}`);
  else if (input.textHint) parts.push(input.textHint.slice(0, 80));
  else parts.push("Being accounting entry");

  if (input.invoiceNumber) parts.push(`against invoice ${input.invoiceNumber}`);
  if (input.invoiceDate) parts.push(`dated ${input.invoiceDate}`);
  if (input.amount) {
    parts.push(`for ${input.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}`);
  }
  return `${parts.join(" ")}.`;
}
