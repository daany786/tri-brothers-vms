import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/rbac";
import { fromDateInputValue, localToday } from "@/lib/utils";
import {
  buildTrialBalanceExcel,
  buildTrialBalancePdf,
} from "@/lib/trial-balance-export";

function monthStartToday() {
  const today = localToday();
  return `${today.slice(0, 8)}01`;
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "reports:read")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(request.url);
  const fromValue = url.searchParams.get("from") || monthStartToday();
  const toValue = url.searchParams.get("to") || localToday();
  const from = fromDateInputValue(fromValue);
  const to = fromDateInputValue(toValue);
  const format = url.searchParams.get("format") ?? "pdf";

  if (format === "xlsx") {
    const { buffer, fileName } = await buildTrialBalanceExcel(from, to);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  }

  const { pdf, fileName } = await buildTrialBalancePdf(from, to);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
    },
  });
}
