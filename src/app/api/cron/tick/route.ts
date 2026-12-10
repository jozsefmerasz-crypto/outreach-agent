import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { tick } from "@/lib/agent/pipeline";

export const maxDuration = 800;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse("Unauthorized", { status: 401 });
  const r = await tick({ budgetMs: 11 * 60_000 });
  return NextResponse.json(r);
}
