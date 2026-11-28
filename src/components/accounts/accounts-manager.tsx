"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

type Account = {
  id: string;
  code: string;
  name: string;
  type: string;
  isCash: boolean;
  isBank: boolean;
};

export function AccountsManager({
  accounts,
  nextSerial,
  canManage,
}: {
  accounts: Account[];
  nextSerial: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [edit, setEdit] = useState({
    code: "",
    name: "",
    type: "EXPENSE",
    isCash: false,
    isBank: false,
  });

  const ids = useMemo(
    () => accounts.filter((a) => selected[a.id]).map((a) => a.id),
    [accounts, selected],
  );
  const allChecked = accounts.length > 0 && accounts.every((a) => selected[a.id]);

  function toggleAll(checked: boolean) {
    const next: Record<string, boolean> = {};
    if (checked) {
      for (const account of accounts) next[account.id] = true;
    }
    setSelected(next);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setPending(true);
    const res = await fetch("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: fd.get("name"),
        type: fd.get("type"),
        isCash: fd.get("isCash") === "on",
        isBank: fd.get("isBank") === "on",
      }),
    });
    setPending(false);
    if (!res.ok) {
      const data = await res.json();
      toast.error(data.error ? JSON.stringify(data.error) : "Could not create account");
      return;
    }
    toast.success("Account saved");
    (e.target as HTMLFormElement).reset();
    router.refresh();
  }

  function startEdit(account: Account) {
    setEditingId(account.id);
    setEdit({
      code: account.code,
      name: account.name,
      type: account.type,
      isCash: account.isCash,
      isBank: account.isBank,
    });
  }

  async function saveEdit() {
    if (!editingId) return;
    setBusy(editingId);
    try {
      const res = await fetch(`/api/accounts/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(edit),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Update failed");
      toast.success("Account updated");
      setEditingId(null);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Update failed");
    } finally {
      setBusy(null);
    }
  }

  async function deleteIds(accountIds: string[], label?: string) {
    if (!accountIds.length) {
      toast.error("Select at least one account.");
      return;
    }
    const confirmLabel = label
      ? `Delete account "${label}"?`
      : `Delete ${accountIds.length} account(s)?`;
    if (!confirm(confirmLabel)) return;
    setBusy(accountIds.length === 1 ? accountIds[0] : "delete");
    try {
      const res = await fetch("/api/accounts/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: accountIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Delete failed");
      const hidden = Number(data.deactivated ?? 0);
      const removed = Number(data.deleted ?? 0);
      if (hidden && removed) {
        toast.success(`${removed} deleted, ${hidden} hidden because they are used on vouchers`);
      } else if (hidden) {
        toast.success(
          hidden === 1
            ? "Account is used on vouchers, so it was hidden instead of removed"
            : `${hidden} account(s) are used on vouchers, so they were hidden`,
        );
      } else {
        toast.success(removed === 1 ? "Account deleted" : `${removed} accounts deleted`);
      }
      setSelected({});
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Chart of accounts</h1>
        <p className="text-sm text-muted-foreground">
          New names typed on a voucher are saved automatically. Serial numbers are assigned in order.
          Next serial: <span className="font-mono">{nextSerial}</span>
        </p>
      </div>
      {canManage && (
        <form onSubmit={onSubmit} className="grid gap-2 rounded-xl border bg-card p-4 md:grid-cols-5">
          <Input name="name" placeholder="Account name" required className="md:col-span-2" />
          <NativeSelect name="type" defaultValue="EXPENSE">
            <option value="ASSET">Asset</option>
            <option value="LIABILITY">Liability</option>
            <option value="EQUITY">Equity</option>
            <option value="INCOME">Income</option>
            <option value="EXPENSE">Expense</option>
          </NativeSelect>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isCash" /> Cash
          </label>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isBank" /> Bank
            </label>
            <Button disabled={pending}>Add</Button>
          </div>
        </form>
      )}
      {canManage && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
          <p className="mr-2 text-sm text-muted-foreground">{ids.length} selected</p>
          <Button
            size="sm"
            variant="destructive"
            disabled={!ids.length || busy !== null}
            onClick={() => void deleteIds(ids)}
          >
            {busy === "delete" ? "Deleting…" : "Delete selected"}
          </Button>
        </div>
      )}
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {canManage && (
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={(e) => toggleAll(e.target.checked)}
                    aria-label="Select all accounts"
                  />
                </TableHead>
              )}
              <TableHead>Serial</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Flags</TableHead>
              {canManage && <TableHead className="w-40" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((a) => (
              <TableRow key={a.id}>
                {canManage && (
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={Boolean(selected[a.id])}
                      onChange={(e) =>
                        setSelected((prev) => ({
                          ...prev,
                          [a.id]: e.target.checked,
                        }))
                      }
                      aria-label={`Select ${a.name}`}
                    />
                  </TableCell>
                )}
                <TableCell className="font-mono text-xs">
                  {editingId === a.id ? (
                    <Input
                      value={edit.code}
                      onChange={(e) => setEdit((p) => ({ ...p, code: e.target.value }))}
                    />
                  ) : (
                    a.code
                  )}
                </TableCell>
                <TableCell className="font-medium">
                  {editingId === a.id ? (
                    <Input
                      value={edit.name}
                      onChange={(e) => setEdit((p) => ({ ...p, name: e.target.value }))}
                    />
                  ) : (
                    a.name
                  )}
                </TableCell>
                <TableCell>
                  {editingId === a.id ? (
                    <NativeSelect
                      value={edit.type}
                      onChange={(e) => setEdit((p) => ({ ...p, type: e.target.value }))}
                    >
                      <option value="ASSET">Asset</option>
                      <option value="LIABILITY">Liability</option>
                      <option value="EQUITY">Equity</option>
                      <option value="INCOME">Income</option>
                      <option value="EXPENSE">Expense</option>
                    </NativeSelect>
                  ) : (
                    a.type
                  )}
                </TableCell>
                <TableCell className="space-x-1">
                  {editingId === a.id ? (
                    <span className="flex gap-3 text-sm">
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={edit.isCash}
                          onChange={(e) => setEdit((p) => ({ ...p, isCash: e.target.checked }))}
                        />
                        Cash
                      </label>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={edit.isBank}
                          onChange={(e) => setEdit((p) => ({ ...p, isBank: e.target.checked }))}
                        />
                        Bank
                      </label>
                    </span>
                  ) : (
                    <>
                      {a.isCash && <Badge variant="secondary">Cash</Badge>}
                      {a.isBank && <Badge variant="info">Bank</Badge>}
                    </>
                  )}
                </TableCell>
                {canManage && (
                  <TableCell>
                    {editingId === a.id ? (
                      <div className="flex gap-1">
                        <Button size="sm" disabled={busy !== null} onClick={() => void saveEdit()}>
                          {busy === a.id ? "Saving…" : "Save"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => startEdit(a)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => void deleteIds([a.id], a.name)}
                        >
                          {busy === a.id ? "Deleting…" : "Delete"}
                        </Button>
                      </div>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
