"use client";

import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { FormEvent } from "react";
import { Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function AppHeader({
  userName,
  role,
}: {
  userName: string;
  role: string;
}) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = new FormData(e.currentTarget).get("q");
    router.push(`/vouchers?q=${encodeURIComponent(String(q ?? ""))}`);
  }

  return (
    <header className="flex h-14 items-center gap-3 border-b bg-background px-4">
      <form onSubmit={onSearch} className="relative max-w-xl flex-1">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="global-search"
          name="q"
          placeholder="Search journal no, narration, account, amount…"
          className="pl-9"
        />
      </form>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        aria-label="Toggle theme"
      >
        <Sun className="h-4 w-4 dark:hidden" />
        <Moon className="hidden h-4 w-4 dark:block" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="gap-2">
            <span className="hidden sm:inline">{userName}</span>
            <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase">
              {role}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => router.push("/settings")}>
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
