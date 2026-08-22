import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/rbac";
import { AccountsManager } from "@/components/accounts/accounts-manager";

export default async function AccountsPage() {
  const user = await requireUser();
  const accounts = await prisma.account.findMany({
    where: { isActive: true },
    orderBy: { code: "asc" },
  });
  return (
    <AccountsManager
      accounts={accounts}
      canManage={can(user.role, "account:manage")}
    />
  );
}
