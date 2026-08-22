import { prisma } from "@/lib/db";

export function formatJournalNumber(
  prefix: string,
  sequence: number,
  padding: number,
) {
  return `${prefix}-${String(sequence).padStart(padding, "0")}`;
}

export async function peekNextJournalNumber() {
  const settings = await getSettings();
  return formatJournalNumber(
    settings.journalPrefix,
    settings.nextJournalSequence,
    settings.journalPadding,
  );
}

export async function allocateJournalNumber() {
  const updated = await prisma.appSettings.update({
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
