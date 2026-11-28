import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { saveVoucher } from "@/lib/vouchers";
import { can } from "@/lib/rbac";
import { getClientIp } from "@/lib/utils";
import { voucherFormSchema } from "@/lib/validators";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!can(session.user.role, "voucher:create") && !can(session.user.role, "voucher:edit")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const json = await request.json();
  const parsed = voucherFormSchema.safeParse(json);
  if (!parsed.success) {
    const message =
      parsed.error.issues.find((i) => i.message.includes("must match"))
        ?.message ?? parsed.error.issues[0]?.message ?? "Invalid voucher";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const result = await saveVoucher(
      parsed.data,
      { id: session.user.id, role: session.user.role },
      getClientIp(request.headers),
    );
    return NextResponse.json({
      voucher: {
        id: result.voucher.id,
        journalNumber: result.voucher.journalNumber,
        status: result.voucher.status,
      },
      duplicates: result.duplicates.map((d) => d.journalNumber),
    });
  } catch (error) {
    const prismaError = error as { code?: string; meta?: { target?: string[] | string } };
    const target = Array.isArray(prismaError.meta?.target)
      ? prismaError.meta.target.join(",")
      : String(prismaError.meta?.target ?? "");
    const message =
      prismaError.code === "P2002" && target.includes("journalNumber")
        ? "Journal number is already used"
        : error instanceof Error
          ? error.message
          : "Save failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
