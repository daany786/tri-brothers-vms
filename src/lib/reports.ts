import { prisma } from "@/lib/db";

export async function ledgerReport(input: {
  accountId: string;
  from: Date;
  to: Date;
}) {
  const account = await prisma.account.findUnique({
    where: { id: input.accountId },
  });
  if (!account) throw new Error("Account not found");

  const opening = await prisma.voucherEntry.aggregate({
    where: {
      accountId: input.accountId,
      voucher: {
        isDeleted: false,
        status: { in: ["APPROVED", "POSTED"] },
        date: { lt: input.from },
      },
    },
    _sum: { debit: true, credit: true },
  });

  const lines = await prisma.voucherEntry.findMany({
    where: {
      accountId: input.accountId,
      voucher: {
        isDeleted: false,
        status: { in: ["APPROVED", "POSTED"] },
        date: { gte: input.from, lte: input.to },
      },
    },
    include: {
      voucher: { select: { journalNumber: true, date: true, narration: true } },
    },
    orderBy: [{ voucher: { date: "asc" } }, { lineNumber: "asc" }],
  });

  const openingBalance =
    Number(opening._sum.debit ?? 0) - Number(opening._sum.credit ?? 0);

  let running = openingBalance;
  const rows = lines.map((line) => {
    running += Number(line.debit) - Number(line.credit);
    return {
      date: line.voucher.date,
      journalNumber: line.voucher.journalNumber,
      narration: line.description || line.voucher.narration,
      debit: Number(line.debit),
      credit: Number(line.credit),
      balance: running,
    };
  });

  return { account, openingBalance, rows, closingBalance: running };
}

export async function expenseReport(from: Date, to: Date) {
  const grouped = await prisma.voucherEntry.groupBy({
    by: ["accountId"],
    where: {
      debit: { gt: 0 },
      account: { type: "EXPENSE" },
      voucher: {
        isDeleted: false,
        status: { in: ["APPROVED", "POSTED", "PENDING_APPROVAL"] },
        date: { gte: from, lte: to },
      },
    },
    _sum: { debit: true },
  });
  const accounts = await prisma.account.findMany({
    where: { id: { in: grouped.map((g) => g.accountId) } },
  });
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return grouped
    .map((g) => ({
      account: byId.get(g.accountId)!,
      amount: Number(g._sum.debit ?? 0),
    }))
    .filter((r) => r.account)
    .sort((a, b) => b.amount - a.amount);
}

export async function cashOrBankBook(
  kind: "cash" | "bank",
  from: Date,
  to: Date,
) {
  const accounts = await prisma.account.findMany({
    where: kind === "cash" ? { isCash: true } : { isBank: true },
  });
  const ids = accounts.map((a) => a.id);
  const lines = await prisma.voucherEntry.findMany({
    where: {
      accountId: { in: ids },
      voucher: {
        isDeleted: false,
        status: { in: ["APPROVED", "POSTED"] },
        date: { gte: from, lte: to },
      },
    },
    include: {
      account: true,
      voucher: { select: { journalNumber: true, date: true, narration: true, type: true } },
    },
    orderBy: [{ voucher: { date: "asc" } }, { lineNumber: "asc" }],
  });
  return { accounts, lines };
}

export async function dailyVoucherReport(day: Date) {
  return prisma.voucher.findMany({
    where: { isDeleted: false, date: day },
    include: {
      preparedBy: { select: { name: true } },
      entries: { include: { account: true } },
    },
    orderBy: { journalNumber: "asc" },
  });
}

export async function trialBalance(from: Date, to: Date) {
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const grouped = await prisma.voucherEntry.groupBy({
    by: ["accountId"],
    where: {
      voucher: {
        isDeleted: false,
        status: { in: ["APPROVED", "POSTED"] },
        date: { gte: start, lte: end },
      },
    },
    _sum: { debit: true, credit: true },
  });
  const accounts = await prisma.account.findMany({
    where: { id: { in: grouped.map((g) => g.accountId) } },
    orderBy: { code: "asc" },
  });
  const byId = new Map(
    grouped.map((g) => [
      g.accountId,
      {
        debit: Number(g._sum.debit ?? 0),
        credit: Number(g._sum.credit ?? 0),
      },
    ]),
  );
  return accounts.map((account) => {
    const t = byId.get(account.id) ?? { debit: 0, credit: 0 };
    const net = t.debit - t.credit;
    return {
      account,
      debit: net > 0 ? net : 0,
      credit: net < 0 ? Math.abs(net) : 0,
    };
  });
}
