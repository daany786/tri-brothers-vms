import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { parseNaturalLanguageQuery } from "@/lib/ai/nl-search";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const parsed = parseNaturalLanguageQuery(q);
  const params = new URLSearchParams();
  if (parsed.q) params.set("q", parsed.q);
  if (parsed.status && parsed.status !== "ALL") params.set("status", parsed.status);
  if (parsed.type && parsed.type !== "ALL") params.set("type", parsed.type);
  if (parsed.from) params.set("from", parsed.from.slice(0, 10));
  if (parsed.to) params.set("to", parsed.to.slice(0, 10));
  params.set("nl", parsed.interpreted);
  return NextResponse.json({
    href: `/vouchers?${params.toString()}`,
    interpreted: parsed.interpreted,
  });
}
