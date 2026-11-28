import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteVoucher } from "@/lib/vouchers";
import { can } from "@/lib/rbac";
import { getClientIp } from "@/lib/utils";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:edit")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
  if (!ids.length) {
    return NextResponse.json({ error: "Select at least one voucher" }, { status: 400 });
  }
  const errors: string[] = [];
  for (const id of ids) {
    try {
      await deleteVoucher(id, session.user, getClientIp(request.headers));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : id);
    }
  }
  if (errors.length === ids.length) {
    return NextResponse.json({ error: errors[0] || "Delete failed" }, { status: 400 });
  }
  return NextResponse.json({ ok: true, failed: errors.length });
}
