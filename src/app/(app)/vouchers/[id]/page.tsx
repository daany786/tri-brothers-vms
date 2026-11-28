import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getVoucher } from "@/lib/vouchers";
import { getSettings } from "@/lib/settings";
import { StatusBadge, typeLabel } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { formatMoney, formatNumber, formatDate } from "@/lib/utils";
import { ACTIVITY_LABEL } from "@/lib/activity-labels";
import { can } from "@/lib/rbac";

export default async function VoucherDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const voucher = await getVoucher(id);
  if (!voucher) notFound();
  const settings = await getSettings();
  const debit = voucher.entries.reduce((s, e) => s + Number(e.debit), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold">{voucher.journalNumber}</h1>
            <StatusBadge status={voucher.status} />
          </div>
          <p className="text-sm text-muted-foreground">
            {typeLabel(voucher.type)} · {formatDate(voucher.date)} ·{" "}
            {formatMoney(debit, settings.currency)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <a href={`/api/vouchers/${voucher.id}/pdf`} target="_blank">
              Download PDF
            </a>
          </Button>
          {can(user.role, "voucher:export") && (
            <>
              <Button variant="outline" asChild>
                <a href={`/api/export?format=iif&ids=${voucher.id}`}>
                  QuickBooks Desktop
                </a>
              </Button>
              <Button variant="outline" asChild>
                <a href={`/api/export?format=qbo&ids=${voucher.id}`}>
                  QuickBooks Online
                </a>
              </Button>
            </>
          )}
          {can(user.role, "voucher:edit") && voucher.status !== "POSTED" && (
            <Button asChild>
              <Link href={`/vouchers/${voucher.id}/edit`}>Edit</Link>
            </Button>
          )}
        </div>
      </div>

      <section className="rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">Narration</p>
        <p>{voucher.narration || "—"}</p>
        {voucher.folioNumber && (
          <p className="mt-2 text-sm">Folio: {voucher.folioNumber}</p>
        )}
        {voucher.referenceNumber && (
          <p className="mt-2 text-sm">Reference: {voucher.referenceNumber}</p>
        )}
        {voucher.rejectionReason && (
          <p className="mt-2 text-sm text-red-600">
            Rejected: {voucher.rejectionReason}
          </p>
        )}
      </section>

      <div className="overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Account</th>
              <th className="px-3 py-2 text-left">Description</th>
              <th className="px-3 py-2 text-right">Debit</th>
              <th className="px-3 py-2 text-right">Credit</th>
            </tr>
          </thead>
          <tbody>
            {voucher.entries.map((e) => (
              <tr key={e.id} className="border-t">
                <td className="px-3 py-2">{e.account.name}</td>
                <td className="px-3 py-2">{e.description}</td>
                <td className="px-3 py-2 text-right">
                  {Number(e.debit) ? formatNumber(Number(e.debit)) : ""}
                </td>
                <td className="px-3 py-2 text-right">
                  {Number(e.credit) ? formatNumber(Number(e.credit)) : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {voucher.attachments.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Attachments</h2>
          <div className="flex flex-wrap gap-2">
            {voucher.attachments.map((a) => (
              <a
                key={a.id}
                className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
                href={`/api/attachments/${a.id}`}
                target="_blank"
              >
                {a.fileName}
              </a>
            ))}
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-sm font-semibold">Approval history</h2>
          <div className="space-y-2 text-sm">
            {voucher.approvalHistory.map((h) => (
              <p key={h.id}>
                {h.action} by {h.user.name}
                {h.comment ? ` — ${h.comment}` : ""} ·{" "}
                {h.createdAt.toLocaleString()}
              </p>
            ))}
            {voucher.approvalHistory.length === 0 && (
              <p className="text-muted-foreground">No approval events yet.</p>
            )}
          </div>
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold">Activity</h2>
          <div className="space-y-2 text-sm">
            {voucher.activityLogs.map((log) => (
              <p key={log.id}>
                {ACTIVITY_LABEL[log.action]} · {log.user?.name} ·{" "}
                {log.createdAt.toLocaleString()}
              </p>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
