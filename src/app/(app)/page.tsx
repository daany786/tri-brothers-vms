import Link from "next/link";
import { requireUser } from "@/lib/session";
import { getDashboardData } from "@/lib/dashboard";
import { getSettings } from "@/lib/settings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";
import { formatMoney } from "@/lib/utils";
import { ACTIVITY_LABEL } from "@/lib/activity-labels";

export default async function DashboardPage() {
  await requireUser();
  const [data, settings] = await Promise.all([
    getDashboardData(),
    getSettings(),
  ]);

  const stats = [
    { label: "Today's vouchers", value: String(data.todaysVouchers) },
    { label: "Ready for QuickBooks", value: String(data.awaitingExport) },
    {
      label: "Today's debit",
      value: formatMoney(data.todayDebit, settings.currency),
    },
    {
      label: "Today's credit",
      value: formatMoney(data.todayCredit, settings.currency),
    },
    {
      label: "Month expenses",
      value: formatMoney(data.totalExpenses, settings.currency),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Office snapshot of digital journal vouchers
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {stat.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Latest vouchers</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.latest.map((v) => {
              const total = v.entries.reduce((s, e) => s + Number(e.debit), 0);
              return (
                <Link
                  key={v.id}
                  href={`/vouchers/${v.id}`}
                  className="flex items-center justify-between rounded-md px-2 py-2 hover:bg-muted"
                >
                  <div>
                    <p className="font-medium">{v.journalNumber}</p>
                    <p className="text-xs text-muted-foreground">
                      {v.preparedBy.name} · {v.narration.slice(0, 60)}
                    </p>
                  </div>
                  <div className="text-right">
                    <StatusBadge status={v.status} />
                    <p className="mt-1 text-xs">
                      {formatMoney(total, settings.currency)}
                    </p>
                  </div>
                </Link>
              );
            })}
            {data.latest.length === 0 && (
              <p className="text-sm text-muted-foreground">No vouchers yet.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentActivity.map((log) => (
              <div key={log.id} className="text-sm">
                <p className="font-medium">
                  {ACTIVITY_LABEL[log.action] ?? log.action}
                </p>
                <p className="text-xs text-muted-foreground">
                  {log.user?.name ?? "System"}
                  {log.voucher ? ` · ${log.voucher.journalNumber}` : ""} ·{" "}
                  {log.createdAt.toLocaleString()}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
