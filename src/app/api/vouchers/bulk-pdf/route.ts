import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { buildCombinedVoucherPdf } from "@/lib/pdf";
import { logActivity } from "@/lib/activity";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
  if (!ids.length) {
    return NextResponse.json({ error: "Select at least one voucher" }, { status: 400 });
  }

  try {
    const { pdf, fileName } = await buildCombinedVoucherPdf(ids, session.user.id);
    for (const id of ids) {
      await logActivity({
        action: "PDF_DOWNLOADED",
        userId: session.user.id,
        voucherId: id,
      });
    }
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "PDF failed" },
      { status: 400 },
    );
  }
}
