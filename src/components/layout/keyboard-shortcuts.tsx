"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export function KeyboardShortcuts() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const meta = e.ctrlKey || e.metaKey;
      if (!meta) return;
      const key = e.key.toLowerCase();
      if (key === "s") {
        e.preventDefault();
        document.dispatchEvent(new Event("vms:save"));
      }
      if (key === "n") {
        e.preventDefault();
        router.push("/vouchers/new");
      }
      if (key === "f") {
        e.preventDefault();
        document.getElementById("global-search")?.focus();
      }
      if (key === "p" && (pathname.includes("/vouchers/") || pathname.includes("/documents/"))) {
        e.preventDefault();
        document.dispatchEvent(new Event("vms:print"));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, pathname]);

  return null;
}
