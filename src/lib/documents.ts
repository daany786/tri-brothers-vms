import { IssuedDocType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { containsCI } from "@/lib/db-compat";
import { fromDateInputValue as fromDate, roundMoney, toNumber } from "@/lib/utils";
import {
  issuedDocumentSchema,
  type IssuedDocumentInput,
} from "@/lib/validators";
import { ensureSqliteSchema } from "@/lib/sqlite-migrate";

const PREFIX: Record<IssuedDocType, string> = {
  INVOICE: "INV-",
  RECEIPT: "RCP-",
  PAYMENT: "PAY-",
};

export const documentInclude = {
  preparedBy: { select: { id: true, name: true } },
  lines: { orderBy: { lineNumber: "asc" as const } },
} satisfies Prisma.IssuedDocumentInclude;

type Actor = { id: string; role: string };

function releasedNumber(number: string, id: string) {
  if (number.includes("#DEL#")) return number;
  return `${number}#DEL#${id}`;
}

function parseSequence(value: string): number | null {
  const live = value.split("#DEL#")[0]?.trim() ?? "";
  const match = live.match(/(\d+)\s*$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

function formatNumber(type: IssuedDocType, sequence: number) {
  return `${PREFIX[type]}${String(sequence).padStart(4, "0")}`;
}

export async function peekNextDocumentNumber(type: IssuedDocType) {
  await ensureSqliteSchema();
  const rows = await prisma.issuedDocument.findMany({
    where: { type },
    select: { number: true },
  });
  let max = 0;
  for (const row of rows) {
    const seq = parseSequence(row.number);
    if (seq != null && seq > max) max = seq;
  }
  return formatNumber(type, max + 1);
}

async function allocateDocumentNumber(
  type: IssuedDocType,
  requested: string | null | undefined,
  excludeId?: string,
) {
  const trimmed = requested?.trim() ?? "";
  if (trimmed) {
    const clash = await prisma.issuedDocument.findFirst({
      where: {
        number: trimmed,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (clash && !clash.isDeleted) {
      throw new Error(`Document number ${trimmed} is already used`);
    }
    return trimmed;
  }
  for (let i = 0; i < 20; i += 1) {
    const next = await peekNextDocumentNumber(type);
    const clash = await prisma.issuedDocument.findFirst({
      where: { number: next },
    });
    if (!clash) return next;
  }
  throw new Error("Could not allocate a document number");
}

function filledLines(input: IssuedDocumentInput) {
  return (input.lines ?? [])
    .map((line) => {
      const quantity = toNumber(line.quantity);
      const rate = toNumber(line.rate);
      const amount = roundMoney(toNumber(line.amount) || quantity * rate);
      return {
        description: line.description.trim(),
        quantity,
        rate,
        amount,
      };
    })
    .filter((line) => line.description && line.amount > 0);
}

export async function saveIssuedDocument(
  raw: IssuedDocumentInput,
  actor: Actor,
  ipAddress?: string,
) {
  await ensureSqliteSchema();
  const input = issuedDocumentSchema.parse(raw);
  const lines = input.type === "INVOICE" ? filledLines(input) : [];
  const amount =
    input.type === "INVOICE"
      ? roundMoney(lines.reduce((sum, line) => sum + line.amount, 0) || toNumber(input.amount))
      : roundMoney(toNumber(input.amount));

  const number = await allocateDocumentNumber(
    input.type,
    input.number,
    input.id,
  );

  const data = {
    type: input.type,
    number,
    date: fromDate(input.date),
    partyName: input.partyName.trim(),
    partyAddress: input.partyAddress?.trim() ?? "",
    partyPhone: input.partyPhone?.trim() ?? "",
    reference: input.reference?.trim() || null,
    narration: input.narration?.trim() ?? "",
    amount,
    paymentMethod: input.paymentMethod?.trim() ?? "",
    preparedById: actor.id,
  };

  const document = await prisma.$transaction(async (tx) => {
    let saved;
    if (input.id) {
      const existing = await tx.issuedDocument.findUnique({
        where: { id: input.id },
      });
      if (!existing || existing.isDeleted) {
        throw new Error("Document not found");
      }
      await tx.issuedDocumentLine.deleteMany({ where: { documentId: input.id } });
      saved = await tx.issuedDocument.update({
        where: { id: input.id },
        data: {
          ...data,
          lines: {
            create: lines.map((line, index) => ({
              ...line,
              lineNumber: index + 1,
            })),
          },
        },
        include: documentInclude,
      });
    } else {
      saved = await tx.issuedDocument.create({
        data: {
          ...data,
          lines: {
            create: lines.map((line, index) => ({
              ...line,
              lineNumber: index + 1,
            })),
          },
        },
        include: documentInclude,
      });
    }

    await logActivity(
      {
        action: input.id ? "VOUCHER_UPDATED" : "VOUCHER_CREATED",
        userId: actor.id,
        ipAddress,
        metadata: {
          kind: "issued-document",
          type: saved.type,
          number: saved.number,
          documentId: saved.id,
        },
      },
      tx,
    );
    return saved;
  });

  return document;
}

export async function deleteIssuedDocument(
  id: string,
  actor: Actor,
  ipAddress?: string,
) {
  await ensureSqliteSchema();
  const existing = await prisma.issuedDocument.findUnique({ where: { id } });
  if (!existing || existing.isDeleted) {
    throw new Error("Document not found");
  }
  await prisma.issuedDocument.update({
    where: { id },
    data: {
      isDeleted: true,
      number: releasedNumber(existing.number, id),
    },
  });
  await logActivity({
    action: "VOUCHER_DELETED",
    userId: actor.id,
    ipAddress,
    metadata: {
      kind: "issued-document",
      type: existing.type,
      number: existing.number,
      documentId: id,
    },
  });
}

export async function getIssuedDocument(id: string) {
  await ensureSqliteSchema();
  return prisma.issuedDocument.findFirst({
    where: { id, isDeleted: false },
    include: documentInclude,
  });
}

export async function listIssuedDocuments(filters: {
  q?: string;
  type?: IssuedDocType | "ALL";
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}) {
  await ensureSqliteSchema();
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, filters.pageSize ?? 20);
  const where: Prisma.IssuedDocumentWhereInput = { isDeleted: false };
  if (filters.type && filters.type !== "ALL") where.type = filters.type;
  if (filters.from || filters.to) {
    where.date = {
      ...(filters.from ? { gte: fromDate(filters.from) } : {}),
      ...(filters.to ? { lte: fromDate(filters.to) } : {}),
    };
  }
  if (filters.q?.trim()) {
    const q = filters.q.trim();
    where.OR = [
      { number: containsCI(q) },
      { partyName: containsCI(q) },
      { narration: containsCI(q) },
      { reference: containsCI(q) },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.issuedDocument.findMany({
      where,
      include: documentInclude,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.issuedDocument.count({ where }),
  ]);

  return { rows, total, page, pageSize };
}
