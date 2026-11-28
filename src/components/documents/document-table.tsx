"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/utils";
import { DOCUMENT_TYPE_LABEL } from "@/lib/document-labels";
import { pdfFileName, savePdfWithFolderMemory } from "@/components/vouchers/save-pdf";
import type { IssuedDocType } from "@prisma/client";

export type DocumentRow = {
  id: string;
  number: string;
  date: string;
  type: IssuedDocType;
  partyName: string;
  amount: number;
  preparedBy: string;
};

export function DocumentTable({
  rows,
  currency,
  page,
  pages,
  query,
  canDelete,
}: {
  rows: DocumentRow[];
  currency: string;
  page: number;
  pages: number;
  query: string;
  canDelete: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);

  async function downloadPdf(row: DocumentRow) {
    setBusy(row.id);
    try {
      const res = await fetch(`/api/documents/${row.id}/pdf?download=1`);
      if (!res.ok) throw new Error("PDF failed");
      const blob = await res.blob();
      const fileName = pdfFileName(row.number);
      const mode = await savePdfWithFolderMemory(blob, fileName);
      if (mode === "folder") toast.success(`PDF saved as ${fileName}`);
      else toast.success(`PDF downloaded as ${fileName}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "PDF failed");
    } finally {
      setBusy(null);
    }
  }

  async function remove(row: DocumentRow) {
    if (!confirm(`Delete ${row.number}?`)) return;
    setBusy(row.id);
    try {
      const res = await fetch(`/api/documents/${row.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Delete failed");
      }
      toast.success("Document deleted");
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  const q = query ? `&${query}` : "";

  return (
    <div className="overflow-hidden rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Number</th>
            <th className="px-3 py-2 text-left font-medium">Date</th>
            <th className="px-3 py-2 text-left font-medium">Type</th>
            <th className="px-3 py-2 text-left font-medium">Party</th>
            <th className="px-3 py-2 text-right font-medium">Amount</th>
            <th className="px-3 py-2 text-left font-medium">Prepared by</th>
            <th className="px-3 py-2 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                No documents yet.
              </td>
            </tr>
          )}
          {rows.map((row) => (
            <tr key={row.id} className="border-t">
              <td className="px-3 py-2 font-medium">
                <Link href={`/documents/${row.id}/edit`} className="hover:underline">
                  {row.number}
                </Link>
              </td>
              <td className="px-3 py-2">{row.date}</td>
              <td className="px-3 py-2">
                <Badge
                  variant={
                    row.type === "INVOICE" ? "info" : row.type === "PAYMENT" ? "warning" : "success"
                  }
                >
                  {DOCUMENT_TYPE_LABEL[row.type]}
                </Badge>
              </td>
              <td className="px-3 py-2">{row.partyName}</td>
              <td className="px-3 py-2 text-right">{formatMoney(row.amount, currency)}</td>
              <td className="px-3 py-2">{row.preparedBy}</td>
              <td className="px-3 py-2">
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" asChild>
                    <a href={`/api/documents/${row.id}/pdf`} target="_blank">
                      Print
                    </a>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy === row.id}
                    onClick={() => void downloadPdf(row)}
                  >
                    Save
                  </Button>
                  {canDelete && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy === row.id}
                      onClick={() => void remove(row)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 border-t px-3 py-2 text-sm">
          <Button variant="outline" size="sm" asChild disabled={page <= 1}>
            <Link href={`/documents?page=${page - 1}${q}`}>Previous</Link>
          </Button>
          <span>
            {page} / {pages}
          </span>
          <Button variant="outline" size="sm" asChild disabled={page >= pages}>
            <Link href={`/documents?page=${page + 1}${q}`}>Next</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
