"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusBadge, typeLabel } from "@/components/status-badge";
import { formatMoney } from "@/lib/utils";
import type { VoucherStatus, VoucherType } from "@prisma/client";
import { pdfRangeFileName, savePdfWithFolderMemory } from "@/components/vouchers/save-pdf";

function journalSeq(value: string) {
  const match = value
    .split("#DEL#")[0]
    ?.trim()
    .match(/^(?:JV-)?(\d+)/i);
  if (!match) return 0;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : 0;
}

export type VoucherRow = {
  id: string;
  journalNumber: string;
  date: string;
  type: VoucherType;
  narration: string;
  amount: number;
  status: VoucherStatus;
  preparedBy: string;
  exportStatus: string;
};

export function VoucherTable({
  rows,
  currency,
  page,
  pages,
  query,
  canDelete,
}: {
  rows: VoucherRow[];
  currency: string;
  page: number;
  pages: number;
  query: string;
  canDelete: boolean;
}) {
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const ids = useMemo(
    () => rows.filter((r) => selected[r.id]).map((r) => r.id),
    [rows, selected],
  );
  const allChecked = rows.length > 0 && rows.every((r) => selected[r.id]);

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = {};
    if (checked) {
      for (const row of rows) next[row.id] = true;
    }
    setSelected(next);
  }

  async function downloadSelected(kind: "pdf" | "iif" | "qbo") {
    if (!ids.length) {
      toast.error("Select at least one voucher.");
      return;
    }
    setBusy(kind);
    try {
      const url =
        kind === "pdf" ? "/api/vouchers/bulk-pdf" : `/api/export?format=${kind}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, format: kind === "pdf" ? undefined : kind }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Export failed");
      }
      const blob = await res.blob();
      if (kind === "pdf") {
        const selectedRows = rows.filter((r) => selected[r.id]);
        const ordered = [...selectedRows].sort((a, b) => {
          const as = journalSeq(a.journalNumber);
          const bs = journalSeq(b.journalNumber);
          if (as !== bs) return as - bs;
          return a.journalNumber.localeCompare(b.journalNumber);
        });
        const start = ordered[0]?.journalNumber ?? "voucher";
        const end = ordered[ordered.length - 1]?.journalNumber ?? start;
        const fileName = pdfRangeFileName(start, end);
        try {
          const mode = await savePdfWithFolderMemory(blob, fileName);
          if (mode === "folder") {
            toast.success(`PDF saved as ${fileName}`);
          } else if (mode === "blocked") {
            toast.error(
              "That folder cannot be used (it has system files). The PDF was downloaded instead — next time pick Desktop, Documents, or Downloads.",
            );
          } else {
            toast.success(`PDF downloaded as ${fileName}`);
          }
        } catch {
          toast.error("PDF could not be saved");
        }
        return;
      }
      const name =
        kind === "iif"
          ? "quickbooks-journal-entries.iif"
          : "quickbooks-journal-entries.csv";
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      a.click();
      URL.revokeObjectURL(href);
      toast.success(
        "QuickBooks file downloaded — import it to create journal entries",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  async function deleteSelected() {
    if (!ids.length) {
      toast.error("Select at least one voucher.");
      return;
    }
    if (!confirm(`Delete ${ids.length} voucher(s)? This cannot be undone from the list.`)) {
      return;
    }
    setBusy("delete");
    try {
      const res = await fetch("/api/vouchers/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Delete failed");
      toast.success("Voucher(s) deleted");
      setSelected({});
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  async function deleteOne(id: string, journalNumber: string) {
    if (!confirm(`Delete ${journalNumber}?`)) return;
    setBusy(id);
    try {
      const res = await fetch(`/api/vouchers/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Delete failed");
      toast.success(`${journalNumber} deleted`);
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  const pageHref = (p: number) => `/vouchers?${withPage(query, p)}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
        <p className="mr-2 text-sm text-muted-foreground">
          {ids.length} selected
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={!ids.length || busy !== null}
          onClick={() => void downloadSelected("pdf")}
        >
          {busy === "pdf" ? "Downloading…" : "Download PDFs"}
        </Button>
        <Button
          size="sm"
          disabled={!ids.length || busy !== null}
          onClick={() => void downloadSelected("iif")}
        >
          {busy === "iif" ? "Exporting…" : "QuickBooks Desktop (.iif)"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!ids.length || busy !== null}
          onClick={() => void downloadSelected("qbo")}
        >
          {busy === "qbo" ? "Exporting…" : "QuickBooks Online (.csv)"}
        </Button>
        {canDelete && (
          <Button
            size="sm"
            variant="destructive"
            disabled={!ids.length || busy !== null}
            onClick={() => void deleteSelected()}
          >
            {busy === "delete" ? "Deleting…" : "Delete selected"}
          </Button>
        )}
        <p className="w-full text-xs text-muted-foreground">
          Desktop: File → Utilities → Import → IIF Files. Online: Settings →
          Import data → Journal entries. Account names in QuickBooks must match
          this software.
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={(e) => toggleAll(e.target.checked)}
                  aria-label="Select all on this page"
                />
              </th>
              <th className="px-3 py-2 text-left">Journal #</th>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">Narration</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2 text-left">Status</th>
              <th className="px-3 py-2 text-left">Prepared</th>
              {canDelete && <th className="w-16 px-3 py-2" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className="border-t">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[v.id])}
                    onChange={(e) =>
                      setSelected((prev) => ({
                        ...prev,
                        [v.id]: e.target.checked,
                      }))
                    }
                    aria-label={`Select ${v.journalNumber}`}
                  />
                </td>
                <td className="px-3 py-2">
                  <Link className="font-medium text-primary" href={`/vouchers/${v.id}`}>
                    {v.journalNumber}
                  </Link>
                </td>
                <td className="px-3 py-2">{v.date}</td>
                <td className="px-3 py-2">{typeLabel(v.type)}</td>
                <td className="max-w-sm truncate px-3 py-2">{v.narration}</td>
                <td className="px-3 py-2 text-right">
                  {formatMoney(v.amount, currency)}
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-col gap-1">
                    <StatusBadge status={v.status} />
                    {v.exportStatus === "EXPORTED" && (
                      <span className="text-[10px] text-muted-foreground">
                        Exported to QB
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2">{v.preparedBy}</td>
                {canDelete && (
                  <td className="px-3 py-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null || v.status === "POSTED"}
                      onClick={() => void deleteOne(v.id, v.journalNumber)}
                    >
                      Delete
                    </Button>
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={canDelete ? 9 : 8} className="px-3 py-8 text-center text-muted-foreground">
                  No vouchers found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex gap-2">
        {page > 1 && (
          <Button variant="outline" asChild>
            <Link href={pageHref(page - 1)}>Previous</Link>
          </Button>
        )}
        {page < pages && (
          <Button variant="outline" asChild>
            <Link href={pageHref(page + 1)}>Next</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

function withPage(query: string, page: number) {
  const params = new URLSearchParams(query);
  params.set("page", String(page));
  return params.toString();
}
