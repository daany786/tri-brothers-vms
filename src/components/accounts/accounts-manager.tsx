"use client";

import { FormEvent, useState } from "react";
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
  canManage,
}: {
  accounts: Account[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setPending(true);
    const res = await fetch("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: fd.get("name"),
        code: fd.get("code") || undefined,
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Chart of accounts</h1>
        <p className="text-sm text-muted-foreground">
          New names typed on a voucher are saved automatically. You can also add them here.
        </p>
      </div>
      {canManage && (
        <form onSubmit={onSubmit} className="grid gap-2 rounded-xl border bg-card p-4 md:grid-cols-6">
          <Input name="code" placeholder="Code" />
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
      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Flags</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-mono text-xs">{a.code}</TableCell>
                <TableCell className="font-medium">{a.name}</TableCell>
                <TableCell>{a.type}</TableCell>
                <TableCell className="space-x-1">
                  {a.isCash && <Badge variant="secondary">Cash</Badge>}
                  {a.isBank && <Badge variant="info">Bank</Badge>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
