import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { generateNarration, suggestAccounts } from "@/lib/ai/suggest";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json();
  const suggestion = await suggestAccounts({
    narration: body.narration,
    vendorName: body.vendorName,
    voucherType: body.voucherType,
  });
  const narration = generateNarration({
    vendorName: body.vendorName,
    textHint: body.narration,
  });
  return NextResponse.json({ ...suggestion, narration });
}
