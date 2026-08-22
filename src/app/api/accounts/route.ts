import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { searchAccounts } from "@/lib/vouchers";
import { prisma } from "@/lib/db";
import { accountSchema } from "@/lib/validators";
import { inferAccountType } from "@/lib/account-type";
import { logActivity } from "@/lib/activity";
import { can } from "@/lib/rbac";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const accounts = await searchAccounts(q, 15);
  return NextResponse.json(accounts);
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "account:manage") && !can(session.user.role, "voucher:create")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = accountSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const count = await prisma.account.count();
  const account = await prisma.account.create({
    data: {
      name: parsed.data.name.trim(),
      code: parsed.data.code || `A${String(count + 1).padStart(4, "0")}`,
      type: parsed.data.type ?? inferAccountType(parsed.data.name),
      isCash: parsed.data.isCash ?? false,
      isBank: parsed.data.isBank ?? false,
    },
  });
  await logActivity({
    action: "ACCOUNT_CREATED",
    userId: session.user.id,
    metadata: { name: account.name },
  });
  return NextResponse.json(account);
}
