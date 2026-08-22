import { requirePermission } from "@/lib/session";
import { prisma } from "@/lib/db";
import { getCompany, getSettings } from "@/lib/settings";
import { can } from "@/lib/rbac";
import { SettingsForms } from "@/components/settings/settings-forms";

export default async function SettingsPage() {
  const user = await requirePermission("settings:manage");
  const [company, settings, users] = await Promise.all([
    getCompany(),
    getSettings(),
    prisma.user.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Company identity, voucher numbering, and user roles
        </p>
      </div>
      <SettingsForms
        company={company}
        settings={{
          ...settings,
          largeAmountThreshold: String(settings.largeAmountThreshold),
        }}
        users={users}
        canUsers={can(user.role, "users:manage")}
      />
    </div>
  );
}
