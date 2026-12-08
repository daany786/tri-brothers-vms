import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { equalsCI } from "@/lib/db-compat";

type Db = Prisma.TransactionClient | typeof prisma;

export function formatJournalNumber(
  _prefix: string,
  sequence: number,
  padding: number,
  suffix = "",
) {
  const base = String(sequence).padStart(padding, "0");
  const cleanSuffix = suffix.trim().toUpperCase();
  return cleanSuffix ? `${base}${cleanSuffix}` : base;
}

/** Number first, optional letters after (123A / 123-A / 123 - A). */
export function parseJournalParts(value: string): {
  sequence: number;
  suffix: string;
} | null {
  const live = value.split("#DEL#")[0]?.trim() ?? "";
  if (!live) return null;
  const match = live.match(/^(?:JV-)?(\d+)\s*[-–]?\s*([A-Za-z]*)$/i);
  if (!match) return null;
  const sequence = Number(match[1]);
  if (!Number.isFinite(sequence)) return null;
  return { sequence, suffix: (match[2] ?? "").toUpperCase() };
}

export function parseJournalSequence(value: string): number | null {
  return parseJournalParts(value)?.sequence ?? null;
}

export function normalizeJournalNumber(value: string, padding: number) {
  const parts = parseJournalParts(value);
  if (!parts) return null;
  return formatJournalNumber("", parts.sequence, padding, parts.suffix);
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
  const parts = parseJournalParts(journalNumber);
  const alts = new Set([journalNumber]);
  if (parts && !parts.suffix) {
    // Plain numbers: 123 and 000123 are the same voucher number.
    alts.add(String(parts.sequence));
    alts.add(String(parts.sequence).padStart(6, "0"));
    alts.add(`JV-${String(parts.sequence)}`);
    alts.add(`JV-${String(parts.sequence).padStart(6, "0")}`);
  }
  // Suffixed numbers (123A) only clash with the same full number, not with 123.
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
    const parts = parseJournalParts(row.journalNumber);
    // Highlighted numbers with letters (000123A) do not move the daily sequence.
    if (parts && !parts.suffix && parts.sequence > max) max = parts.sequence;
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
  const normalized = trimmed
    ? normalizeJournalNumber(trimmed, settings.journalPadding)
    : null;

  if (trimmed && !normalized) {
    throw new Error(
      "Journal number must be digits, optionally followed by letters (e.g. 000123 or 000123A)",
    );
  }

  if (!normalized && excludeId) {
    const existing = await db.voucher.findUnique({ where: { id: excludeId } });
    if (!existing) throw new Error("Voucher not found");
    journalNumber = existing.journalNumber;
  } else if (!normalized || normalized === autoNumber) {
    journalNumber = await allocateUnusedJournalNumber(db, excludeId);
  } else {
    const clash = await journalNumberTaken(db, normalized, excludeId);
    if (clash) {
      throw new Error(`Journal number ${normalized} is already used`);
    }
    journalNumber = normalized;
  }

  const parts = parseJournalParts(journalNumber);
  const latest =
    (await db.appSettings.findUnique({ where: { id: "default" } })) ?? settings;
  // Only plain daily numbers advance the automatic sequence.
  // Highlighted numbers like 000123A do not skip the next daily voucher.
  if (parts && !parts.suffix && parts.sequence + 1 > latest.nextJournalSequence) {
    await db.appSettings.update({
      where: { id: "default" },
      data: { nextJournalSequence: parts.sequence + 1 },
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
