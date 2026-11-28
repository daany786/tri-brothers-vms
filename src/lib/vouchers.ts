import {
  AccountType,
  Prisma,
  VoucherStatus,
  VoucherType,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { getSettings, resolveJournalNumber, releasedJournalNumber, syncNextJournalSequence } from "@/lib/settings";
import { roundMoney, toNumber, fromDateInputValue } from "@/lib/utils";
import { voucherFormSchema, type VoucherFormInput } from "@/lib/validators";
import { findDuplicateVouchers } from "@/lib/ai/duplicates";
import { detectAnomalies } from "@/lib/ai/anomalies";
import { containsCI, equalsCI } from "@/lib/db-compat";
import { inferAccountType } from "@/lib/account-type";

type Actor = { id: string; role: string };

export function parseAccountSerial(code: string): number | null {
  const match = code.trim().match(/(\d+)\s*$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

export async function nextAccountCode() {
  const accounts = await prisma.account.findMany({ select: { code: true } });
  let max = 0;
  let pad = 4;
  for (const account of accounts) {
    const serial = parseAccountSerial(account.code);
    if (serial != null && serial > max) max = serial;
    const digits = account.code.match(/\d+/)?.[0];
    if (digits && digits.length > pad) pad = digits.length;
  }
  let next = max + 1;
  let code = String(next).padStart(pad, "0");
  const used = new Set(accounts.map((a) => a.code));
  while (used.has(code)) {
    next += 1;
    code = String(next).padStart(pad, "0");
  }
  return code;
}

async function ensureAccount(name: string, fallbackType?: AccountType) {
  const trimmed = name.trim();
  const existing = await prisma.account.findFirst({
    where: { name: equalsCI(trimmed) },
  });
  if (existing) return existing;

  const code = await nextAccountCode();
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

    const nextStatus: VoucherStatus = "APPROVED";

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

      const journalNumber = await resolveJournalNumber(
        input.journalNumber,
        existing.id,
        tx,
      );
      await tx.voucherEntry.deleteMany({ where: { voucherId: existing.id } });
      const voucher = await tx.voucher.update({
        where: { id: existing.id },
        data: {
          journalNumber,
          date: fromDateInputValue(input.date),
          type: input.type as VoucherType,
          referenceNumber: input.referenceNumber || null,
          folioNumber: input.folioNumber?.trim() || null,
          narration: input.narration ?? "",
          vendorName: input.vendorName || null,
          status: "APPROVED",
          approvedById: existing.approvedById ?? actor.id,
          approvedAt: existing.approvedAt ?? new Date(),
          rejectionReason: null,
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

      return { voucher, duplicates };
    }

    const journalNumber = await resolveJournalNumber(
      input.journalNumber,
      undefined,
      tx,
    );
    const voucher = await tx.voucher.create({
      data: {
        journalNumber,
        date: fromDateInputValue(input.date),
        type: input.type as VoucherType,
        referenceNumber: input.referenceNumber || null,
        folioNumber: input.folioNumber?.trim() || null,
        narration: input.narration ?? "",
        vendorName: input.vendorName || null,
        status: nextStatus,
        preparedById: actor.id,
        approvedById: actor.id,
        approvedAt: new Date(),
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

    await tx.approvalHistory.create({
      data: {
        voucherId: voucher.id,
        userId: actor.id,
        action: "APPROVED",
        comment: "Auto-approved on save",
        ipAddress,
      },
    });
    await logActivity({
      action: "VOUCHER_APPROVED",
      userId: actor.id,
      voucherId: voucher.id,
      ipAddress,
      metadata: { auto: true },
    }, tx);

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
  ids?: string[];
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
  if (filters.ids?.length) {
    AND.push({ id: { in: filters.ids } });
  }
  if (filters.from) {
    AND.push({ date: { gte: fromDateInputValue(filters.from.slice(0, 10)) } });
  }
  if (filters.to) {
    AND.push({ date: { lte: fromDateInputValue(filters.to.slice(0, 10)) } });
  }
  if (filters.accountId) {
    AND.push({ entries: { some: { accountId: filters.accountId } } });
  }
  if (filters.q) {
    const q = filters.q.trim();
    const amount = Number(q.replace(/,/g, ""));
    AND.push({
      OR: [
        { journalNumber: containsCI(q) },
        { narration: containsCI(q) },
        { referenceNumber: containsCI(q) },
        { vendorName: containsCI(q) },
        {
          entries: {
            some: {
              OR: [
                { account: { name: containsCI(q) } },
                { description: containsCI(q) },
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
              { name: containsCI(q) },
              { code: containsCI(q) },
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

export async function deleteVoucher(
  id: string,
  actor: Actor,
  ipAddress?: string,
) {
  const existing = await prisma.voucher.findFirst({
    where: { id, isDeleted: false },
  });
  if (!existing) throw new Error("Voucher not found");
  if (existing.status === "POSTED") {
    throw new Error("Posted vouchers cannot be deleted");
  }
  await prisma.$transaction(async (tx) => {
    await tx.voucher.update({
      where: { id },
      data: {
        isDeleted: true,
        journalNumber: releasedJournalNumber(existing.journalNumber, id),
      },
    });
    await logActivity({
      action: "VOUCHER_DELETED",
      userId: actor.id,
      voucherId: id,
      ipAddress,
      metadata: { journalNumber: existing.journalNumber },
    }, tx);
    await syncNextJournalSequence(tx);
  });
  return existing;
}

export async function deleteAccount(id: string, userId: string) {
  const account = await prisma.account.findUnique({ where: { id } });
  if (!account) throw new Error("Account not found");
  const used = await prisma.voucherEntry.count({ where: { accountId: id } });
  if (used > 0) {
    await prisma.account.update({
      where: { id },
      data: { isActive: false },
    });
    await logActivity({
      action: "ACCOUNT_DELETED",
      userId,
      metadata: { name: account.name, deactivated: true },
    });
    return { name: account.name, deactivated: true };
  }
  await prisma.account.delete({ where: { id } });
  await logActivity({
    action: "ACCOUNT_DELETED",
    userId,
    metadata: { name: account.name, deactivated: false },
  });
  return { name: account.name, deactivated: false };
}

export async function updateAccount(
  id: string,
  data: {
    name: string;
    code?: string;
    type: AccountType;
    isCash?: boolean;
    isBank?: boolean;
  },
) {
  const existing = await prisma.account.findUnique({ where: { id } });
  if (!existing) throw new Error("Account not found");
  const name = data.name.trim();
  const code = (data.code ?? "").trim() || existing.code;
  const nameClash = await prisma.account.findFirst({
    where: { id: { not: id }, name: equalsCI(name) },
  });
  if (nameClash) throw new Error("An account with that name already exists");
  const codeClash = await prisma.account.findFirst({
    where: { id: { not: id }, code },
  });
  if (codeClash) throw new Error("An account with that code already exists");
  return prisma.account.update({
    where: { id },
    data: {
      name,
      code,
      type: data.type,
      isCash: data.isCash ?? false,
      isBank: data.isBank ?? false,
    },
  });
}
