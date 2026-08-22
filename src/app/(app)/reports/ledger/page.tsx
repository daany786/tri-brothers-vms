import { requirePermission } from "@/lib/session";
import { prisma } from "@/lib/db";
import { ledgerReport } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { formatMoney, formatNumber } from "@/lib/utils";
import { startOfMonth } from "date-fns";

export default async function LedgerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const accounts = await prisma.account.findMany({ orderBy: { name: "asc" } });
  const accountId =
    typeof sp.accountId === "string" ? sp.accountId : accounts[0]?.id;
  const from =
    typeof sp.from === "string"
      ? new Date(sp.from)
      : startOfMonth(new Date());
  const to = typeof sp.to === "string" ? new Date(sp.to) : new Date();
  const settings = await getSettings();
  const data = accountId
    ? await ledgerReport({ accountId, from, to })
    : null;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Ledger / account statement</h1>
      <form className="flex flex-wrap gap-2">
        <select
          name="accountId"
          defaultValue={accountId}
          className="h-9 rounded-md border px-3 text-sm"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code} · {a.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          name="from"
          defaultValue={from.toISOString().slice(0, 10)}
          className="h-9 rounded-md border px-3 text-sm"
        />
        <input
          type="date"
          name="to"
          defaultValue={to.toISOString().slice(0, 10)}
          className="h-9 rounded-md border px-3 text-sm"
        />
        <button className="h-9 rounded-md bg-primary px-3 text-sm text-primary-foreground">
          Run
        </button>
      </form>
      {data && (
        <>
          <p className="text-sm text-muted-foreground">
            Opening balance {formatMoney(data.openingBalance, settings.currency)} ·
            Closing {formatMoney(data.closingBalance, settings.currency)}
          </p>
          <table className="w-full rounded-xl border text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Journal</th>
                <th className="px-3 py-2 text-left">Narration</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
                <th className="px-3 py-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, i) => (
                <tr key={i} className="border-t">
                  <td className="px-3 py-2">{row.date.toISOString().slice(0, 10)}</td>
                  <td className="px-3 py-2">{row.journalNumber}</td>
                  <td className="px-3 py-2">{row.narration}</td>
                  <td className="px-3 py-2 text-right">
                    {row.debit ? formatNumber(row.debit) : ""}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {row.credit ? formatNumber(row.credit) : ""}
                  </td>
                  <td className="px-3 py-2 text-right">{formatNumber(row.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
