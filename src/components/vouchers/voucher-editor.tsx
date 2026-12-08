"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  FileText,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { AccountCombobox } from "@/components/vouchers/account-combobox";
import { StatusBadge } from "@/components/status-badge";
import { formatNumber, roundMoney, toDateInputValue, toNumber } from "@/lib/utils";
import type { VoucherStatus, VoucherType, Role } from "@prisma/client";
import { can } from "@/lib/rbac";
import { useVoucherDraft } from "@/stores/voucher-draft";
import { pdfFileName, savePdfWithFolderMemory } from "@/components/vouchers/save-pdf";

export type EditorEntry = {
  key: string;
  accountId?: string;
  accountName: string;
  description: string;
  debit: string;
  credit: string;
  costCenterId: string;
  projectId: string;
};

export type AttachmentPreview = {
  id?: string;
  fileName: string;
  mimeType: string;
  url: string;
  file?: File;
};

type Lookup = { id: string; name: string };

type Props = {
  mode: "create" | "edit";
  voucherId?: string;
  journalNumber: string;
  initial: {
    date: string;
    type: VoucherType;
    referenceNumber: string;
    folioNumber: string;
    narration: string;
    vendorName: string;
    status: VoucherStatus;
    preparedBy: string;
    approvedBy?: string | null;
    entries: EditorEntry[];
    attachments: AttachmentPreview[];
    anomalyFlags?: { code: string; message: string }[] | null;
  };
  costCenters: Lookup[];
  projects: Lookup[];
  currency: string;
  role: Role;
  autosaveSeconds: number;
};

function emptyEntry(): EditorEntry {
  return {
    key: crypto.randomUUID(),
    accountName: "",
    description: "",
    debit: "",
    credit: "",
    costCenterId: "",
    projectId: "",
  };
}

export function VoucherEditor({
  voucherId,
  journalNumber: initialJournalNumber,
  initial,
  costCenters,
  projects,
  currency,
  role,
  autosaveSeconds,
}: Props) {
  const router = useRouter();
  const [date, setDate] = useState(initial.date);
  const [journalNumber, setJournalNumber] = useState(initialJournalNumber);
  const [folioNumber, setFolioNumber] = useState(initial.folioNumber ?? "");
  const [type, setType] = useState<VoucherType>(initial.type);
  const [referenceNumber, setReferenceNumber] = useState(initial.referenceNumber);
  const [narration, setNarration] = useState(initial.narration);
  const [vendorName, setVendorName] = useState(initial.vendorName);
  const [entries, setEntries] = useState<EditorEntry[]>(
    initial.entries.length >= 2 ? initial.entries : [emptyEntry(), emptyEntry()],
  );
  const [attachments, setAttachments] = useState<AttachmentPreview[]>(
    initial.attachments,
  );
  const [status, setStatus] = useState(initial.status);
  const [id, setId] = useState(voucherId);
  const [saving, setSaving] = useState(false);
  const [duplicates, setDuplicates] = useState<string[]>([]);
  const [ocrBusy, setOcrBusy] = useState(false);
  const dropRef = useRef<HTMLLabelElement>(null);
  const canEdit = status !== "POSTED";
  const locked = !canEdit;

  const totals = useMemo(() => {
    const debit = roundMoney(
      entries.reduce((s, e) => s + toNumber(e.debit), 0),
    );
    const credit = roundMoney(
      entries.reduce((s, e) => s + toNumber(e.credit), 0),
    );
    return { debit, credit, difference: roundMoney(debit - credit) };
  }, [entries]);

  const balanced = Math.abs(totals.difference) < 0.009 && totals.debit > 0;

  const payload = useCallback(
    () => ({
      id,
      date,
      type,
      journalNumber,
      folioNumber,
      referenceNumber,
      narration,
      vendorName,
      entries: entries.map((e) => ({
        accountId: e.accountId,
        accountName: e.accountName,
        description: e.description,
        debit: toNumber(e.debit),
        credit: toNumber(e.credit),
        costCenterId: e.costCenterId || null,
        projectId: e.projectId || null,
      })),
    }),
    [id, date, type, journalNumber, folioNumber, referenceNumber, narration, vendorName, entries],
  );

  async function persist(silent = false) {
    if (!balanced) {
      if (!silent) toast.error("Debit and Credit totals must match.");
      return;
    }
    setSaving(true);
    try {
      const wasNew = !id;
      const res = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setId(data.voucher.id);
      setJournalNumber(data.voucher.journalNumber);
      setStatus(data.voucher.status);
      setDuplicates(data.duplicates ?? []);
      useVoucherDraft.getState().setDraft({ id: data.voucher.id, at: Date.now() });
      await uploadNewFiles(data.voucher.id);
      if (!silent) {
        toast.success("Voucher saved");
        await downloadVoucherPdf(data.voucher.id, data.voucher.journalNumber);
      }
      if (wasNew) {
        router.replace(`/vouchers/${data.voucher.id}/edit`);
      } else {
        router.refresh();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function uploadNewFiles(voucherIdToUse: string) {
    const pending = attachments.filter((a) => a.file);
    if (!pending.length) return;
    for (const item of pending) {
      const form = new FormData();
      form.set("file", item.file!);
      form.set("voucherId", voucherIdToUse);
      const res = await fetch("/api/attachments", { method: "POST", body: form });
      if (!res.ok) throw new Error("Attachment upload failed");
    }
    setAttachments((prev) =>
      prev.map((a) => ({ ...a, file: undefined })),
    );
  }

  async function downloadVoucherPdf(voucherIdToUse: string, number: string) {
    try {
      const res = await fetch(
        `/api/vouchers/${voucherIdToUse}/pdf?download=1&attachments=1`,
      );
      if (!res.ok) throw new Error("PDF failed");
      const blob = await res.blob();
      const fileName = pdfFileName(number);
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
    } catch (error) {
      toast.error("Voucher saved, but the PDF could not be saved");
    }
  }

  useEffect(() => {
    function onSave() {
      void persist();
    }
    function onPrint() {
      if (id) window.open(`/api/vouchers/${id}/pdf`, "_blank");
    }
    document.addEventListener("vms:save", onSave);
    document.addEventListener("vms:print", onPrint);
    return () => {
      document.removeEventListener("vms:save", onSave);
      document.removeEventListener("vms:print", onPrint);
    };
  });

  useEffect(() => {
    if (locked || !balanced) return;
    const ms = Math.max(10, autosaveSeconds) * 1000;
    const t = setInterval(() => {
      void persist(true);
    }, ms);
    return () => clearInterval(t);
  }, [autosaveSeconds, balanced, locked, persist]);

  function updateEntry(key: string, patch: Partial<EditorEntry>) {
    setEntries((rows) => {
      const next = rows.map((row) => {
        if (row.key !== key) return row;
        const updated = { ...row, ...patch };
        if (patch.debit !== undefined && toNumber(patch.debit) > 0) {
          updated.credit = "";
        }
        if (patch.credit !== undefined && toNumber(patch.credit) > 0) {
          updated.debit = "";
        }
        return updated;
      });
      if (patch.debit === undefined) return next;
      return autoFillCredit(next);
    });
  }

  function autoFillCredit(rows: EditorEntry[]): EditorEntry[] {
    const debitSum = roundMoney(rows.reduce((s, e) => s + toNumber(e.debit), 0));
    const creditLines = rows.filter((e) => toNumber(e.debit) === 0);
    if (!creditLines.length || debitSum <= 0) return rows;
    const targetKey = creditLines[0].key;
    const otherCredit = roundMoney(
      creditLines
        .filter((e) => e.key !== targetKey)
        .reduce((s, e) => s + toNumber(e.credit), 0),
    );
    const remaining = roundMoney(debitSum - otherCredit);
    return rows.map((row) => {
      if (row.key !== targetKey) return row;
      return {
        ...row,
        debit: "",
        credit: remaining > 0 ? String(remaining) : "",
      };
    });
  }

  function addFiles(files: FileList | File[]) {
    const accepted = [...files].filter((f) =>
      ["application/pdf", "image/jpeg", "image/jpg", "image/png"].includes(f.type),
    );
    if (!accepted.length) {
      toast.error("Only PDF, JPG, and PNG files are allowed.");
      return;
    }
    setAttachments((prev) => [
      ...prev,
      ...accepted.map((file) => ({
        fileName: file.name,
        mimeType: file.type,
        url: URL.createObjectURL(file),
        file,
      })),
    ]);
  }

  async function runOcr(file: File) {
    setOcrBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/ai/ocr", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "OCR failed");
      if (data.vendorName) setVendorName(data.vendorName);
      if (data.invoiceDate) setDate(data.invoiceDate);
      if (data.invoiceNumber) setReferenceNumber(data.invoiceNumber);
      if (data.narration) setNarration(data.narration);
      if (data.amount) {
        setEntries([
          {
            ...emptyEntry(),
            accountName: data.debitAccountName || "",
            debit: String(data.amount),
            description: data.vendorName || "Invoice",
          },
          {
            ...emptyEntry(),
            accountName: data.creditAccountName || "Bank",
            credit: String(data.amount),
            description: "Payment",
          },
        ]);
      }
      toast.success("Invoice scanned — review suggested accounts");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "OCR failed");
    } finally {
      setOcrBusy(false);
    }
  }

  async function suggestFromNarration() {
    const res = await fetch("/api/ai/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ narration, vendorName, voucherType: type }),
    });
    const data = await res.json();
    if (data.debitAccountName || data.creditAccountName) {
      setEntries((rows) => {
        const next = [...rows];
        if (next[0] && data.debitAccountName) {
          next[0] = { ...next[0], accountName: data.debitAccountName };
        }
        if (next[1] && data.creditAccountName) {
          next[1] = { ...next[1], accountName: data.creditAccountName };
        }
        return next;
      });
    }
    if (!narration && data.narration) setNarration(data.narration);
    toast.success(data.reason || "Suggestions applied");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">
              {journalNumber}
            </h1>
            <StatusBadge status={status} />
          </div>
          <p className="text-sm text-muted-foreground">
            Prepared by {initial.preparedBy}
            {initial.approvedBy ? ` · Approved by ${initial.approvedBy}` : ""}
          </p>
        </div>
      </div>

      {!balanced && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          Debit and Credit totals must match.
        </div>
      )}
      {duplicates.length > 0 && (
        <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          Possible duplicate of {duplicates.join(", ")}
        </div>
      )}
      {initial.anomalyFlags?.map((flag) => (
        <div
          key={flag.code}
          className="rounded-md border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-900"
        >
          {flag.message}
        </div>
      ))}

      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-sm md:grid-cols-3">
        <div>
          <Label>Journal number</Label>
          <Input
            className="mt-1 font-mono"
            value={journalNumber}
            disabled={locked}
            onChange={(e) => setJournalNumber(e.target.value)}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Daily vouchers use numbers. For highlighted entries you can add
            letters after the number (e.g. 000123A).
          </p>
        </div>
        <div>
          <Label>Folio number</Label>
          <Input
            className="mt-1"
            value={folioNumber}
            disabled={locked}
            onChange={(e) => setFolioNumber(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div>
          <Label>Date</Label>
          <Input
            type="date"
            className="mt-1"
            value={date}
            disabled={locked}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div>
          <Label>Voucher type</Label>
          <NativeSelect
            className="mt-1"
            value={type}
            disabled={locked}
            onChange={(e) => setType(e.target.value as VoucherType)}
          >
            <option value="JOURNAL">Journal Voucher</option>
            <option value="PAYMENT">Payment Voucher</option>
            <option value="RECEIPT">Receipt Voucher</option>
            <option value="CONTRA">Contra Voucher</option>
          </NativeSelect>
        </div>
        <div>
          <Label>Reference number</Label>
          <Input
            className="mt-1"
            value={referenceNumber}
            disabled={locked}
            onChange={(e) => setReferenceNumber(e.target.value)}
          />
        </div>
        <div>
          <Label>Vendor</Label>
          <Input
            className="mt-1"
            value={vendorName}
            disabled={locked}
            onChange={(e) => setVendorName(e.target.value)}
            placeholder="Optional"
          />
        </div>
        <div className="md:col-span-3">
          <div className="flex items-center justify-between">
            <Label>Narration</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={locked}
              onClick={() => void suggestFromNarration()}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI suggest
            </Button>
          </div>
          <Textarea
            className="mt-1"
            rows={2}
            value={narration}
            disabled={locked}
            onChange={(e) => setNarration(e.target.value)}
          />
        </div>
      </div>

      <div className="rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Double-entry lines</h2>
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            onClick={() => setEntries((e) => autoFillCredit([...e, emptyEntry()]))}
          >
            <Plus className="h-4 w-4" />
            Add line
          </Button>
        </div>
        <div className="min-h-[22rem] overflow-visible p-1">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Account</th>
                <th className="px-3 py-2 text-left">Description</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
                <th className="px-3 py-2 text-left">Cost center</th>
                <th className="px-3 py-2 text-left">Project</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.key} className="border-t">
                  <td className="min-w-[18rem] p-2 align-top">
                    <AccountCombobox
                      value={entry.accountName}
                      disabled={locked}
                      onChange={(name, accountId) =>
                        updateEntry(entry.key, { accountName: name, accountId })
                      }
                    />
                  </td>
                  <td className="min-w-40 p-2">
                    <Input
                      value={entry.description}
                      disabled={locked}
                      onChange={(e) =>
                        updateEntry(entry.key, { description: e.target.value })
                      }
                    />
                  </td>
                  <td className="w-32 p-2">
                    <Input
                      className="text-right"
                      inputMode="decimal"
                      value={entry.debit}
                      disabled={locked}
                      onChange={(e) =>
                        updateEntry(entry.key, { debit: e.target.value })
                      }
                    />
                  </td>
                  <td className="w-32 p-2">
                    <Input
                      className="text-right"
                      inputMode="decimal"
                      value={entry.credit}
                      disabled={locked}
                      onChange={(e) =>
                        updateEntry(entry.key, { credit: e.target.value })
                      }
                    />
                  </td>
                  <td className="w-36 p-2">
                    <NativeSelect
                      value={entry.costCenterId}
                      disabled={locked}
                      onChange={(e) =>
                        updateEntry(entry.key, { costCenterId: e.target.value })
                      }
                    >
                      <option value="">—</option>
                      {costCenters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td className="w-36 p-2">
                    <NativeSelect
                      value={entry.projectId}
                      disabled={locked}
                      onChange={(e) =>
                        updateEntry(entry.key, { projectId: e.target.value })
                      }
                    >
                      <option value="">—</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td className="p-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={locked || entries.length <= 2}
                      onClick={() =>
                        setEntries((rows) =>
                          autoFillCredit(rows.filter((r) => r.key !== entry.key)),
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-3 gap-4 border-t bg-muted/40 px-4 py-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Total debit</p>
            <p className="font-semibold">
              {formatNumber(totals.debit)} {currency}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total credit</p>
            <p className="font-semibold">
              {formatNumber(totals.credit)} {currency}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Difference</p>
            <p
              className={
                totals.difference === 0
                  ? "font-semibold text-emerald-600"
                  : "font-semibold text-red-600"
              }
            >
              {formatNumber(totals.difference)} {currency}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 shadow-sm">
        <h2 className="text-sm font-semibold">Attachments</h2>
        <p className="mb-3 text-xs text-muted-foreground">
          PDF, JPG, PNG · drag and drop · OCR can fill the voucher from an invoice
        </p>
        <label
          ref={dropRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(e.dataTransfer.files);
          }}
          className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground hover:bg-muted/40"
        >
          <Upload className="mb-2 h-5 w-5" />
          Drop files here or click to browse
          <input
            type="file"
            multiple
            hidden
            accept=".pdf,.jpg,.jpeg,.png"
            disabled={locked}
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
            }}
          />
        </label>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {attachments.map((file) => (
            <div key={file.url} className="overflow-hidden rounded-md border">
              {file.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={file.url} alt="" className="h-36 w-full object-cover" />
              ) : (
                <div className="flex h-36 items-center justify-center bg-muted">
                  <FileText className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
              <div className="flex items-center justify-between px-2 py-1 text-xs">
                <span className="truncate">{file.fileName}</span>
                {file.file && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={ocrBusy}
                    onClick={() => void runOcr(file.file!)}
                  >
                    OCR
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {can(role, "voucher:export") && id && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href={`/api/export?format=iif&ids=${id}`}>
              Export to QuickBooks Desktop (.iif)
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href={`/api/export?format=qbo&ids=${id}`}>
              Export to QuickBooks Online (.csv)
            </a>
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button
          variant="outline"
          disabled={!id}
          onClick={() => {
            if (id) window.open(`/api/vouchers/${id}/pdf`, "_blank");
          }}
        >
          <Printer className="h-4 w-4" />
          Print / PDF
        </Button>
        {canEdit && (
          <Button onClick={() => void persist()} disabled={!balanced || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    </div>
  );
}

export function todayInput() {
  return toDateInputValue(new Date());
}
