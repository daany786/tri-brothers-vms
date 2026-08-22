import {
  AccountType,
  Prisma,
  VoucherStatus,
  VoucherType,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { allocateJournalNumber, getSettings } from "@/lib/settings";
import { roundMoney, toNumber, fromDateInputValue } from "@/lib/utils";
import { voucherFormSchema, type VoucherFormInput } from "@/lib/validators";
import { findDuplicateVouchers } from "@/lib/ai/duplicates";
import { detectAnomalies } from "@/lib/ai/anomalies";
import { inferAccountType } from "@/lib/account-type";

type Actor = { id: string; role: string };

async function ensureAccount(name: string, fallbackType?: AccountType) {
  const trimmed = name.trim();
  const existing = await prisma.account.findFirst({
    where: { name: { equals: trimmed, mode: "insensitive" } },
  });
  if (existing) return existing;

  const count = await prisma.account.count();
  const code = `A${String(count + 1).padStart(4, "0")}`;
  const created = await prisma.account.create({
    data: {
      name: trimmed,
      code,
      type: fallbackType ?? inferAccountType(trimmed),
    },
  });
  return created;
}

function filledEntries(input: VoucherFormInput) {
  return input.entries.filter(
    (e) => e.accountName.trim() && (toNumber(e.debit) > 0 || toNumber(e.credit) > 0),
  );
}

export async function saveVoucher(
  raw: VoucherFormInput,
  actor: Actor,
  ipAddress?: string,
) {
  const input = voucherFormSchema.parse(raw);
  const lines = filledEntries(input);

  const settings = await getSettings();
  const threshold = toNumber(settings.largeAmountThreshold);
  const debitTotal = roundMoney(lines.reduce((s, e) => s + toNumber(e.debit), 0));

  return prisma.$transaction(async (tx) => {
    const resolved = [];
    for (const [index, line] of lines.entries()) {
      const account = await ensureAccount(line.accountName);
      resolved.push({
        accountId: account.id,
        description: line.description ?? "",
        debit: roundMoney(toNumber(line.debit)),
        credit: roundMoney(toNumber(line.credit)),
        costCenterId: line.costCenterId || null,
        projectId: line.projectId || null,
        lineNumber: index + 1,
      });
    }

    const duplicates = await findDuplicateVouchers({
      date: input.date,
      amount: debitTotal,
      vendorName: input.vendorName,
      excludeId: input.id,
    });

    const anomalyFlags = detectAnomalies({
      amount: debitTotal,
      threshold,
      entries: resolved,
      duplicates,
    });

    const nextStatus: VoucherStatus = input.submitForApproval
      ? "PENDING_APPROVAL"
      : "DRAFT";

    if (input.id) {
      const existing = await tx.voucher.findUnique({
        where: { id: input.id },
        include: { entries: true },
      });
      if (!existing || existing.isDeleted) {
        throw new Error("Voucher not found");
      }
      if (existing.status === "POSTED") {
        throw new Error("Posted vouchers cannot be edited");
      }
      if (
        existing.status === "APPROVED" &&
        actor.role !== "ADMIN" &&
        actor.role !== "MANAGER"
      ) {
        throw new Error("Only a manager can edit an approved voucher");
      }

      await tx.voucherEntry.deleteMany({ where: { voucherId: existing.id } });
      const voucher = await tx.voucher.update({
        where: { id: existing.id },
        data: {
          date: fromDateInputValue(input.date),
          type: input.type as VoucherType,
          referenceNumber: input.referenceNumber || null,
          narration: input.narration ?? "",
          vendorName: input.vendorName || null,
          status:
            existing.status === "REJECTED" && !input.submitForApproval
              ? "DRAFT"
              : existing.status === "APPROVED"
                ? existing.status
                : nextStatus,
          anomalyFlags: anomalyFlags as Prisma.InputJsonValue,
          entries: { create: resolved },
        },
        include: voucherInclude,
      });

      await logActivity({
        action: "VOUCHER_UPDATED",
        userId: actor.id,
        voucherId: voucher.id,
        ipAddress,
        metadata: { journalNumber: voucher.journalNumber },
      }, tx);

      if (input.submitForApproval && existing.status !== "PENDING_APPROVAL") {
        await tx.approvalHistory.create({
          data: {
            voucherId: voucher.id,
            userId: actor.id,
            action: "SUBMITTED",
            ipAddress,
          },
        });
        await logActivity({
          action: "VOUCHER_SUBMITTED",
          userId: actor.id,
          voucherId: voucher.id,
          ipAddress,
        }, tx);
      }

      return { voucher, duplicates };
    }

    const journalNumber = await allocateJournalNumber();
    const voucher = await tx.voucher.create({
      data: {
        journalNumber,
        date: fromDateInputValue(input.date),
        type: input.type as VoucherType,
        referenceNumber: input.referenceNumber || null,
        narration: input.narration ?? "",
        vendorName: input.vendorName || null,
        status: nextStatus,
        preparedById: actor.id,
        anomalyFlags: anomalyFlags as Prisma.InputJsonValue,
        entries: { create: resolved },
      },
      include: voucherInclude,
    });

    await logActivity({
      action: "VOUCHER_CREATED",
      userId: actor.id,
      voucherId: voucher.id,
      ipAddress,
      metadata: { journalNumber },
    }, tx);

    if (input.submitForApproval) {
      await tx.approvalHistory.create({
        data: {
          voucherId: voucher.id,
          userId: actor.id,
          action: "SUBMITTED",
          ipAddress,
        },
      });
      await logActivity({
        action: "VOUCHER_SUBMITTED",
        userId: actor.id,
        voucherId: voucher.id,
        ipAddress,
      }, tx);
    }

    return { voucher, duplicates };
  });
}

export const voucherInclude = {
  preparedBy: { select: { id: true, name: true, email: true } },
  approvedBy: { select: { id: true, name: true, email: true } },
  entries: {
    include: {
      account: true,
      costCenter: true,
      project: true,
    },
    orderBy: { lineNumber: "asc" as const },
  },
  attachments: true,
} satisfies Prisma.VoucherInclude;

export async function getVoucher(id: string) {
  return prisma.voucher.findFirst({
    where: { id, isDeleted: false },
    include: {
      ...voucherInclude,
      approvalHistory: {
        include: { user: { select: { name: true, role: true } } },
        orderBy: { createdAt: "desc" },
      },
      activityLogs: {
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 30,
      },
    },
  });
}

export type VoucherListFilters = {
  q?: string;
  status?: VoucherStatus | "ALL";
  type?: VoucherType | "ALL";
  from?: string;
  to?: string;
  accountId?: string;
  page?: number;
  pageSize?: number;
};

export async function listVouchers(filters: VoucherListFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, filters.pageSize ?? 20);
  const where = buildVoucherWhere(filters);

  const [rows, total] = await prisma.$transaction([
    prisma.voucher.findMany({
      where,
      include: {
        preparedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        entries: { include: { account: true } },
      },
      orderBy: [{ date: "desc" }, { journalNumber: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.voucher.count({ where }),
  ]);

  return { rows, total, page, pageSize };
}

export function buildVoucherWhere(
  filters: VoucherListFilters,
): Prisma.VoucherWhereInput {
  const AND: Prisma.VoucherWhereInput[] = [{ isDeleted: false }];

  if (filters.status && filters.status !== "ALL") {
    AND.push({ status: filters.status });
  }
  if (filters.type && filters.type !== "ALL") {
    AND.push({ type: filters.type });
  }
  if (filters.from) {
    AND.push({ date: { gte: new Date(filters.from) } });
  }
  if (filters.to) {
    AND.push({ date: { lte: new Date(filters.to) } });
  }
  if (filters.accountId) {
    AND.push({ entries: { some: { accountId: filters.accountId } } });
  }
  if (filters.q) {
    const q = filters.q.trim();
    const amount = Number(q.replace(/,/g, ""));
    AND.push({
      OR: [
        { journalNumber: { contains: q, mode: "insensitive" } },
        { narration: { contains: q, mode: "insensitive" } },
        { referenceNumber: { contains: q, mode: "insensitive" } },
        { vendorName: { contains: q, mode: "insensitive" } },
        {
          entries: {
            some: {
              OR: [
                { account: { name: { contains: q, mode: "insensitive" } } },
                { description: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
        ...(Number.isFinite(amount) && q.length > 0
          ? [
              {
                entries: {
                  some: {
                    OR: [{ debit: amount }, { credit: amount }],
                  },
                },
              },
            ]
          : []),
      ],
    });
  }

  return { AND };
}

export async function searchAccounts(query: string, limit = 12) {
  const q = query.trim();
  return prisma.account.findMany({
    where: {
      isActive: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { code: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
    take: limit,
  });
}

export async function saveDraftAutosave(
  raw: VoucherFormInput,
  actor: Actor,
  ipAddress?: string,
) {
  return saveVoucher({ ...raw, submitForApproval: false }, actor, ipAddress);
}
