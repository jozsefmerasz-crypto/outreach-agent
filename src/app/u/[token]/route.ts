import { verifyUnsubscribeToken } from "@/lib/sending/unsubscribe";
import { unsubscribeLead } from "@/lib/sending/engine";

export const dynamic = "force-dynamic";

const page = (msg: string, status = 200) =>
  new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>Unsubscribe</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#222"><p>${msg}</p></body>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } });

/** GET shows a confirm button (link scanners must not unsubscribe people); POST unsubscribes (also RFC 8058 one-click). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!verifyUnsubscribeToken(token)) return page("This unsubscribe link is not valid.", 400);
  return page(`<form method="post"><p>Stop receiving emails from us?</p><button style="padding:.5rem 1rem">Unsubscribe</button></form>`);
}

export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const id = verifyUnsubscribeToken(token);
  if (!id) return page("This unsubscribe link is not valid.", 400);
  await unsubscribeLead(id);
  return page("You are unsubscribed. You will not hear from us again.");
}
