import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const REPORTS = [
  { href: "/reports/daily", title: "Daily voucher report", desc: "All vouchers for a chosen day" },
  { href: "/reports/expenses", title: "Monthly expense report", desc: "Expenses grouped by account" },
  { href: "/reports/ledger", title: "Ledger / account statement", desc: "Running balance for one account" },
  { href: "/reports/cash-book", title: "Cash book", desc: "Cash account movements" },
  { href: "/reports/bank-book", title: "Bank book", desc: "Bank account movements" },
  { href: "/reports/trial-balance", title: "Trial balance", desc: "Debit and credit totals by account for a date range" },
];

export default async function ReportsPage() {
  await requirePermission("reports:read");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="text-sm text-muted-foreground">
          Built from approved and posted journals. Trial balance is included as a working report.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {REPORTS.map((r) => (
          <Link key={r.href} href={r.href}>
            <Card className="h-full hover:border-primary">
              <CardHeader>
                <CardTitle>{r.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">{r.desc}</CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
