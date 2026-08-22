import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { voucherInclude } from "@/lib/vouchers";

type Actor = { id: string; role: string };

export async function submitVoucher(
  id: string,
  actor: Actor,
  ipAddress?: string,
) {
  const voucher = await prisma.voucher.update({
    where: { id },
    data: { status: "PENDING_APPROVAL" },
    include: voucherInclude,
  });
  await prisma.approvalHistory.create({
    data: { voucherId: id, userId: actor.id, action: "SUBMITTED", ipAddress },
  });
  await logActivity({
    action: "VOUCHER_SUBMITTED",
    userId: actor.id,
    voucherId: id,
    ipAddress,
  });
  return voucher;
}

export async function approveVoucher(
  id: string,
  actor: Actor,
  comment?: string,
  ipAddress?: string,
) {
  const voucher = await prisma.voucher.update({
    where: { id },
    data: {
      status: "APPROVED",
      approvedById: actor.id,
      approvedAt: new Date(),
      rejectionReason: null,
    },
    include: voucherInclude,
  });
  await prisma.approvalHistory.create({
    data: {
      voucherId: id,
      userId: actor.id,
      action: "APPROVED",
      comment: comment || null,
      ipAddress,
    },
  });
  await logActivity({
    action: "VOUCHER_APPROVED",
    userId: actor.id,
    voucherId: id,
    ipAddress,
    metadata: { comment },
  });
  return voucher;
}

export async function rejectVoucher(
  id: string,
  actor: Actor,
  comment: string,
  ipAddress?: string,
) {
  const voucher = await prisma.voucher.update({
    where: { id },
    data: { status: "REJECTED", rejectionReason: comment },
    include: voucherInclude,
  });
  await prisma.approvalHistory.create({
    data: {
      voucherId: id,
      userId: actor.id,
      action: "REJECTED",
      comment,
      ipAddress,
    },
  });
  await logActivity({
    action: "VOUCHER_REJECTED",
    userId: actor.id,
    voucherId: id,
    ipAddress,
    metadata: { comment },
  });
  return voucher;
}

export async function markPosted(
  id: string,
  actor: Actor,
  quickbooksTxnId?: string,
  ipAddress?: string,
) {
  const voucher = await prisma.voucher.update({
    where: { id },
    data: {
      status: "POSTED",
      exportStatus: "EXPORTED",
      exportDate: new Date(),
      quickbooksTxnId: quickbooksTxnId ?? `LOCAL-${id.slice(-8)}`,
    },
    include: voucherInclude,
  });
  await prisma.qbExport.create({
    data: {
      voucherId: id,
      status: "EXPORTED",
      exportedAt: new Date(),
      quickbooksTxnId: voucher.quickbooksTxnId,
      payloadJson: buildQuickBooksPayload(voucher),
    },
  });
  await logActivity({
    action: "VOUCHER_POSTED",
    userId: actor.id,
    voucherId: id,
    ipAddress,
  });
  return voucher;
}

export function buildQuickBooksPayload(voucher: {
  journalNumber: string;
  date: Date;
  narration: string;
  type: string;
  entries: {
    debit: { toString(): string } | number;
    credit: { toString(): string } | number;
    description: string;
    account: { name: string; code: string };
  }[];
}) {
  return {
    format: "quickbooks-journal-entry-v1",
    DocNumber: voucher.journalNumber,
    TxnDate: voucher.date.toISOString().slice(0, 10),
    PrivateNote: voucher.narration,
    Adjustment: voucher.type === "JOURNAL",
    Line: voucher.entries.map((entry, index) => ({
      Id: String(index + 1),
      Description: entry.description,
      Amount: Math.max(Number(entry.debit), Number(entry.credit)),
      DetailType: "JournalEntryLineDetail",
      JournalEntryLineDetail: {
        PostingType: Number(entry.debit) > 0 ? "Debit" : "Credit",
        AccountRef: {
          name: entry.account.name,
          value: entry.account.code,
        },
      },
    })),
  };
}
