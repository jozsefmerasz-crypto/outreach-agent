import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { syncReplies, snapshotIfStale } from "@/lib/agent/monitor";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Every 5 minutes: pull replies and forward them; refresh mailbox health hourly. */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse("Unauthorized", { status: 401 });
  const out: Record<string, string> = {};
  try { out.replies = (await syncReplies()).summary; } catch (e) { out.replies = `error: ${e instanceof Error ? e.message : e}`; }
  try { out.mailboxes = (await snapshotIfStale(60))?.summary ?? "fresh"; } catch (e) { out.mailboxes = `error: ${e instanceof Error ? e.message : e}`; }
  return NextResponse.json(out);
}
