import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { exportVouchersCsv, exportVouchersExcel } from "@/lib/export";
import { can } from "@/lib/rbac";
import type { VoucherStatus, VoucherType } from "@prisma/client";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:export") && !can(session.user.role, "voucher:read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "csv";
  const filters = {
    q: url.searchParams.get("q") ?? undefined,
    status: (url.searchParams.get("status") as VoucherStatus | "ALL") ?? undefined,
    type: (url.searchParams.get("type") as VoucherType | "ALL") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  };

  if (format === "xlsx") {
    const buffer = await exportVouchersExcel(filters);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="vouchers.xlsx"',
      },
    });
  }

  const csv = await exportVouchersCsv(filters);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="vouchers.csv"',
    },
  });
}
