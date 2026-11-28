import { prisma } from "@/lib/db";
import { roundMoney } from "@/lib/utils";
import { equalsCI } from "@/lib/db-compat";

export async function findDuplicateVouchers(input: {
  date: string;
  amount: number;
  vendorName?: string | null;
  excludeId?: string;
}) {
  const amount = roundMoney(input.amount);
  if (amount <= 0) return [];

  const day = new Date(input.date);
  const vouchers = await prisma.voucher.findMany({
    where: {
      isDeleted: false,
      date: day,
      ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
      ...(input.vendorName
        ? { vendorName: equalsCI(input.vendorName) }
        : {}),
    },
    include: { entries: true },
    take: 20,
  });

  return vouchers.filter((v) => {
    const total = roundMoney(
      v.entries.reduce((s, e) => s + Number(e.debit), 0),
    );
    return Math.abs(total - amount) < 0.01;
  });
}
