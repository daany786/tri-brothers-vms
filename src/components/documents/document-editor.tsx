"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Plus, Printer, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { roundMoney, toNumber } from "@/lib/utils";
import { DOCUMENT_TYPE_LABEL, documentAmountLabel, documentPartyLabel } from "@/lib/document-labels";
import { pdfFileName, savePdfWithFolderMemory } from "@/components/vouchers/save-pdf";
import type { IssuedDocType, Role } from "@prisma/client";
import { can } from "@/lib/rbac";

type Line = {
  key: string;
  description: string;
  quantity: string;
  rate: string;
  amount: string;
};

type Props = {
  mode: "create" | "edit";
  documentId?: string;
  number: string;
  currency: string;
  role: Role;
  initial: {
    type: IssuedDocType;
    date: string;
    partyName: string;
    partyAddress: string;
    partyPhone: string;
    reference: string;
    narration: string;
    amount: string;
    paymentMethod: string;
    preparedBy: string;
    lines: Line[];
  };
};

function emptyLine(): Line {
  return {
    key: crypto.randomUUID(),
    description: "",
    quantity: "1",
    rate: "",
    amount: "",
  };
}

export function DocumentEditor({
  documentId,
  number: initialNumber,
  currency,
  role,
  initial,
}: Props) {
  const router = useRouter();
  const [id, setId] = useState(documentId);
  const [type, setType] = useState<IssuedDocType>(initial.type);
  const [number, setNumber] = useState(initialNumber);
  const [date, setDate] = useState(initial.date);
  const [partyName, setPartyName] = useState(initial.partyName);
  const [partyAddress, setPartyAddress] = useState(initial.partyAddress);
  const [partyPhone, setPartyPhone] = useState(initial.partyPhone);
  const [reference, setReference] = useState(initial.reference);
  const [narration, setNarration] = useState(initial.narration);
  const [amount, setAmount] = useState(initial.amount);
  const [paymentMethod, setPaymentMethod] = useState(initial.paymentMethod);
  const [lines, setLines] = useState<Line[]>(
    initial.lines.length ? initial.lines : [emptyLine(), emptyLine()],
  );
  const [saving, setSaving] = useState(false);

  const lineTotal = useMemo(
    () => roundMoney(lines.reduce((sum, line) => sum + toNumber(line.amount), 0)),
    [lines],
  );
  const canEdit = can(role, "voucher:create") || can(role, "voucher:edit");

  const payload = useCallback(
    () => ({
      id,
      type,
      number,
      date,
      partyName,
      partyAddress,
      partyPhone,
      reference,
      narration,
      amount: type === "INVOICE" ? lineTotal : toNumber(amount),
      paymentMethod,
      lines: lines.map((line) => ({
        description: line.description,
        quantity: toNumber(line.quantity),
        rate: toNumber(line.rate),
        amount: toNumber(line.amount),
      })),
    }),
    [
      id,
      type,
      number,
      date,
      partyName,
      partyAddress,
      partyPhone,
      reference,
      narration,
      amount,
      paymentMethod,
      lines,
      lineTotal,
    ],
  );

  async function savePdf(docId: string, docNumber: string, download = true) {
    const res = await fetch(
      `/api/documents/${docId}/pdf${download ? "?download=1" : ""}`,
    );
    if (!res.ok) throw new Error("PDF failed");
    const blob = await res.blob();
    const fileName = pdfFileName(docNumber);
    const mode = await savePdfWithFolderMemory(blob, fileName);
    if (mode === "folder") toast.success(`PDF saved as ${fileName}`);
    else if (mode === "blocked") {
      toast.error(
        "That folder cannot be used (it has system files). The PDF was downloaded instead — next time pick Desktop, Documents, or Downloads.",
      );
    } else toast.success(`PDF downloaded as ${fileName}`);
  }

  async function persist(alsoSavePdf = true) {
    if (!canEdit) return;
    setSaving(true);
    try {
      const wasNew = !id;
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setId(data.document.id);
      setNumber(data.document.number);
      toast.success(`${DOCUMENT_TYPE_LABEL[type]} saved`);
      if (alsoSavePdf) {
        await savePdf(data.document.id, data.document.number);
      }
      if (wasNew) router.replace(`/documents/${data.document.id}/edit`);
      else router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function onSave() {
      void persist();
    }
    function onPrint() {
      if (id) window.open(`/api/documents/${id}/pdf`, "_blank");
    }
    document.addEventListener("vms:save", onSave);
    document.addEventListener("vms:print", onPrint);
    return () => {
      document.removeEventListener("vms:save", onSave);
      document.removeEventListener("vms:print", onPrint);
    };
  });

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const next = { ...line, ...patch };
        const qty = toNumber(next.quantity);
        const rate = toNumber(next.rate);
        if ("quantity" in patch || "rate" in patch) {
          next.amount = qty || rate ? String(roundMoney(qty * rate)) : next.amount;
        }
        return next;
      }),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {DOCUMENT_TYPE_LABEL[type]}
          </h1>
          <p className="text-sm text-muted-foreground">
            {number} · Prepared by {initial.preparedBy}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!id}
            onClick={() => id && window.open(`/api/documents/${id}/pdf`, "_blank")}
          >
            <Printer className="h-4 w-4" />
            Print
          </Button>
          <Button
            variant="outline"
            disabled={!id}
            onClick={() => id && void savePdf(id, number)}
          >
            <Download className="h-4 w-4" />
            Download / Save PDF
          </Button>
          {canEdit && (
            <Button onClick={() => void persist()} disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <Label>Type</Label>
          <NativeSelect
            className="mt-1"
            value={type}
            disabled={!canEdit}
            onChange={(e) => {
              const next = e.target.value as IssuedDocType;
              setType(next);
              if (!id) {
                void fetch(`/api/documents?next=${next}`)
                  .then((res) => res.json())
                  .then((data) => {
                    if (data.number) setNumber(data.number);
                  });
              }
            }}
          >
            <option value="INVOICE">Invoice</option>
            <option value="RECEIPT">Receiving document</option>
            <option value="PAYMENT">Payment document</option>
          </NativeSelect>
        </div>
        <div>
          <Label htmlFor="doc-number">Number</Label>
          <Input
            id="doc-number"
            className="mt-1"
            value={number}
            disabled={!canEdit}
            onChange={(e) => setNumber(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="doc-date">Date</Label>
          <Input
            id="doc-date"
            type="date"
            className="mt-1"
            value={date}
            disabled={!canEdit}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <Label htmlFor="party">{documentPartyLabel(type)}</Label>
          <Input
            id="party"
            className="mt-1"
            value={partyName}
            disabled={!canEdit}
            placeholder="Person or company name"
            onChange={(e) => setPartyName(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="reference">Reference</Label>
          <Input
            id="reference"
            className="mt-1"
            value={reference}
            disabled={!canEdit}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
        {type === "INVOICE" && (
          <>
            <div>
              <Label htmlFor="address">Address</Label>
              <Input
                id="address"
                className="mt-1"
                value={partyAddress}
                disabled={!canEdit}
                onChange={(e) => setPartyAddress(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="phone">Phone</Label>
              <Input
                id="phone"
                className="mt-1"
                value={partyPhone}
                disabled={!canEdit}
                onChange={(e) => setPartyPhone(e.target.value)}
              />
            </div>
          </>
        )}
        {(type === "RECEIPT" || type === "PAYMENT") && (
          <>
            <div>
              <Label htmlFor="amount">
                {documentAmountLabel(type)} ({currency})
              </Label>
              <Input
                id="amount"
                className="mt-1"
                inputMode="decimal"
                value={amount}
                disabled={!canEdit}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="method">Payment method</Label>
              <NativeSelect
                id="method"
                className="mt-1"
                value={paymentMethod}
                disabled={!canEdit}
                onChange={(e) => setPaymentMethod(e.target.value)}
              >
                <option value="">Select</option>
                <option value="Cash">Cash</option>
                <option value="Bank transfer">Bank transfer</option>
                <option value="Cheque">Cheque</option>
                <option value="Other">Other</option>
              </NativeSelect>
            </div>
          </>
        )}
      </div>

      {type === "INVOICE" && (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Description</th>
                <th className="w-24 px-3 py-2 text-right font-medium">Qty</th>
                <th className="w-32 px-3 py-2 text-right font-medium">Rate</th>
                <th className="w-32 px-3 py-2 text-right font-medium">Amount</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key} className="border-t">
                  <td className="p-2">
                    <Input
                      value={line.description}
                      disabled={!canEdit}
                      placeholder="Item or service"
                      onChange={(e) => updateLine(line.key, { description: e.target.value })}
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      className="text-right"
                      inputMode="decimal"
                      value={line.quantity}
                      disabled={!canEdit}
                      onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      className="text-right"
                      inputMode="decimal"
                      value={line.rate}
                      disabled={!canEdit}
                      onChange={(e) => updateLine(line.key, { rate: e.target.value })}
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      className="text-right"
                      inputMode="decimal"
                      value={line.amount}
                      disabled={!canEdit}
                      onChange={(e) => updateLine(line.key, { amount: e.target.value })}
                    />
                  </td>
                  <td className="p-2">
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={!canEdit || lines.length < 2}
                      onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t px-3 py-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!canEdit}
              onClick={() => setLines((prev) => [...prev, emptyLine()])}
            >
              <Plus className="h-4 w-4" />
              Add line
            </Button>
            <p className="text-sm font-semibold">
              Total {currency} {lineTotal.toFixed(2)}
            </p>
          </div>
        </div>
      )}

      <div>
        <Label htmlFor="notes">{type === "INVOICE" ? "Notes" : "Particulars"}</Label>
        <Textarea
          id="notes"
          className="mt-1"
          rows={3}
          value={narration}
          disabled={!canEdit}
          onChange={(e) => setNarration(e.target.value)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <Button
          variant="outline"
          disabled={!id}
          onClick={() => id && window.open(`/api/documents/${id}/pdf`, "_blank")}
        >
          <Printer className="h-4 w-4" />
          Print
        </Button>
        <Button
          variant="outline"
          disabled={!id}
          onClick={() => id && void savePdf(id, number)}
        >
          <Download className="h-4 w-4" />
          Download / Save
        </Button>
        {canEdit && (
          <Button onClick={() => void persist()} disabled={saving}>
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    </div>
  );
}
