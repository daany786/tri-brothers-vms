import Link from "next/link";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/rbac";
import { listIssuedDocuments } from "@/lib/documents";
import { DOCUMENT_TYPE_LABEL } from "@/lib/document-labels";
import { getSettings } from "@/lib/settings";
import { formatDate } from "@/lib/utils";
import { DocumentTable } from "@/components/documents/document-table";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import type { IssuedDocType } from "@prisma/client";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const page = Number(str("page") ?? 1);
  const type = (str("type") as IssuedDocType | "ALL") ?? "ALL";
  const { rows, total, pageSize } = await listIssuedDocuments({
    q: str("q"),
    type,
    from: str("from"),
    to: str("to"),
    page,
  });
  const settings = await getSettings();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const query = new URLSearchParams(
    Object.fromEntries(
      ["q", "type", "from", "to"]
        .map((k) => [k, str(k)])
        .filter((entry): entry is [string, string] => Boolean(entry[1])),
    ),
  ).toString();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="text-sm text-muted-foreground">
            {total} invoices, receiving and payment documents
          </p>
        </div>
        {can(user.role, "voucher:create") && (
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/documents/new?type=PAYMENT">New payment document</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/documents/new?type=RECEIPT">New receiving document</Link>
            </Button>
            <Button asChild>
              <Link href="/documents/new?type=INVOICE">New invoice</Link>
            </Button>
          </div>
        )}
      </div>

      <form className="flex flex-wrap items-end gap-3 rounded-xl border p-3">
        <div className="min-w-48 flex-1">
          <Input name="q" defaultValue={str("q") ?? ""} placeholder="Search number, name…" />
        </div>
        <NativeSelect name="type" defaultValue={type} className="w-48">
          <option value="ALL">All types</option>
          <option value="INVOICE">{DOCUMENT_TYPE_LABEL.INVOICE}</option>
          <option value="RECEIPT">{DOCUMENT_TYPE_LABEL.RECEIPT}</option>
          <option value="PAYMENT">{DOCUMENT_TYPE_LABEL.PAYMENT}</option>
        </NativeSelect>
        <Input type="date" name="from" defaultValue={str("from") ?? ""} className="w-40" />
        <Input type="date" name="to" defaultValue={str("to") ?? ""} className="w-40" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>

      <DocumentTable
        currency={settings.currency}
        page={page}
        pages={pages}
        query={query}
        canDelete={can(user.role, "voucher:edit")}
        rows={rows.map((row) => ({
          id: row.id,
          number: row.number,
          date: formatDate(row.date),
          type: row.type,
          partyName: row.partyName,
          amount: Number(row.amount),
          preparedBy: row.preparedBy.name,
        }))}
      />
    </div>
  );
}
