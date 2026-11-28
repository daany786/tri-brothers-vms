import { prisma } from "@/lib/db";
import { isSqlite } from "@/lib/db-compat";

let pending: Promise<void> | null = null;

export function ensureSqliteSchema() {
  if (!isSqlite()) return Promise.resolve();
  pending ??= applySqliteSchema();
  return pending;
}

async function tableExists(name: string) {
  const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name = '${name}'`,
  );
  return rows.length > 0;
}

async function hasColumn(table: string, column: string) {
  const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(
    `PRAGMA table_info("${table}")`,
  );
  return rows.some((row) => row.name === column);
}

async function applySqliteSchema() {
  if (!(await tableExists("IssuedDocument"))) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "IssuedDocument" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "type" TEXT NOT NULL,
        "number" TEXT NOT NULL,
        "date" DATETIME NOT NULL,
        "partyName" TEXT NOT NULL,
        "partyAddress" TEXT NOT NULL DEFAULT '',
        "partyPhone" TEXT NOT NULL DEFAULT '',
        "reference" TEXT,
        "narration" TEXT NOT NULL DEFAULT '',
        "amount" DECIMAL NOT NULL DEFAULT 0,
        "paymentMethod" TEXT NOT NULL DEFAULT '',
        "preparedById" TEXT NOT NULL,
        "isDeleted" BOOLEAN NOT NULL DEFAULT false,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL,
        CONSTRAINT "IssuedDocument_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX "IssuedDocument_number_key" ON "IssuedDocument"("number")`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "IssuedDocument_date_idx" ON "IssuedDocument"("date")`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "IssuedDocument_type_idx" ON "IssuedDocument"("type")`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "IssuedDocument_partyName_idx" ON "IssuedDocument"("partyName")`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "IssuedDocument_createdAt_idx" ON "IssuedDocument"("createdAt")`,
    );
  }

  if (!(await tableExists("IssuedDocumentLine"))) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "IssuedDocumentLine" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "documentId" TEXT NOT NULL,
        "description" TEXT NOT NULL DEFAULT '',
        "quantity" DECIMAL NOT NULL DEFAULT 0,
        "rate" DECIMAL NOT NULL DEFAULT 0,
        "amount" DECIMAL NOT NULL DEFAULT 0,
        "lineNumber" INTEGER NOT NULL,
        CONSTRAINT "IssuedDocumentLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "IssuedDocument" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX "IssuedDocumentLine_documentId_idx" ON "IssuedDocumentLine"("documentId")`,
    );
  }

  if ((await tableExists("Voucher")) && !(await hasColumn("Voucher", "folioNumber"))) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Voucher" ADD COLUMN "folioNumber" TEXT`);
  }
}
