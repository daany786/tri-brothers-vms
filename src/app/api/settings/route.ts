import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { companySchema, numberingSchema, userSchema } from "@/lib/validators";
import { logActivity } from "@/lib/activity";
import bcrypt from "bcryptjs";
import { saveUpload } from "@/lib/storage";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "settings:manage")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const logo = form.get("logo");
    if (logo instanceof File && logo.size > 0) {
      const stored = await saveUpload(logo, "logo");
      await prisma.companyProfile.update({
        where: { id: "default" },
        data: { logoKey: stored.storageKey },
      });
    }
    return NextResponse.json({ ok: true });
  }

  const body = await request.json();
  const ip = request.headers.get("x-forwarded-for");

  if (body.section === "company") {
    const parsed = companySchema.parse(body);
    await prisma.companyProfile.upsert({
      where: { id: "default" },
      update: parsed,
      create: { id: "default", ...parsed },
    });
  } else if (body.section === "numbering") {
    const parsed = numberingSchema.parse(body);
    await prisma.appSettings.update({
      where: { id: "default" },
      data: parsed,
    });
  } else if (body.section === "user") {
    if (!can(session.user.role, "users:manage")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const parsed = userSchema.parse(body);
    if (body.id) {
      await prisma.user.update({
        where: { id: body.id },
        data: {
          name: parsed.name,
          email: parsed.email.toLowerCase(),
          role: parsed.role,
          isActive: parsed.isActive,
          ...(parsed.password
            ? { passwordHash: await bcrypt.hash(parsed.password, 10) }
            : {}),
        },
      });
    } else {
      if (!parsed.password) {
        return NextResponse.json({ error: "Password required" }, { status: 400 });
      }
      await prisma.user.create({
        data: {
          name: parsed.name,
          email: parsed.email.toLowerCase(),
          role: parsed.role,
          passwordHash: await bcrypt.hash(parsed.password, 10),
        },
      });
    }
  } else {
    return NextResponse.json({ error: "Unknown section" }, { status: 400 });
  }

  await logActivity({
    action: body.section === "user" ? "USER_UPDATED" : "SETTINGS_UPDATED",
    userId: session.user.id,
    ipAddress: ip,
    metadata: { section: body.section },
  });
  return NextResponse.json({ ok: true });
}
