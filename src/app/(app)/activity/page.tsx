import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/db";
import { ACTIVITY_LABEL } from "@/lib/activity-labels";

export default async function ActivityPage() {
  await requireUser();
  const logs = await prisma.activityLog.findMany({
    include: {
      user: { select: { name: true } },
      voucher: { select: { journalNumber: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Activity log</h1>
        <p className="text-sm text-muted-foreground">
          History is append-only and is never deleted.
        </p>
      </div>
      <div className="rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left">When</th>
              <th className="px-3 py-2 text-left">Action</th>
              <th className="px-3 py-2 text-left">User</th>
              <th className="px-3 py-2 text-left">Voucher</th>
              <th className="px-3 py-2 text-left">IP</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-t">
                <td className="px-3 py-2 whitespace-nowrap">
                  {log.createdAt.toLocaleString()}
                </td>
                <td className="px-3 py-2">
                  {ACTIVITY_LABEL[log.action] ?? log.action}
                </td>
                <td className="px-3 py-2">{log.user?.name ?? "System"}</td>
                <td className="px-3 py-2">{log.voucher?.journalNumber ?? "—"}</td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {log.ipAddress ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
