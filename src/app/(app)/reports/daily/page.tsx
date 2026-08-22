import { requirePermission } from "@/lib/session";
import { dailyVoucherReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/utils";
import { StatusBadge } from "@/components/status-badge";

export default async function DailyReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const day =
    typeof sp.date === "string" ? sp.date : new Date().toISOString().slice(0, 10);
  const rows = await dailyVoucherReport(new Date(day));
  const settings = await getSettings();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Daily voucher report</h1>
      <form>
        <input
          type="date"
          name="date"
          defaultValue={day}
          className="h-9 rounded-md border px-3 text-sm"
        />
        <button className="ml-2 h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">
          Run
        </button>
      </form>
      <div className="rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">Journal</th>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">Narration</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2 text-left">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => {
              const amount = v.entries.reduce((s, e) => s + Number(e.debit), 0);
              return (
                <tr key={v.id} className="border-t">
                  <td className="px-3 py-2">{v.journalNumber}</td>
                  <td className="px-3 py-2">{v.type}</td>
                  <td className="px-3 py-2">{v.narration}</td>
                  <td className="px-3 py-2 text-right">
                    {formatMoney(amount, settings.currency)}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge status={v.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
