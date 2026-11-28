import { requirePermission } from "@/lib/session";
import { trialBalance } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { formatDate, formatNumber, fromDateInputValue, localToday } from "@/lib/utils";
import { Button } from "@/components/ui/button";

function monthStartToday() {
  const today = localToday();
  return `${today.slice(0, 8)}01`;
}

export default async function TrialBalancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const fromValue = typeof sp.from === "string" && sp.from ? sp.from : monthStartToday();
  const toValue = typeof sp.to === "string" && sp.to ? sp.to : localToday();
  const from = fromDateInputValue(fromValue);
  const to = fromDateInputValue(toValue);
  const rows = await trialBalance(from, to);
  const settings = await getSettings();
  const debit = rows.reduce((s, r) => s + r.debit, 0);
  const credit = rows.reduce((s, r) => s + r.credit, 0);
  const downloadQuery = new URLSearchParams({ from: fromValue, to: toValue }).toString();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Trial balance</h1>
          <p className="text-sm text-muted-foreground">
            From {formatDate(from)} to {formatDate(to)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <a href={`/api/reports/trial-balance?${downloadQuery}&format=xlsx`}>
              Download Excel
            </a>
          </Button>
          <Button asChild>
            <a href={`/api/reports/trial-balance?${downloadQuery}&format=pdf`}>
              Download PDF
            </a>
          </Button>
        </div>
      </div>
      <form className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block text-muted-foreground">From</span>
          <input
            type="date"
            name="from"
            defaultValue={fromValue}
            className="h-9 rounded-md border px-3 text-sm"
          />
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-muted-foreground">To</span>
          <input
            type="date"
            name="to"
            defaultValue={toValue}
            className="h-9 rounded-md border px-3 text-sm"
          />
        </label>
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">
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
