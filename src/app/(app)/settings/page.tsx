import { getSettings } from "@/lib/settings";
import { listCampaigns, type LemlistCampaign } from "@/lib/lemlist";
import { db, campaigns as ownCampaignsTable } from "@/lib/db";
import { PageHeader, Card, Badge } from "@/components/ui";
import { updateSettings, updateForwarding } from "../actions";

const input = "mt-1 w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm";
const label = "block text-xs font-medium text-stone-500";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const s = await getSettings();
  const own = await db.select({ id: ownCampaignsTable.id, name: ownCampaignsTable.name, status: ownCampaignsTable.status }).from(ownCampaignsTable);
  let campaigns: LemlistCampaign[] = [];
  try { if (process.env.LEMLIST_API_KEY) campaigns = await listCampaigns(); } catch { /* shown on Lemlist page */ }
  const keys = [
    ["ANTHROPIC_API_KEY", "Research and drafting"],
    ["LEMLIST_API_KEY", "Email lookups and campaigns"],
    ["CRON_SECRET", "Daily schedule"],
    ["RESEND_API_KEY", "Forwarding replies"],
    ["FORWARD_FROM", "Sender address for forwarded replies"],
    ["APP_PASSWORD", "Sign-in"],
  ] as const;

  return (
    <>
      <PageHeader title="Settings" subtitle="How the agent searches and how it writes for each studio." />
      {saved && <div className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Saved.</div>}
      <form action={updateSettings} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {Object.values(s.brands).map((b) => (
            <Card key={b.key} className="space-y-3">
              <h2 className="font-medium">{b.name}</h2>
              <div><label className={label}>Name</label><input name={`${b.key}.name`} defaultValue={b.name} className={input} /></div>
              <div><label className={label}>Website</label><input name={`${b.key}.website`} defaultValue={b.website} className={input} /></div>
              <div><label className={label}>What we offer (the agent pitches this)</label><textarea name={`${b.key}.pitch`} defaultValue={b.pitch} rows={4} className={input} /></div>
              <div><label className={label}>Proof points the agent may mention (clients, results). Leave empty to mention none.</label><textarea name={`${b.key}.proof`} defaultValue={b.proof} rows={3} className={input} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={label}>Sender name</label><input name={`${b.key}.senderName`} defaultValue={b.senderName} className={input} /></div>
                <div><label className={label}>Signature</label><textarea name={`${b.key}.signature`} defaultValue={b.signature} rows={2} className={input} /></div>
              </div>
              <div>
                <label className={label}>Lemlist campaign for approved leads</label>
                {campaigns.length ? (
                  <select name={`${b.key}.lemlistCampaignId`} defaultValue={b.lemlistCampaignId} className={input}>
                    <option value="">Not set</option>
                    {campaigns.map((c) => <option key={c._id} value={c._id}>{c.name}{c.status ? ` (${c.status})` : ""}</option>)}
                  </select>
                ) : (
                  <input name={`${b.key}.lemlistCampaignId`} defaultValue={b.lemlistCampaignId} placeholder="cam_..." className={input} />
                )}
              </div>
              <div>
                <label className={label}>Or our own campaign (used instead of Lemlist when set)</label>
                <select name={`${b.key}.ownCampaignId`} defaultValue={b.ownCampaignId} className={input}>
                  <option value="">Not set (use Lemlist)</option>
                  {own.map((c) => <option key={c.id} value={String(c.id)}>{c.name} ({c.status})</option>)}
                </select>
                <p className="mt-1 text-xs text-stone-400">{"Its steps can use {{emailSubject}}, {{emailBody}} and {{linkedinNote}} from the approved draft."}</p>
              </div>
            </Card>
          ))}
        </div>

        <Card className="grid gap-4 lg:grid-cols-2">
          <div><label className={label}>Regions to scan (one per line)</label><textarea name="regions" defaultValue={s.regions.join("\n")} rows={4} className={input} /></div>
          <div><label className={label}>Roles to find (one per line, most wanted first)</label><textarea name="targetRoles" defaultValue={s.targetRoles.join("\n")} rows={4} className={input} /></div>
          <div className="grid grid-cols-2 gap-3 lg:col-span-2 lg:grid-cols-5">
            <div><label className={label}>Look back (days)</label><input type="number" name="lookbackDays" defaultValue={s.lookbackDays} className={input} /></div>
            <div><label className={label}>Max projects per run</label><input type="number" name="maxProjectsPerRun" defaultValue={s.maxProjectsPerRun} className={input} /></div>
            <div><label className={label}>Max contacts per project</label><input type="number" name="maxContactsPerProject" defaultValue={s.maxContactsPerProject} className={input} /></div>
            <div><label className={label}>Research only score ≥</label><input type="number" name="minRelevanceForResearch" defaultValue={s.minRelevanceForResearch} className={input} /></div>
            <div><label className={label}>Projects researched per day</label><input type="number" name="maxResearchPerDay" defaultValue={s.maxResearchPerDay} className={input} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm lg:col-span-2"><input type="checkbox" name="autopilot" defaultChecked={s.autopilot} /> Autopilot: find projects every morning, then research and draft for the best ones through the day. Each researched project costs roughly $0.70 in Claude usage. Drafts still need your approval.</label>
        </Card>

        <button className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700">Save settings</button>
      </form>

      <form action={updateForwarding}>
        <Card className="mt-8 space-y-3">
          <h2 className="font-medium">Reply forwarding</h2>
          <p className="text-sm text-stone-500">Email replies that land in a sending mailbox are forwarded to the person&apos;s original inbox. Mailboxes on domains containing one of the hints go to the dotperspective inbox, all others to arqsix.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="fwd.enabled" defaultChecked={s.forwarding.enabled} /> Forward email replies</label>
          <div><label className={label}>People: one per line, as “original name: other names used on sending mailboxes”</label>
            <textarea name="fwd.people" rows={3} className={input} defaultValue={s.forwarding.people.map((p) => `${p.target}: ${p.aliases.filter((a) => a !== p.target).join(", ")}`).join("\n")} /></div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className={label}>arqsix inbox domain</label><input name="fwd.arqsixDomain" defaultValue={s.forwarding.arqsixDomain} className={input} /></div>
            <div><label className={label}>dotperspective inbox domain</label><input name="fwd.dotperspectiveDomain" defaultValue={s.forwarding.dotperspectiveDomain} className={input} /></div>
            <div><label className={label}>dotperspective domain hints (comma separated)</label><input name="fwd.hints" defaultValue={s.forwarding.dotperspectiveDomainHints.join(", ")} className={input} /></div>
          </div>
          <button className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700">Save forwarding</button>
        </Card>
      </form>

      <Card className="mt-8">
        <h2 className="font-medium">Connections</h2>
        <p className="mt-1 text-sm text-stone-500">API keys live in the hosting provider&apos;s environment variables, not in the database.</p>
        <ul className="mt-3 space-y-1.5 text-sm">
          {keys.map(([k, what]) => (
            <li key={k} className="flex items-center gap-2"><code className="text-xs">{k}</code><span className="text-stone-500">{what}</span>{process.env[k] ? <Badge tone="green">set</Badge> : <Badge tone="red">missing</Badge>}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}
