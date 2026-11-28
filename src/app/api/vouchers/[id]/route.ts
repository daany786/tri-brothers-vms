import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteVoucher } from "@/lib/vouchers";
import { can } from "@/lib/rbac";
import { getClientIp } from "@/lib/utils";

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:edit")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  try {
    await deleteVoucher(id, session.user, getClientIp(request.headers));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Delete failed" },
      { status: 400 },
    );
  }
}
