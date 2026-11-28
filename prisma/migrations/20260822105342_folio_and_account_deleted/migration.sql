-- AlterEnum
ALTER TYPE "ActivityAction" ADD VALUE 'ACCOUNT_DELETED';

-- AlterTable
ALTER TABLE "Voucher" ADD COLUMN     "folioNumber" TEXT;
