import { and, eq, gte, sql as dsql } from "drizzle-orm";
import { db, mailboxes, messages } from "@/lib/db";
import { PageHeader, Empty, Badge, Card } from "@/components/ui";
import { updateMailbox, setMailboxPaused } from "../sequences/actions";

const tone = { connected: "green", paused: "amber", error: "red", disconnected: "red" } as const;

export default async function SendersPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const since = new Date(Date.now() - 86_400_000);
  const [boxes, sent] = await Promise.all([
    db.select().from(mailboxes).orderBy(mailboxes.domain, mailboxes.email),
    db.select({ id: messages.mailboxId, n: dsql<number>`count(*)::int` }).from(messages)
      .where(and(eq(messages.direction, "out"), eq(messages.kind, "step"), gte(messages.at, since))).groupBy(messages.mailboxId),
  ]);
  const sent24 = new Map(sent.map((s) => [s.id, s.n]));
  return (
    <>
      <PageHeader title="Sending mailboxes" subtitle="Google Workspace mailboxes connected to our own sender. Each one sends through the Gmail API.">
        <a href="/api/google/connect" className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700">Connect a Google mailbox</a>
      </PageHeader>
      {msg && <div className="mb-4 rounded-md bg-sky-50 px-4 py-2 text-sm text-sky-900">{msg}</div>}
      {!boxes.length ? <Empty>No mailboxes yet. Press “Connect a Google mailbox” and sign in as the sending address.</Empty> : (
        <div className="flex flex-col gap-3">
          {boxes.map((b) => (
            <Card key={b.id}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{b.email} <Badge tone={tone[b.status as keyof typeof tone] ?? "gray"}>{b.status}</Badge></div>
                  <div className="text-xs text-stone-500">{sent24.get(b.id) ?? 0} of {b.dailyLimit} sent in the last 24 h{b.statusReason ? ` · ${b.statusReason}` : ""}</div>
                </div>
                <div className="flex gap-2">
                  {b.status === "disconnected" && <a href={`/api/google/connect?email=${encodeURIComponent(b.email)}`} className="rounded-md border border-stone-300 px-3 py-1.5 text-sm">Reconnect</a>}
                  <form action={setMailboxPaused}>
                    <input type="hidden" name="id" value={b.id} />
                    <input type="hidden" name="paused" value={b.status === "paused" ? "0" : "1"} />
                    <button className="rounded-md border border-stone-300 px-3 py-1.5 text-sm">{b.status === "paused" || b.status === "error" ? "Resume" : "Pause"}</button>
                  </form>
                </div>
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-stone-500">Name, limit and signature</summary>
                <form action={updateMailbox} className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="id" value={b.id} />
                  <label className="flex flex-col gap-1">From name<input name="fromName" defaultValue={b.fromName} className="rounded border border-stone-300 px-2 py-1" /></label>
                  <label className="flex flex-col gap-1">Daily limit (cold emails)<input name="dailyLimit" type="number" min={1} max={100} defaultValue={b.dailyLimit} className="rounded border border-stone-300 px-2 py-1" /></label>
                  <label className="flex flex-col gap-1 sm:col-span-2">Signature (HTML)<textarea name="signatureHtml" rows={3} defaultValue={b.signatureHtml ?? ""} className="rounded border border-stone-300 px-2 py-1 font-mono text-xs" /></label>
                  <button className="w-fit rounded-md bg-stone-900 px-3 py-1.5 text-white">Save</button>
                </form>
              </details>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
