"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  FileText,
  LayoutDashboard,
  Plus,
  Settings,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/vouchers", label: "Vouchers", icon: FileText },
  { href: "/vouchers/new", label: "New Voucher", icon: Plus },
  { href: "/accounts", label: "Accounts", icon: Wallet },
  { href: "/reports", label: "Reports", icon: BookOpen },
  { href: "/activity", label: "Activity", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppSidebar({ role }: { role?: string }) {
  const pathname = usePathname();

  return (
    <aside className="hidden w-60 shrink-0 border-r bg-sidebar md:flex md:flex-col">
      <div className="flex h-14 items-center gap-2 border-b px-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
          VMS
        </div>
        <div>
          <p className="text-sm font-semibold leading-none">Voucher Manager</p>
          <p className="text-[11px] text-muted-foreground">Digital journals</p>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 p-3">
        {NAV.filter((item) => item.href !== "/settings" || role === "ADMIN").map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : item.href === "/vouchers"
                ? pathname === "/vouchers"
                : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                active && "bg-accent text-accent-foreground",
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <p className="px-4 pb-4 text-[11px] text-muted-foreground">
        Ctrl+N new · Ctrl+S save · Ctrl+F search
      </p>
    </aside>
  );
}
