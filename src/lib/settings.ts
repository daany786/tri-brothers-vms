import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { equalsCI } from "@/lib/db-compat";

type Db = Prisma.TransactionClient | typeof prisma;

export function formatJournalNumber(
  _prefix: string,
  sequence: number,
  padding: number,
) {
  return String(sequence).padStart(padding, "0");
}

export function parseJournalSequence(value: string): number | null {
  const live = value.split("#DEL#")[0]?.trim() ?? "";
  const match = live.match(/(\d+)\s*$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

export function releasedJournalNumber(journalNumber: string, id: string) {
  if (journalNumber.includes("#DEL#")) return journalNumber;
  return `${journalNumber}#DEL#${id}`;
}

export async function peekNextJournalNumber() {
  const settings = await getSettings();
  await releaseDeletedJournalNumbers();
  const next = await syncNextJournalSequence();
  return formatJournalNumber(
    settings.journalPrefix,
    next,
    settings.journalPadding,
  );
}

export async function allocateJournalNumber(db: Db = prisma) {
  const updated = await db.appSettings.update({
    where: { id: "default" },
    data: { nextJournalSequence: { increment: 1 } },
  });
  const used = updated.nextJournalSequence - 1;
  return formatJournalNumber(
    updated.journalPrefix,
    used,
    updated.journalPadding,
  );
}

async function journalNumberTaken(
  db: Db,
  journalNumber: string,
  excludeId?: string,
) {
  const seq = parseJournalSequence(journalNumber);
  const alts = new Set([journalNumber]);
  if (seq != null) {
    alts.add(String(seq));
    alts.add(`JV-${journalNumber}`);
    alts.add(`JV-${String(seq).padStart(6, "0")}`);
  }
  return db.voucher.findFirst({
    where: {
      isDeleted: false,
      OR: [...alts].map((value) => ({ journalNumber: equalsCI(value) })),
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });
}

export async function releaseDeletedJournalNumbers(db: Db = prisma) {
  const stale = await db.voucher.findMany({
    where: {
      isDeleted: true,
      NOT: { journalNumber: { contains: "#DEL#" } },
    },
    select: { id: true, journalNumber: true },
  });
  for (const voucher of stale) {
    await db.voucher.update({
      where: { id: voucher.id },
      data: { journalNumber: releasedJournalNumber(voucher.journalNumber, voucher.id) },
    });
  }
  return stale.length;
}

export async function syncNextJournalSequence(db: Db = prisma) {
  const rows = await db.voucher.findMany({
    where: { isDeleted: false },
    select: { journalNumber: true },
  });
  let max = 0;
  for (const row of rows) {
    const seq = parseJournalSequence(row.journalNumber);
    if (seq != null && seq > max) max = seq;
  }
  const next = max + 1;
  await db.appSettings.update({
    where: { id: "default" },
    data: { nextJournalSequence: next },
  });
  return next;
}

async function allocateUnusedJournalNumber(db: Db, excludeId?: string) {
  for (let i = 0; i < 1000; i += 1) {
    const candidate = await allocateJournalNumber(db);
    const clash = await journalNumberTaken(db, candidate, excludeId);
    if (!clash) return candidate;
  }
  throw new Error("Could not allocate a journal number");
}

export async function resolveJournalNumber(
  requested: string | null | undefined,
  excludeId?: string,
  db: Db = prisma,
) {
  await releaseDeletedJournalNumbers(db);
  const settings =
    (await db.appSettings.findUnique({ where: { id: "default" } })) ??
    (await db.appSettings.create({ data: { id: "default" } }));

  const trimmed = requested?.trim() ?? "";
  const autoNumber = formatJournalNumber(
    settings.journalPrefix,
    settings.nextJournalSequence,
    settings.journalPadding,
  );

  let journalNumber: string;
  const seqFromInput = trimmed ? parseJournalSequence(trimmed) : null;
  const normalized =
    seqFromInput != null
      ? formatJournalNumber(
          settings.journalPrefix,
          seqFromInput,
          settings.journalPadding,
        )
      : "";

  if (!normalized && excludeId) {
    const existing = await db.voucher.findUnique({ where: { id: excludeId } });
    if (!existing) throw new Error("Voucher not found");
    journalNumber = existing.journalNumber;
  } else {
    const useCustom = Boolean(normalized) && normalized !== autoNumber;

    if (useCustom) {
      const clash = await journalNumberTaken(db, normalized, excludeId);
      if (clash) {
        throw new Error(`Journal number ${normalized} is already used`);
      }
      journalNumber = normalized;
    } else {
      journalNumber = await allocateUnusedJournalNumber(db, excludeId);
    }
  }

  const seq = parseJournalSequence(journalNumber);
  const latest =
    (await db.appSettings.findUnique({ where: { id: "default" } })) ?? settings;
  if (seq != null && seq + 1 > latest.nextJournalSequence) {
    await db.appSettings.update({
      where: { id: "default" },
      data: { nextJournalSequence: seq + 1 },
    });
  }

  return journalNumber;
}

export async function getSettings() {
  const existing = await prisma.appSettings.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;
  return prisma.appSettings.create({ data: { id: "default" } });
}

export async function getCompany() {
  const existing = await prisma.companyProfile.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;
  return prisma.companyProfile.create({ data: { id: "default" } });
}
