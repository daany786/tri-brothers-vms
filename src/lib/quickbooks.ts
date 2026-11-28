import { prisma } from "@/lib/db";
import { buildVoucherWhere, type VoucherListFilters } from "@/lib/vouchers";
import { formatDateDmY, formatDateMdY, roundMoney } from "@/lib/utils";
import { logActivity } from "@/lib/activity";

type QbVoucher = {
  id: string;
  journalNumber: string;
  date: Date;
  narration: string;
  vendorName: string | null;
  referenceNumber: string | null;
  entries: {
    debit: { toString(): string } | number;
    credit: { toString(): string } | number;
    description: string;
    account: { name: string };
    costCenter?: { name: string } | null;
    project?: { name: string } | null;
  }[];
};

export async function loadVouchersForExport(filters: VoucherListFilters) {
  return prisma.voucher.findMany({
    where: buildVoucherWhere(filters),
    include: {
      entries: {
        include: { account: true, costCenter: true, project: true },
        orderBy: { lineNumber: "asc" },
      },
    },
    orderBy: [{ date: "asc" }, { journalNumber: "asc" }],
    take: 5000,
  });
}

export function buildQuickBooksIif(vouchers: QbVoucher[]) {
  const lines = [
    "!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO",
    "!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM\tMEMO",
    "!ENDTRNS",
  ];

  for (const voucher of vouchers) {
    const date = formatDateMdY(voucher.date);
    const memo = sanitize(voucher.narration || voucher.referenceNumber || voucher.journalNumber);
    const name = sanitize(voucher.vendorName ?? "");
    const filled = voucher.entries.filter(
      (e) => roundMoney(Number(e.debit)) > 0 || roundMoney(Number(e.credit)) > 0,
    );
    filled.forEach((entry, index) => {
      const debit = roundMoney(Number(entry.debit));
      const credit = roundMoney(Number(entry.credit));
      const amount = debit > 0 ? debit.toFixed(2) : `-${credit.toFixed(2)}`;
      const tag = index === 0 ? "TRNS" : "SPL";
      const rowMemo = sanitize(entry.description || memo);
      lines.push(
        [
          tag,
          "GENERAL JOURNAL",
          date,
          sanitize(entry.account.name),
          name,
          amount,
          voucher.journalNumber,
          rowMemo,
        ].join("\t"),
      );
    });
    lines.push("ENDTRNS");
  }

  return `${lines.join("\r\n")}\r\n`;
}

export function buildQuickBooksOnlineCsv(vouchers: QbVoucher[]) {
  const header = [
    "Date",
    "Reference Number",
    "Journal Code",
    "Account",
    "Description",
    "Debit",
    "Credit",
    "Name",
    "VAT",
    "Location",
    "Class",
  ];
  const rows = [header.join(",")];

  for (const voucher of vouchers) {
    const date = formatDateDmY(voucher.date);
    const reference = csv(voucher.referenceNumber || voucher.journalNumber);
    const journalCode = csv(voucher.journalNumber);
    const vendor = csv(voucher.vendorName ?? "");
    for (const entry of voucher.entries) {
      const debit = roundMoney(Number(entry.debit));
      const credit = roundMoney(Number(entry.credit));
      if (debit <= 0 && credit <= 0) continue;
      rows.push(
        [
          date,
          reference,
          journalCode,
          csv(entry.account.name),
          csv(entry.description || voucher.narration),
          debit > 0 ? debit.toFixed(2) : "",
          credit > 0 ? credit.toFixed(2) : "",
          vendor,
          "",
          csv(entry.costCenter?.name ?? ""),
          csv(entry.project?.name ?? ""),
        ].join(","),
      );
    }
  }

  return `${rows.join("\r\n")}\r\n`;
}

export async function markExported(voucherIds: string[], userId?: string) {
  if (!voucherIds.length) return;
  await prisma.voucher.updateMany({
    where: { id: { in: voucherIds }, isDeleted: false },
    data: {
      exportStatus: "EXPORTED",
      exportDate: new Date(),
    },
  });
  for (const id of voucherIds) {
    await prisma.qbExport.create({
      data: {
        voucherId: id,
        status: "EXPORTED",
        exportedAt: new Date(),
      },
    });
    await logActivity({
      action: "VOUCHER_POSTED",
      userId,
      voucherId: id,
      metadata: { via: "quickbooks-file-export" },
    });
  }
}

function sanitize(value: string) {
  return value.replace(/[\t\r\n]+/g, " ").trim();
}

function csv(value: string) {
  const s = String(value ?? "");
  if (/[",\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}
