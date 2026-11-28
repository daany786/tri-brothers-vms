"use client";

import { FormEvent, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { toast } from "sonner";
import { localToday } from "@/lib/utils";

export function VoucherFilters({
  q,
  status,
  type,
  from,
  to,
  nl,
}: {
  q?: string;
  status?: string;
  type?: string;
  from?: string;
  to?: string;
  nl?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const params = new URLSearchParams();
    for (const key of ["q", "status", "type", "from", "to"]) {
      const value = String(fd.get(key) ?? "");
      if (value && value !== "ALL") params.set(key, value);
    }
    router.push(`/vouchers?${params.toString()}`);
  }

  function preset(which: string) {
    const today = new Date();
    const iso = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };
    const params = new URLSearchParams(window.location.search);
    if (which === "today") {
      params.set("from", localToday());
      params.set("to", localToday());
    }
    if (which === "yesterday") {
      const y = new Date(today);
      y.setDate(today.getDate() - 1);
      params.set("from", iso(y));
      params.set("to", iso(y));
    }
    if (which === "week") {
      const start = new Date(today);
      start.setDate(today.getDate() - today.getDay() + 1);
      params.set("from", iso(start));
      params.set("to", iso(today));
    }
    if (which === "month") {
      params.set("from", `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`);
      params.set("to", iso(today));
    }
    router.push(`/vouchers?${params.toString()}`);
  }

  async function nlSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const query = String(new FormData(e.currentTarget).get("nlq") ?? "");
    start(async () => {
      const res = await fetch(`/api/ai/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      toast.success(data.interpreted);
      router.push(data.href);
    });
  }

  return (
    <div className="space-y-3">
      <form onSubmit={nlSearch} className="flex gap-2">
        <Input
          name="nlq"
          placeholder='Natural language: “Show petrol expenses from July”'
          defaultValue={nl}
        />
        <Button type="submit" variant="outline" disabled={pending}>
          Ask
        </Button>
      </form>
      <form onSubmit={apply} className="grid gap-2 md:grid-cols-6">
        <Input name="q" placeholder="Search…" defaultValue={q} />
        <NativeSelect name="status" defaultValue={status ?? "ALL"}>
          <option value="ALL">All statuses</option>
          <option value="APPROVED">Approved</option>
          <option value="POSTED">Posted</option>
        </NativeSelect>
        <NativeSelect name="type" defaultValue={type ?? "ALL"}>
          <option value="ALL">All types</option>
          <option value="JOURNAL">Journal</option>
          <option value="PAYMENT">Payment</option>
          <option value="RECEIPT">Receipt</option>
          <option value="CONTRA">Contra</option>
        </NativeSelect>
        <Input type="date" name="from" defaultValue={from} />
        <Input type="date" name="to" defaultValue={to} />
        <Button type="submit">Filter</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {["today", "yesterday", "week", "month"].map((p) => (
          <Button key={p} variant="secondary" size="sm" onClick={() => preset(p)}>
            {p === "week" ? "This week" : p === "month" ? "This month" : p[0]!.toUpperCase() + p.slice(1)}
          </Button>
        ))}
        <ExportButtons />
      </div>
    </div>
  );
}

function ExportButtons() {
  function href(format: string) {
    const qs =
      typeof window === "undefined" ? "" : window.location.search.replace(/^\?/, "");
    return `/api/export?format=${format}${qs ? `&${qs}` : ""}`;
  }
  return (
    <>
      <Button variant="outline" size="sm" asChild>
        <a href={href("csv")}>CSV</a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href={href("xlsx")}>Excel</a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href={href("iif")}>QuickBooks Desktop</a>
      </Button>
      <Button variant="outline" size="sm" asChild>
        <a href={href("qbo")}>QuickBooks Online</a>
      </Button>
    </>
  );
}
