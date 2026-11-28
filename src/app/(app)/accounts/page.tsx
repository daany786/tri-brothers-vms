import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/rbac";
import { AccountsManager } from "@/components/accounts/accounts-manager";
import { nextAccountCode, parseAccountSerial } from "@/lib/vouchers";

export default async function AccountsPage() {
  const user = await requireUser();
  const [raw, nextSerial] = await Promise.all([
    prisma.account.findMany({ where: { isActive: true } }),
    nextAccountCode(),
  ]);
  const accounts = [...raw].sort((a, b) => {
    const as = parseAccountSerial(a.code) ?? Number.MAX_SAFE_INTEGER;
    const bs = parseAccountSerial(b.code) ?? Number.MAX_SAFE_INTEGER;
    if (as !== bs) return as - bs;
    return a.code.localeCompare(b.code);
  });
  return (
    <AccountsManager
      accounts={accounts}
      nextSerial={nextSerial}
      canManage={can(user.role, "account:manage")}
    />
  );
}
