import { requirePermission } from "@/lib/session";
import { cashOrBankBook } from "@/lib/reports";
import { getSettings } from "@/lib/settings";
import { formatNumber } from "@/lib/utils";
import { startOfMonth } from "date-fns";

export default async function CashBankBookPage({
  kind,
  searchParams,
}: {
  kind: "cash" | "bank";
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const from =
    typeof sp.from === "string" ? new Date(sp.from) : startOfMonth(new Date());
  const to = typeof sp.to === "string" ? new Date(sp.to) : new Date();
  const { lines } = await cashOrBankBook(kind, from, to);
  const settings = await getSettings();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">
        {kind === "cash" ? "Cash book" : "Bank book"}
      </h1>
      <form className="flex gap-2">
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
      <table className="w-full rounded-xl border text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 text-left">Date</th>
            <th className="px-3 py-2 text-left">Journal</th>
            <th className="px-3 py-2 text-left">Account</th>
            <th className="px-3 py-2 text-left">Narration</th>
            <th className="px-3 py-2 text-right">Debit</th>
            <th className="px-3 py-2 text-right">Credit</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="border-t">
              <td className="px-3 py-2">
                {line.voucher.date.toISOString().slice(0, 10)}
              </td>
              <td className="px-3 py-2">{line.voucher.journalNumber}</td>
              <td className="px-3 py-2">{line.account.name}</td>
              <td className="px-3 py-2">{line.voucher.narration}</td>
              <td className="px-3 py-2 text-right">
                {Number(line.debit) ? formatNumber(Number(line.debit)) : ""}
              </td>
              <td className="px-3 py-2 text-right">
                {Number(line.credit) ? formatNumber(Number(line.credit)) : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">Currency {settings.currency}</p>
    </div>
  );
}
