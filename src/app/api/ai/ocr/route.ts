import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { extractInvoice } from "@/lib/ai/ocr";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await extractInvoice(buffer, file.type || "image/jpeg");
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "OCR failed" },
      { status: 400 },
    );
  }
}
