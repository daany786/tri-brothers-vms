import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/session";
import { getVoucher } from "@/lib/vouchers";
import { getSettings } from "@/lib/settings";
import { VoucherEditor } from "@/components/vouchers/voucher-editor";
import { toDateInputValue } from "@/lib/utils";

export default async function EditVoucherPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePermission("voucher:edit");
  const { id } = await params;
  const voucher = await getVoucher(id);
  if (!voucher) notFound();
  const [costCenters, projects, settings] = await Promise.all([
    prisma.costCenter.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.project.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    getSettings(),
  ]);

  return (
    <VoucherEditor
      mode="edit"
      voucherId={voucher.id}
      journalNumber={voucher.journalNumber}
      currency={settings.currency}
      role={user.role}
      autosaveSeconds={settings.draftAutosaveSeconds}
      costCenters={costCenters}
      projects={projects}
      initial={{
        date: toDateInputValue(voucher.date),
        type: voucher.type,
        referenceNumber: voucher.referenceNumber ?? "",
        folioNumber: voucher.folioNumber ?? "",
        narration: voucher.narration,
        vendorName: voucher.vendorName ?? "",
        status: voucher.status,
        preparedBy: voucher.preparedBy.name,
        approvedBy: voucher.approvedBy?.name,
        anomalyFlags: (voucher.anomalyFlags as { code: string; message: string }[] | null) ?? null,
        entries: voucher.entries.map((e) => ({
          key: e.id,
          accountId: e.accountId,
          accountName: e.account.name,
          description: e.description,
          debit: Number(e.debit) ? String(Number(e.debit)) : "",
          credit: Number(e.credit) ? String(Number(e.credit)) : "",
          costCenterId: e.costCenterId ?? "",
          projectId: e.projectId ?? "",
        })),
        attachments: voucher.attachments.map((a) => ({
          id: a.id,
          fileName: a.fileName,
          mimeType: a.mimeType,
          url: `/api/attachments/${a.id}`,
        })),
      }}
    />
  );
}
