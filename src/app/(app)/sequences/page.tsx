import Link from "next/link";
import { desc, sql as dsql } from "drizzle-orm";
import { db, campaigns, campaignLeads } from "@/lib/db";
import { PageHeader, Empty, Badge, Card } from "@/components/ui";
import { createCampaign, importFromLemlist } from "./actions";
import { listCampaigns, type LemlistCampaign } from "@/lib/lemlist";

export default async function SequencesPage() {
  const [list, counts] = await Promise.all([
    db.select().from(campaigns).orderBy(desc(campaigns.createdAt)),
    db.select({ id: campaignLeads.campaignId, status: campaignLeads.status, n: dsql<number>`count(*)::int` })
      .from(campaignLeads).groupBy(campaignLeads.campaignId, campaignLeads.status),
  ]);
  let lemlist: LemlistCampaign[] = [];
  try { lemlist = await listCampaigns(); } catch { /* no Lemlist key: hide the import form */ }
  const imported = new Set(list.map((x) => x.importedFrom).filter(Boolean));
  const c = (id: number, s?: string) => counts.filter((x) => x.id === id && (!s || x.status === s)).reduce((a, x) => a + x.n, 0);
  return (
    <>
      <PageHeader title="Campaigns (own sender)" subtitle="Sequences sent from our own mailboxes. Lemlist campaigns stay on the Campaigns page until we switch over." />
      <Card className="mb-6">
        <form action={createCampaign} className="flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col gap-1">Name<input name="name" required className="rounded border border-stone-300 px-2 py-1" /></label>
          <label className="flex flex-col gap-1">Studio<select name="brand" className="rounded border border-stone-300 px-2 py-1"><option value="arqsix">arqsix</option><option value="dotperspective">dotperspective</option></select></label>
          <button className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white">New campaign</button>
        </form>
        {lemlist.length > 0 && (
          <form action={importFromLemlist} className="mt-4 flex flex-wrap items-end gap-2 border-t border-stone-100 pt-4 text-sm">
            <label className="flex flex-col gap-1">Import a Lemlist campaign (steps and leads)
              <select name="lemlistCampaignId" className="rounded border border-stone-300 px-2 py-1">
                {lemlist.map((l) => <option key={l._id} value={l._id}>{l.name}{imported.has(l._id) ? " (already imported)" : ""}</option>)}
              </select>
            </label>
            <button className="rounded-md border border-stone-300 px-3 py-1.5 font-medium">Import</button>
          </form>
        )}
      </Card>
      {!list.length ? <Empty>No campaigns yet.</Empty> : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-2">Campaign</th><th className="px-4 py-2">Status</th><th className="px-4 py-2 text-right">Leads</th><th className="px-4 py-2 text-right">Replied</th><th className="px-4 py-2 text-right">Bounced</th><th className="px-4 py-2 text-right">Unsubscribed</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {list.map((x) => (
                <tr key={x.id}>
                  <td className="px-4 py-2.5"><Link href={`/sequences/${x.id}`} className="font-medium hover:underline">{x.name}</Link></td>
                  <td className="px-4 py-2.5"><Badge tone={x.status === "active" ? "green" : x.status === "paused" ? "amber" : "gray"}>{x.status}</Badge></td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{c(x.id)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{c(x.id, "replied")}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{c(x.id, "bounced")}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{c(x.id, "unsubscribed")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
