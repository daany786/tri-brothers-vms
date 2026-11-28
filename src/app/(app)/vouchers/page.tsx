import Link from "next/link";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/rbac";
import { listVouchers } from "@/lib/vouchers";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/utils";
import { VoucherFilters } from "@/components/vouchers/voucher-filters";
import { VoucherTable } from "@/components/vouchers/voucher-table";
import { Button } from "@/components/ui/button";
import type { VoucherStatus, VoucherType } from "@prisma/client";

export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const page = Number(str("page") ?? 1);
  const { rows, total, pageSize } = await listVouchers({
    q: str("q"),
    status: (str("status") as VoucherStatus | "ALL") ?? "ALL",
    type: (str("type") as VoucherType | "ALL") ?? "ALL",
    from: str("from"),
    to: str("to"),
    page,
  });
  const settings = await getSettings();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const query = new URLSearchParams(
    Object.fromEntries(
      ["q", "status", "type", "from", "to", "nl"]
        .map((k) => [k, str(k)])
        .filter((entry): entry is [string, string] => Boolean(entry[1])),
    ),
  ).toString();

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Vouchers</h1>
          <p className="text-sm text-muted-foreground">{total} records</p>
        </div>
        <Button asChild>
          <Link href="/vouchers/new">New voucher</Link>
        </Button>
      </div>
      <VoucherFilters
        q={str("q")}
        status={str("status")}
        type={str("type")}
        from={str("from")}
        to={str("to")}
        nl={str("nl")}
      />
      <VoucherTable
        currency={settings.currency}
        page={page}
        pages={pages}
        query={query}
        canDelete={can(user.role, "voucher:edit")}
        rows={rows.map((v) => ({
          id: v.id,
          journalNumber: v.journalNumber,
          date: formatDate(v.date),
          type: v.type,
          narration: v.narration,
          amount: v.entries.reduce((s, e) => s + Number(e.debit), 0),
          status: v.status,
          preparedBy: v.preparedBy.name,
          exportStatus: v.exportStatus,
        }))}
      />
    </div>
  );
}
