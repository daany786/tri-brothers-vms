import { requireUser } from "@/lib/session";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import { KeyboardShortcuts } from "@/components/layout/keyboard-shortcuts";
import { ensureSqliteSchema } from "@/lib/sqlite-migrate";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await ensureSqliteSchema();
  const user = await requireUser();
  return (
    <div className="flex min-h-screen">
      <KeyboardShortcuts />
      <AppSidebar role={user.role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader userName={user.name} role={user.role} />
        <main className="flex-1 overflow-auto p-6">{children}</main>
      </div>
    </div>
  );
}
