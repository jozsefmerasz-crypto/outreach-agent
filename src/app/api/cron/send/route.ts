import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { sendDue, syncInbound, verifyPending } from "@/lib/sending/engine";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Every 5 minutes: detect replies and bounces first (so we never follow up on a reply), then verify new addresses, then send what is due (only to verified addresses). */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) return new NextResponse("Unauthorized", { status: 401 });
  const out: Record<string, unknown> = {};
  try { out.inbound = await syncInbound(); } catch (e) { out.inbound = `error: ${e instanceof Error ? e.message : e}`; }
  try { out.verify = await verifyPending(); } catch (e) { out.verify = `error: ${e instanceof Error ? e.message : e}`; }
  try { out.send = await sendDue(new Date(), 200_000); } catch (e) { out.send = `error: ${e instanceof Error ? e.message : e}`; }
  return NextResponse.json(out);
}
