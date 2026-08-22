import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { rejectVoucher } from "@/lib/approval";
import { can } from "@/lib/rbac";
import { getClientIp } from "@/lib/utils";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:approve")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const body = await request.json().catch(() => ({}));
  if (!body.comment) {
    return NextResponse.json({ error: "A rejection comment is required" }, { status: 400 });
  }
  try {
    const voucher = await rejectVoucher(
      id,
      session.user,
      body.comment,
      getClientIp(request.headers),
    );
    return NextResponse.json({ status: voucher.status });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed" },
      { status: 400 },
    );
  }
}
