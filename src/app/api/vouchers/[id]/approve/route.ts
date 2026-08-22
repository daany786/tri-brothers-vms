import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { approveVoucher } from "@/lib/approval";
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
  try {
    const voucher = await approveVoucher(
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
