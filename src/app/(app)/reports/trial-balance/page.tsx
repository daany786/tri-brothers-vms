import { requirePermission } from "@/lib/session";
import { trialBalance } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { formatNumber } from "@/lib/utils";

export default async function TrialBalancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const asOf =
    typeof sp.asOf === "string" ? new Date(sp.asOf) : new Date();
  const rows = await trialBalance(asOf);
  const settings = await getSettings();
  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Trial balance</h1>
      <form>
        <input
          type="date"
          name="asOf"
          defaultValue={asOf.toISOString().slice(0, 10)}
          className="h-9 rounded-md border px-3 text-sm"
        />
        <button className="ml-2 h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">
          Run
        </button>
      </form>
      <table className="w-full rounded-xl border text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left">Code</th>
            <th className="px-3 py-2 text-left">Account</th>
            <th className="px-3 py-2 text-left">Type</th>
            <th className="px-3 py-2 text-right">Debit</th>
            <th className="px-3 py-2 text-right">Credit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.account.id} className="border-t">
              <td className="px-3 py-2 font-mono text-xs">{r.account.code}</td>
              <td className="px-3 py-2">{r.account.name}</td>
              <td className="px-3 py-2">{r.account.type}</td>
              <td className="px-3 py-2 text-right">
                {r.debit ? formatNumber(r.debit) : ""}
              </td>
              <td className="px-3 py-2 text-right">
                {r.credit ? formatNumber(r.credit) : ""}
              </td>
            </tr>
          ))}
          <tr className="border-t font-semibold">
            <td className="px-3 py-2" colSpan={3}>
              Total ({settings.currency})
            </td>
            <td className="px-3 py-2 text-right">{formatNumber(debit)}</td>
            <td className="px-3 py-2 text-right">{formatNumber(credit)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
