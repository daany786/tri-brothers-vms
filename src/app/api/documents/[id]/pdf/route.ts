import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { buildIssuedDocumentPdf } from "@/lib/document-pdf";
import { logActivity } from "@/lib/activity";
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
  const document = await prisma.issuedDocument.findUnique({
    where: { id },
    select: { number: true, isDeleted: true },
  });
  if (!document || document.isDeleted) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { pdf, fileName } = await buildIssuedDocumentPdf(id, session.user.id);
  await logActivity({
    action: "PDF_DOWNLOADED",
    userId: session.user.id,
    metadata: { kind: "issued-document", number: document.number, documentId: id },
  });
  const asDownload = new URL(request.url).searchParams.get("download") === "1";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename="${fileName}"`,
    },
  });
}
