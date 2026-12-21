import Link from "next/link";
import { count, desc, eq, gte, and, inArray } from "drizzle-orm";
import { db, projects, contacts, drafts, runs, replies } from "@/lib/db";
import { latestSnapshots, type MailboxHealth } from "@/lib/agent/monitor";
import { getSettings } from "@/lib/settings";
import { PageHeader, Stat, Card, StatusBadge, BrandBadge, ago, Empty } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { runDiscovery, runTick } from "./actions";

export default async function Overview() {
  const weekAgo = new Date(Date.now() - 7 * 864e5);
  const [s, [newProjects], [contactsFound], [pending], [pushedWeek], recentRuns, latestProjects, [unread], [snap], recentReplies] = await Promise.all([
    getSettings(),
    db.select({ n: count() }).from(projects).where(gte(projects.createdAt, weekAgo)),
    db.select({ n: count() }).from(contacts).where(inArray(contacts.enrichStatus, ["found"])),
    db.select({ n: count() }).from(drafts).where(eq(drafts.status, "pending")),
    db.select({ n: count() }).from(drafts).where(and(eq(drafts.status, "pushed"), gte(drafts.decidedAt, weekAgo))),
    db.select().from(runs).orderBy(desc(runs.startedAt)).limit(8),
    db.select().from(projects).orderBy(desc(projects.createdAt)).limit(6),
    db.select({ n: count() }).from(replies).where(eq(replies.read, false)),
    latestSnapshots(1),
    db.select().from(replies).orderBy(desc(replies.receivedAt)).limit(5),
  ]);
  const boxes = (snap?.data as MailboxHealth[] | undefined) ?? [];
  const boxIssues = boxes.filter((m) => m.status !== "CONNECTED" || m.incidents.length > 0);

  const missing = [
    !process.env.ANTHROPIC_API_KEY && "ANTHROPIC_API_KEY (the agent can't research or draft)",
    !process.env.LEMLIST_API_KEY && "LEMLIST_API_KEY (no email lookups or Lemlist pushes)",
    !process.env.CRON_SECRET && "CRON_SECRET (the daily schedule won't run)",
    !(process.env.RESEND_API_KEY && process.env.FORWARD_FROM) && "RESEND_API_KEY / FORWARD_FROM (replies can't be forwarded)",
  ].filter(Boolean) as string[];
  const noCampaign = Object.values(s.brands).filter((b) => !b.lemlistCampaignId && !b.ownCampaignId).map((b) => b.name);

  return (
    <>
      <PageHeader title="Overview" subtitle="Your Lemlist outreach and the lead generation agent at a glance.">
        <ActionButton action={runDiscovery} label="Find new projects now" busyLabel="Searching… (2-5 min)" />
        <ActionButton action={runTick} label="Research & draft now" busyLabel="Working… (up to 10 min)" variant="secondary" />
      </PageHeader>

      {(missing.length > 0 || noCampaign.length > 0 || !s.autopilot) && (
        <Card className="mb-6 border-amber-200 bg-amber-50">
          <div className="text-sm font-medium text-amber-900">Setup needed</div>
          <ul className="mt-1 list-disc pl-5 text-sm text-amber-900">
            {missing.map((m) => <li key={m}>Missing environment variable {m}.</li>)}
            {noCampaign.length > 0 && <li>No Lemlist campaign chosen for {noCampaign.join(" and ")}. <Link className="underline" href="/settings">Settings</Link></li>}
            {!s.autopilot && <li>Autopilot is off: the schedule does nothing until you switch it on in Settings.</li>}
          </ul>
        </Card>
      )}

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Unread replies" value={unread.n} href="/inbox" />
        <Stat label="Mailboxes needing attention" value={snap ? boxIssues.length : "–"} href="/mailboxes" hint={snap ? `of ${boxes.length} checked ${ago(snap.takenAt)}` : "not checked yet"} />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="New projects (7 days)" value={newProjects.n} href="/projects" />
        <Stat label="Contacts with email" value={contactsFound.n} href="/contacts" />
        <Stat label="Awaiting your approval" value={pending.n} href="/drafts" />
        <Stat label="Sent to Lemlist (7 days)" value={pushedWeek.n} href="/campaigns" />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Latest replies</h2>
            <Link href="/inbox" className="text-sm text-stone-500 hover:text-stone-900">Inbox</Link>
          </div>
          {recentReplies.length === 0 ? <Empty>No replies yet.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {recentReplies.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <Link href={`/inbox?id=${r.id}`} className={`min-w-0 truncate hover:underline ${r.read ? "" : "font-semibold"}`}>{r.leadName || r.leadEmail} <span className="font-normal text-stone-500">· {r.leadCompany} · {r.campaignName}</span></Link>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-stone-400">{r.forwardStatus === "sent" && <StatusBadge status="ok" label={`forwarded to ${r.forwardTo}`} />}{ago(r.receivedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Latest projects</h2>
            <Link href="/projects" className="text-sm text-stone-500 hover:text-stone-900">All</Link>
          </div>
          {latestProjects.length === 0 ? <Empty>No projects yet. Press “Find new projects now”.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {latestProjects.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/projects/${p.id}`} className="font-medium text-stone-900 hover:underline">{p.name}</Link>
                    <div className="truncate text-xs text-stone-500">{p.developer} · {[p.city, p.country].filter(Boolean).join(", ")}</div>
                  </div>
                  <div className="flex shrink-0 gap-1"><BrandBadge brand={p.recommendedBrand} /><StatusBadge status={p.status} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-medium">Agent activity</h2>
            <Link href="/activity" className="text-sm text-stone-500 hover:text-stone-900">All</Link>
          </div>
          {recentRuns.length === 0 ? <Empty>The agent hasn&apos;t run yet.</Empty> : (
            <ul className="divide-y divide-stone-100">
              {recentRuns.map((r) => (
                <li key={r.id} className="py-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium capitalize">{r.kind}</span>
                    <span className="flex items-center gap-2 text-xs text-stone-400">{ago(r.startedAt)} <StatusBadge status={r.status} /></span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-stone-600">{r.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
