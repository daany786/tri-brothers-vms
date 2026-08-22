import { requirePermission } from "@/lib/session";
import { expenseReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/utils";
import { startOfMonth, endOfMonth } from "date-fns";

export default async function ExpenseReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const month =
    typeof sp.month === "string"
      ? sp.month
      : new Date().toISOString().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = startOfMonth(new Date(y, m - 1, 1));
  const to = endOfMonth(from);
  const rows = await expenseReport(from, to);
  const settings = await getSettings();
  const total = rows.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Monthly expense report</h1>
      <form>
        <input
          type="month"
          name="month"
          defaultValue={month}
          className="h-9 rounded-md border px-3 text-sm"
        />
        <button className="ml-2 h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">
          Run
        </button>
      </form>
      <table className="w-full rounded-xl border text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left">Account</th>
            <th className="px-3 py-2 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.account.id} className="border-t">
              <td className="px-3 py-2">{r.account.name}</td>
              <td className="px-3 py-2 text-right">
                {formatMoney(r.amount, settings.currency)}
              </td>
            </tr>
          ))}
          <tr className="border-t font-semibold">
            <td className="px-3 py-2">Total</td>
            <td className="px-3 py-2 text-right">
              {formatMoney(total, settings.currency)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
