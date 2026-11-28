import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { deleteAccount } from "@/lib/vouchers";
import { can } from "@/lib/rbac";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "account:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
  if (!ids.length) {
    return NextResponse.json({ error: "Select at least one account" }, { status: 400 });
  }
  const deleted: string[] = [];
  const deactivated: string[] = [];
  const errors: string[] = [];
  for (const id of ids) {
    try {
      const result = await deleteAccount(id, session.user.id);
      if (result.deactivated) deactivated.push(result.name);
      else deleted.push(result.name);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : id);
    }
  }
  if (errors.length === ids.length) {
    return NextResponse.json({ error: errors[0] || "Delete failed" }, { status: 400 });
  }
  return NextResponse.json({
    ok: true,
    deleted: deleted.length,
    deactivated: deactivated.length,
    failed: errors.length,
  });
}
