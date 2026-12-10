import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { db, drafts } from "@/lib/db";
import { listCampaigns, batchCampaignStats, type LemlistCampaign, type CampaignStats } from "@/lib/lemlist";
import { getSettings } from "@/lib/settings";
import { PageHeader, Empty, Badge, Card, Stat } from "@/components/ui";

const RANGES = [["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["all", "All time"]] as const;
const pct = (a?: number, b?: number) => (a && b ? `${Math.round((a / b) * 100)}%` : "–");

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ range?: string; show?: string }> }) {
  const { range = "30", show = "active" } = await searchParams;
  const s = await getSettings();
  let campaigns: LemlistCampaign[] = [];
  let stats = new Map<string, CampaignStats>();
  let error: string | null = null;
  try {
    if (process.env.LEMLIST_API_KEY) {
      campaigns = (await listCampaigns()).filter((c) => show === "all" || !["archived", "ended", "draft"].includes(c.status ?? ""));
      const start = range === "all" ? new Date("2020-01-01") : new Date(Date.now() - Number(range) * 864e5);
      if (campaigns.length) stats = new Map((await batchCampaignStats(campaigns.map((c) => c._id), start, new Date())).results.map((r) => [r.campaignId, r]));
    }
  } catch (e) { error = e instanceof Error ? e.message : String(e); }
  const pushed = await db.select({ id: drafts.lemlistCampaignId, n: count() }).from(drafts).where(eq(drafts.status, "pushed")).groupBy(drafts.lemlistCampaignId);
  const pushedBy = new Map(pushed.map((r) => [r.id, r.n]));
  const agentCampaigns = new Map(Object.values(s.brands).filter((b) => b.lemlistCampaignId).map((b) => [b.lemlistCampaignId, b.name]));
  const tot = [...stats.values()].reduce((a, r) => ({
    sent: a.sent + (r.perChannel?.email?.sent ?? r.messagesSent ?? 0),
    replied: a.replied + (r.nbLeadsAnswered ?? 0),
    interested: a.interested + (r.nbLeadsInterested ?? 0),
    reached: a.reached + (r.nbLeadsReached ?? 0),
    bounced: a.bounced + (r.perChannel?.email?.bounced ?? r.messagesBounced ?? 0),
    accepted: a.accepted + (r.invitationAccepted ?? r.perChannel?.linkedin?.invitationAccepted ?? 0),
  }), { sent: 0, replied: 0, interested: 0, reached: 0, bounced: 0, accepted: 0 });

  const link = (q: Record<string, string>) => `/campaigns?${new URLSearchParams({ range, show, ...q })}`;
  return (
    <>
      <PageHeader title="Campaigns" subtitle="Live Lemlist numbers for your campaigns." />
      <div className="mb-5 flex flex-wrap items-center gap-4 text-sm">
        <div className="flex gap-1">{RANGES.map(([k, l]) => <Link key={k} href={link({ range: k })} className={`rounded-full px-3 py-1 ${range === k ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`}>{l}</Link>)}</div>
        <div className="flex gap-1">{[["active", "Running & paused"], ["all", "All campaigns"]].map(([k, l]) => <Link key={k} href={link({ show: k })} className={`rounded-full px-3 py-1 ${show === k ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200"}`}>{l}</Link>)}</div>
      </div>
      {!process.env.LEMLIST_API_KEY && <Empty>Add LEMLIST_API_KEY to see campaigns.</Empty>}
      {error && <Card className="mb-4 border-red-200 bg-red-50 text-sm text-red-700">{error}</Card>}
      {campaigns.length > 0 && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Stat label="Emails sent" value={tot.sent} />
            <Stat label="Leads replied" value={tot.replied} hint={`${pct(tot.replied, tot.reached)} of reached`} />
            <Stat label="Interested" value={tot.interested} />
            <Stat label="Bounced" value={tot.bounced} hint={pct(tot.bounced, tot.sent)} />
            <Stat label="LinkedIn accepted" value={tot.accepted} />
          </div>
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr><th className="px-4 py-2">Campaign</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Leads</th><th className="px-3 py-2 text-right">Sent</th><th className="px-3 py-2 text-right">Opened</th><th className="px-3 py-2 text-right">Replied</th><th className="px-3 py-2 text-right">Interested</th><th className="px-3 py-2 text-right">Bounced</th><th className="px-3 py-2 text-right">LI accepted</th><th className="px-3 py-2 text-right">From agent</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {campaigns.map((c) => {
                  const r = stats.get(c._id);
                  const sent = r?.perChannel?.email?.sent ?? r?.messagesSent;
                  return (
                    <tr key={c._id}>
                      <td className="px-4 py-2.5"><a className="font-medium hover:underline" href={`https://app.lemlist.com/campaigns/${c._id}`} target="_blank" rel="noreferrer">{c.name}</a>{agentCampaigns.has(c._id) && <span className="ml-2"><Badge tone="violet">agent · {agentCampaigns.get(c._id)}</Badge></span>}</td>
                      <td className="px-3 py-2.5"><Badge tone={c.status === "running" ? "green" : c.hasError ? "red" : "gray"}>{c.status ?? "–"}</Badge></td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r?.nbLeads ?? "–"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{sent ?? "–"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{pct(r?.nbLeadsOpened, r?.nbLeadsReached)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r?.nbLeadsAnswered ?? "–"} <span className="text-xs text-stone-400">{pct(r?.nbLeadsAnswered, r?.nbLeadsReached)}</span></td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r?.nbLeadsInterested ?? "–"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r?.perChannel?.email?.bounced ?? r?.messagesBounced ?? "–"} <span className="text-xs text-stone-400">{pct(r?.perChannel?.email?.bounced ?? r?.messagesBounced, sent)}</span></td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{r?.invitationAccepted ?? r?.perChannel?.linkedin?.invitationAccepted ?? "–"}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{pushedBy.get(c._id) ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
