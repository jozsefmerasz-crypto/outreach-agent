import Link from "next/link";
import { desc, eq, and, type SQL } from "drizzle-orm";
import { db, replies } from "@/lib/db";
import { PageHeader, Empty, Badge, ago } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { refreshReplies, markReplyRead, retryForward } from "../actions";
import { SafeHtml } from "@/components/safe-html";

const FILTERS = [["all", "All"], ["unread", "Unread"], ["email", "Email"], ["linkedin", "LinkedIn"]] as const;
const fwdTone = { sent: "green", pending: "amber", failed: "red", skipped: "gray" } as const;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ f?: string; id?: string }> }) {
  const { f = "all", id } = await searchParams;
  const where: SQL[] = [];
  if (f === "unread") where.push(eq(replies.read, false));
  if (f === "email" || f === "linkedin") where.push(eq(replies.channel, f));
  const rows = await db.select().from(replies).where(where.length ? and(...where) : undefined).orderBy(desc(replies.receivedAt)).limit(200);
  const selected = id ? rows.find((r) => r.id === Number(id)) ?? (await db.query.replies.findFirst({ where: eq(replies.id, Number(id)) })) : rows[0];

  return (
    <>
      <PageHeader title="Inbox" subtitle="Every reply your Lemlist campaigns receive, by email and LinkedIn. Email replies are forwarded to the original arqsix.com or dotperspective.com inbox.">
        <ActionButton action={refreshReplies} label="Check for replies" busyLabel="Checking…" variant="secondary" />
      </PageHeader>
      <div className="mb-4 flex gap-1 text-sm">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={`/inbox?f=${k}`} className={`rounded-full px-3 py-1 ${f === k ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50"}`}>{l}</Link>
        ))}
      </div>
      {rows.length === 0 ? <Empty>No replies yet. They appear here within 5 minutes of arriving in Lemlist.</Empty> : (
        <div className="grid min-h-[60vh] overflow-hidden rounded-xl border border-stone-200 bg-white lg:grid-cols-[360px_1fr]">
          <ul className="divide-y divide-stone-100 overflow-y-auto border-r border-stone-200 lg:max-h-[75vh]">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/inbox?f=${f}&id=${r.id}`} className={`block px-4 py-3 hover:bg-stone-50 ${selected?.id === r.id ? "bg-stone-100" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`truncate ${r.read ? "text-stone-700" : "font-semibold text-stone-900"}`}>{r.leadName || r.leadEmail}</span>
                    <span className="shrink-0 text-xs text-stone-400">{ago(r.receivedAt)}</span>
                  </div>
                  <div className="truncate text-xs text-stone-500">{r.leadCompany}{r.leadCompany && r.campaignName ? " · " : ""}{r.campaignName}</div>
                  <div className="mt-1 flex gap-1"><Badge tone={r.channel === "email" ? "blue" : "violet"}>{r.channel}</Badge>{r.forwardStatus === "sent" && <Badge tone="green">forwarded</Badge>}{r.forwardStatus === "failed" && <Badge tone="red">forward failed</Badge>}</div>
                </Link>
              </li>
            ))}
          </ul>
          {selected && (
            <div className="min-w-0 p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{selected.subject || `${selected.channel === "linkedin" ? "LinkedIn" : "Email"} reply`}</h2>
                  <div className="mt-1 text-sm text-stone-600">{selected.leadName} &lt;{selected.fromEmail || selected.leadEmail}&gt;{selected.leadCompany ? ` · ${selected.leadCompany}` : ""}</div>
                  <div className="text-xs text-stone-500">To {selected.mailbox ?? "unknown mailbox"} · {selected.campaignName} · {selected.receivedAt.toLocaleString("en-GB", { timeZone: "Asia/Dubai" })}</div>
                </div>
                <div className="flex gap-2">
                  {selected.contactId && <a className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50" href="https://app.lemlist.com/inbox" target="_blank" rel="noreferrer">Open Lemlist inbox</a>}
                  <ActionButton action={markReplyRead.bind(null, selected.id, !selected.read)} label={selected.read ? "Mark unread" : "Mark read"} variant="secondary" />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-stone-500">Forwarding:</span>
                <Badge tone={fwdTone[selected.forwardStatus as keyof typeof fwdTone] ?? "gray"}>{selected.forwardStatus}</Badge>
                {selected.forwardTo && <span className="text-stone-600">to {selected.forwardTo}</span>}
                {selected.forwardError && <span className="text-stone-500">({selected.forwardError})</span>}
                {selected.forwardTo && selected.forwardStatus !== "sent" && <ActionButton action={retryForward.bind(null, selected.id)} label="Forward now" variant="secondary" />}
              </div>
              <div className="mt-5 rounded-lg border border-stone-200 p-4">
                {selected.bodyHtml ? <SafeHtml html={selected.bodyHtml} /> : <p className="text-sm text-stone-500">The message body wasn&apos;t available from Lemlist. Open it in the Lemlist inbox.</p>}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
