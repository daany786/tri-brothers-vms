import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { saveUpload } from "@/lib/storage";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const form = await request.formData();
  const file = form.get("file");
  const voucherId = String(form.get("voucherId") ?? "");
  if (!(file instanceof File) || !voucherId) {
    return NextResponse.json({ error: "file and voucherId required" }, { status: 400 });
  }
  try {
    const stored = await saveUpload(file);
    const attachment = await prisma.attachment.create({
      data: {
        voucherId,
        uploadedById: session.user.id,
        ...stored,
      },
    });
    return NextResponse.json(attachment);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 400 },
    );
  }
}
