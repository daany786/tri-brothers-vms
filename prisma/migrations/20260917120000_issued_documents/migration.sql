-- CreateEnum
CREATE TYPE "IssuedDocType" AS ENUM ('INVOICE', 'RECEIPT');

-- CreateTable
CREATE TABLE "IssuedDocument" (
    "id" TEXT NOT NULL,
    "type" "IssuedDocType" NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "partyName" TEXT NOT NULL,
    "partyAddress" TEXT NOT NULL DEFAULT '',
    "partyPhone" TEXT NOT NULL DEFAULT '',
    "reference" TEXT,
    "narration" TEXT NOT NULL DEFAULT '',
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "paymentMethod" TEXT NOT NULL DEFAULT '',
    "preparedById" TEXT NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IssuedDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IssuedDocumentLine" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "quantity" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "rate" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "lineNumber" INTEGER NOT NULL,

    CONSTRAINT "IssuedDocumentLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IssuedDocument_number_key" ON "IssuedDocument"("number");

-- CreateIndex
CREATE INDEX "IssuedDocument_date_idx" ON "IssuedDocument"("date");

-- CreateIndex
CREATE INDEX "IssuedDocument_type_idx" ON "IssuedDocument"("type");

-- CreateIndex
CREATE INDEX "IssuedDocument_partyName_idx" ON "IssuedDocument"("partyName");

-- CreateIndex
CREATE INDEX "IssuedDocument_createdAt_idx" ON "IssuedDocument"("createdAt");

-- CreateIndex
CREATE INDEX "IssuedDocumentLine_documentId_idx" ON "IssuedDocumentLine"("documentId");

-- AddForeignKey
ALTER TABLE "IssuedDocument" ADD CONSTRAINT "IssuedDocument_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssuedDocumentLine" ADD CONSTRAINT "IssuedDocumentLine_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "IssuedDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
