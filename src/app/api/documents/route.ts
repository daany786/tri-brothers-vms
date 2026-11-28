import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/rbac";
import { getClientIp } from "@/lib/utils";
import { issuedDocumentSchema } from "@/lib/validators";
import { peekNextDocumentNumber, saveIssuedDocument } from "@/lib/documents";
import type { IssuedDocType } from "@prisma/client";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const type = new URL(request.url).searchParams.get("next");
  if (type === "INVOICE" || type === "RECEIPT" || type === "PAYMENT") {
    const number = await peekNextDocumentNumber(type as IssuedDocType);
    return NextResponse.json({ number });
  }
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:create") && !can(session.user.role, "voucher:edit")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = issuedDocumentSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid document" },
      { status: 400 },
    );
  }

  try {
    const document = await saveIssuedDocument(
      parsed.data,
      { id: session.user.id, role: session.user.role },
      getClientIp(request.headers),
    );
    return NextResponse.json({
      document: {
        id: document.id,
        number: document.number,
        type: document.type,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Save failed" },
      { status: 400 },
    );
  }
}
