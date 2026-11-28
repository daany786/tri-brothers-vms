import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { exportVouchersCsv, exportVouchersExcel } from "@/lib/export";
import {
  buildQuickBooksIif,
  buildQuickBooksOnlineCsv,
  loadVouchersForExport,
  markExported,
} from "@/lib/quickbooks";
import { can } from "@/lib/rbac";
import type { VoucherListFilters } from "@/lib/vouchers";
import type { VoucherStatus, VoucherType } from "@prisma/client";

function filtersFromSearch(url: URL): VoucherListFilters {
  const ids = url.searchParams.get("ids");
  return {
    q: url.searchParams.get("q") ?? undefined,
    status: (url.searchParams.get("status") as VoucherStatus | "ALL") ?? undefined,
    type: (url.searchParams.get("type") as VoucherType | "ALL") ?? undefined,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    ids: ids ? ids.split(",").filter(Boolean) : undefined,
  };
}

export async function GET(request: Request) {
  return handleExport(request, filtersFromSearch(new URL(request.url)));
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const filters: VoucherListFilters = {
    ...filtersFromSearch(new URL(request.url)),
    ids: Array.isArray(body.ids) ? body.ids : undefined,
  };
  return handleExport(request, filters, body.format);
}

async function handleExport(
  request: Request,
  filters: VoucherListFilters,
  formatOverride?: string,
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:export") && !can(session.user.role, "voucher:read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const format = formatOverride ?? url.searchParams.get("format") ?? "csv";

  if (format === "xlsx") {
    const buffer = await exportVouchersExcel(filters);
    return file(buffer, "vouchers.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  if (format === "iif" || format === "qbo") {
    const vouchers = await loadVouchersForExport(filters);
    if (!vouchers.length) {
      return NextResponse.json({ error: "No vouchers selected" }, { status: 400 });
    }
    const body =
      format === "iif"
        ? buildQuickBooksIif(vouchers)
        : buildQuickBooksOnlineCsv(vouchers);
    await markExported(
      vouchers.map((v) => v.id),
      session.user.id,
    );
    if (format === "iif") {
      return new NextResponse(body, {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": 'attachment; filename="quickbooks-journal-entries.iif"',
        },
      });
    }
    return new NextResponse(body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="quickbooks-journal-entries.csv"',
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

function file(buffer: Buffer, name: string, type: string) {
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
}
