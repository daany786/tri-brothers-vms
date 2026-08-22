import Link from "next/link";
import { requireUser } from "@/lib/session";
import { listVouchers } from "@/lib/vouchers";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/utils";
import { StatusBadge, typeLabel } from "@/components/status-badge";
import { VoucherFilters } from "@/components/vouchers/voucher-filters";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { VoucherStatus, VoucherType } from "@prisma/client";

export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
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
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Journal #</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Narration</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Prepared</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((v) => {
              const amount = v.entries.reduce((s, e) => s + Number(e.debit), 0);
              return (
                <TableRow key={v.id}>
                  <TableCell>
                    <Link className="font-medium text-primary" href={`/vouchers/${v.id}`}>
                      {v.journalNumber}
                    </Link>
                  </TableCell>
                  <TableCell>{v.date.toISOString().slice(0, 10)}</TableCell>
                  <TableCell>{typeLabel(v.type)}</TableCell>
                  <TableCell className="max-w-sm truncate">{v.narration}</TableCell>
                  <TableCell className="text-right">
                    {formatMoney(amount, settings.currency)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={v.status} />
                  </TableCell>
                  <TableCell>{v.preparedBy.name}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <div className="flex gap-2">
        {page > 1 && (
          <Button variant="outline" asChild>
            <Link href={`/vouchers?page=${page - 1}`}>Previous</Link>
          </Button>
        )}
        {page < pages && (
          <Button variant="outline" asChild>
            <Link href={`/vouchers?page=${page + 1}`}>Next</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
