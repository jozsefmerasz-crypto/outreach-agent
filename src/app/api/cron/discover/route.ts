import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { discoverProjects } from "@/lib/agent/discover";
import { getSettings } from "@/lib/settings";

export const maxDuration = 800;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse("Unauthorized", { status: 401 });
  if (!(await getSettings()).autopilot) return NextResponse.json({ skipped: "autopilot off" });
  const r = await discoverProjects();
  return NextResponse.json({ summary: r.summary });
}
