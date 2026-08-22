import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { buildQuickBooksPayload } from "@/lib/approval";
import { logActivity } from "@/lib/activity";
import { voucherInclude } from "@/lib/vouchers";

export async function POST(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:export")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  const voucher = await prisma.voucher.findUnique({
    where: { id },
    include: voucherInclude,
  });
  if (!voucher || voucher.status !== "APPROVED") {
    return NextResponse.json(
      { error: "Only approved vouchers can be exported" },
      { status: 400 },
    );
  }
  const payload = buildQuickBooksPayload(voucher);
  await prisma.voucher.update({
    where: { id },
    data: {
      exportStatus: "PENDING",
      exportRetryCount: { increment: 1 },
    },
  });
  await prisma.qbExport.create({
    data: {
      voucherId: id,
      status: "PENDING",
      payloadJson: payload,
      retryCount: voucher.exportRetryCount + 1,
    },
  });
  await logActivity({
    action: "EXPORT_RETRY",
    userId: session.user.id,
    voucherId: id,
  });
  return NextResponse.json({ ok: true, payload });
}
