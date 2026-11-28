import { prisma } from "@/lib/db";
import { endOfDay, startOfDay } from "@/lib/utils";
import { startOfMonth } from "date-fns";

export async function getDashboardData() {
  const todayStart = startOfDay(new Date());
  const todayEnd = endOfDay(new Date());
  const monthStart = startOfMonth(new Date());

  const [
    todaysVouchers,
    awaitingExport,
    todayEntries,
    monthExpense,
    latest,
    recentActivity,
  ] = await Promise.all([
    prisma.voucher.count({
      where: { isDeleted: false, date: { gte: todayStart, lte: todayEnd } },
    }),
    prisma.voucher.count({
      where: {
        isDeleted: false,
        status: "APPROVED",
        exportStatus: "NOT_EXPORTED",
      },
    }),
    prisma.voucherEntry.findMany({
      where: {
        voucher: {
          isDeleted: false,
          date: { gte: todayStart, lte: todayEnd },
        },
      },
      select: { debit: true, credit: true },
    }),
    prisma.voucherEntry.aggregate({
      where: {
        debit: { gt: 0 },
        account: { type: "EXPENSE" },
        voucher: {
          isDeleted: false,
          status: { in: ["APPROVED", "POSTED"] },
          date: { gte: monthStart },
        },
      },
      _sum: { debit: true },
    }),
    prisma.voucher.findMany({
      where: { isDeleted: false },
      include: {
        preparedBy: { select: { name: true } },
        entries: true,
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.activityLog.findMany({
      include: {
        user: { select: { name: true } },
        voucher: { select: { journalNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  const todayDebit = todayEntries.reduce((s, e) => s + Number(e.debit), 0);
  const todayCredit = todayEntries.reduce((s, e) => s + Number(e.credit), 0);

  return {
    todaysVouchers,
    awaitingExport,
    todayDebit,
    todayCredit,
    totalExpenses: Number(monthExpense._sum.debit ?? 0),
    latest,
    recentActivity,
  };
}
