import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { peekNextJournalNumber, getSettings } from "@/lib/settings";
import { VoucherEditor } from "@/components/vouchers/voucher-editor";
import { localToday } from "@/lib/utils";

export default async function NewVoucherPage() {
  const user = await requirePermission("voucher:create");
  const [journalNumber, costCenters, projects, settings] = await Promise.all([
    peekNextJournalNumber(),
    prisma.costCenter.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.project.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    getSettings(),
  ]);

  return (
    <VoucherEditor
      mode="create"
      journalNumber={journalNumber}
      currency={settings.currency}
      role={user.role}
      autosaveSeconds={settings.draftAutosaveSeconds}
      costCenters={costCenters}
      projects={projects}
      initial={{
        date: localToday(),
        type: "JOURNAL",
        referenceNumber: "",
        folioNumber: "",
        narration: "",
        vendorName: "",
        status: "APPROVED",
        preparedBy: user.name,
        entries: [],
        attachments: [],
      }}
    />
  );
}
