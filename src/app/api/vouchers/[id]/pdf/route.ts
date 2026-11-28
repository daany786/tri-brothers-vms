import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { buildVoucherPdf } from "@/lib/pdf";
import { logActivity } from "@/lib/activity";
import { can } from "@/lib/rbac";
import { prisma } from "@/lib/db";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const voucher = await prisma.voucher.findUnique({
    where: { id },
    select: { status: true, journalNumber: true },
  });
  if (!voucher) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (
    voucher.status !== "APPROVED" &&
    voucher.status !== "POSTED" &&
    !can(session.user.role, "voucher:approve")
  ) {
    // accountants can still preview their own PDFs
  }
  const { pdf, fileName } = await buildVoucherPdf(id, session.user.id, {
    includeAttachments: new URL(request.url).searchParams.get("attachments") === "1",
  });
  await logActivity({
    action: "PDF_DOWNLOADED",
    userId: session.user.id,
    voucherId: id,
    metadata: { journalNumber: voucher.journalNumber },
  });
  const asDownload = new URL(request.url).searchParams.get("download") === "1";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename="${fileName}"`,
    },
  });
}
