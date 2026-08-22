"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type AccountOption = { id: string; name: string; code: string };

export function AccountCombobox({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (name: string, accountId?: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [options, setOptions] = useState<AccountOption[]>([]);
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(async () => {
      const res = await fetch(
        `/api/accounts?q=${encodeURIComponent(query)}`,
        { signal: controller.signal },
      );
      if (!res.ok) return;
      const data = (await res.json()) as AccountOption[];
      setOptions(data);
    }, 120);
    return () => {
      controller.abort();
      clearTimeout(t);
    };
  }, [query]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const exact = options.some(
    (o) => o.name.toLowerCase() === query.trim().toLowerCase(),
  );
  const canCreate = query.trim().length > 1 && !exact;

  function pick(name: string, id?: string) {
    onChange(name, id);
    setQuery(name);
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative">
      <Input
        value={query}
        disabled={disabled}
        placeholder="Type account…"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          onChange(e.target.value);
          setOpen(true);
          setHighlight(0);
        }}
        onKeyDown={(e) => {
          const extra = canCreate ? 1 : 0;
          const total = options.length + extra;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(total - 1, h + 1));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(0, h - 1));
          }
          if (e.key === "Enter" && open && total > 0) {
            e.preventDefault();
            if (highlight < options.length) {
              const opt = options[highlight];
              pick(opt.name, opt.id);
            } else {
              pick(query.trim());
            }
          }
          if (e.key === "Escape") setOpen(false);
        }}
      />
      {open && (options.length > 0 || canCreate) && (
        <ul className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover py-1 text-sm shadow-lg">
          {options.map((opt, i) => (
            <li
              key={opt.id}
              className={cn(
                "cursor-pointer px-3 py-1.5 hover:bg-accent",
                i === highlight && "bg-accent",
              )}
              onMouseDown={() => pick(opt.name, opt.id)}
            >
              <span className="font-medium">{opt.name}</span>
              <span className="ml-2 text-xs text-muted-foreground">{opt.code}</span>
            </li>
          ))}
          {canCreate && (
            <li
              className={cn(
                "cursor-pointer px-3 py-1.5 text-primary hover:bg-accent",
                highlight === options.length && "bg-accent",
              )}
              onMouseDown={() => pick(query.trim())}
            >
              Create “{query.trim()}”
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
