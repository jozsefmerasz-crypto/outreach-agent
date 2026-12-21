import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db, campaigns, campaignSteps, campaignMailboxes, campaignLeads, mailboxes } from "@/lib/db";
import { PageHeader, Badge, Card, Stat } from "@/components/ui";
import {
  updateCampaign, setCampaignStatus, addStep, updateStep, deleteStep, setCampaignMailboxes, importLeads, pauseLead,
} from "../actions";

const input = "rounded border border-stone-300 px-2 py-1";
const btn = "w-fit rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white";
const KIND: Record<string, string> = {
  email: "Email", linkedin_visit: "LinkedIn: visit profile", linkedin_invite: "LinkedIn: invite with note",
  linkedin_message: "LinkedIn: message", manual: "Other manual task",
};
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const cid = Number((await params).id);
  const { msg } = await searchParams;
  const c = await db.query.campaigns.findFirst({ where: eq(campaigns.id, cid) });
  if (!c) notFound();
  const [steps, links, boxes, leads] = await Promise.all([
    db.select().from(campaignSteps).where(eq(campaignSteps.campaignId, cid)).orderBy(asc(campaignSteps.position)),
    db.select().from(campaignMailboxes).where(eq(campaignMailboxes.campaignId, cid)),
    db.select().from(mailboxes).orderBy(mailboxes.email),
    db.select().from(campaignLeads).where(eq(campaignLeads.campaignId, cid)).orderBy(desc(campaignLeads.createdAt)).limit(500),
  ]);
  const linked = new Set(links.map((l) => l.mailboxId));
  const n = (s: string) => leads.filter((l) => l.status === s).length;

  return (
    <>
      <PageHeader title={c.name} subtitle={`Sends ${c.windowStart}–${c.windowEnd} in each lead's time zone (default ${c.timezone}), ${c.sendDays.map((d) => days[d]).join(", ")}.`}>
        <form action={setCampaignStatus}>
          <input type="hidden" name="id" value={c.id} />
          <input type="hidden" name="status" value={c.status === "active" ? "paused" : "active"} />
          <button className={c.status === "active" ? "rounded-md border border-stone-300 px-3 py-1.5 text-sm" : btn}>{c.status === "active" ? "Pause campaign" : "Start campaign"}</button>
        </form>
      </PageHeader>
      {msg && <div className="mb-4 rounded-md bg-sky-50 px-4 py-2 text-sm text-sky-900">{msg}</div>}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Status" value={c.status} />
        <Stat label="Leads" value={leads.length} />
        <Stat label="Replied" value={n("replied")} />
        <Stat label="Bounced" value={n("bounced")} />
        <Stat label="Unsubscribed" value={n("unsubscribed")} />
      </div>

      <h2 className="mb-2 font-medium">Sequence</h2>
      <p className="mb-1 text-xs text-stone-500">Email steps go only to verified addresses. LinkedIn steps become tasks on the Tasks page with the profile link and text ready; they are skipped for leads without a LinkedIn URL.</p>
      <p className="mb-3 text-xs text-stone-500">Variables: {"{{firstName}} {{lastName}} {{company}} {{senderFirstName}}"} and any CSV column; fallback with {"{{firstName|there}}"}; variations with {"{Hi|Hello}"}. A follow-up without a subject replies in the same thread.</p>
      <div className="mb-4 flex flex-col gap-3">
        {steps.map((s, i) => (
          <Card key={s.id}>
            <form action={updateStep} className="grid gap-2 text-sm">
              <input type="hidden" name="id" value={s.id} />
              <div className="flex items-center gap-2">
                <Badge tone={s.kind === "email" ? "blue" : "violet"}>Step {i + 1}: {KIND[s.kind] ?? s.kind}</Badge>
                {i > 0 && <label className="flex items-center gap-1 text-stone-600">wait <input name="delayDays" type="number" min={0} max={60} defaultValue={s.delayDays} className={`${input} w-16`} /> days</label>}
                {i === 0 && <input type="hidden" name="delayDays" value={0} />}
              </div>
              {s.kind === "email" && <input name="subject" placeholder={i === 0 ? "Subject" : "Subject (empty = reply in thread)"} defaultValue={s.subject ?? ""} className={input} />}
              <textarea name="body" rows={6} defaultValue={s.body} className={input} />
              <div className="flex gap-2">
                <button className={btn}>Save step</button>
                <button formAction={deleteStep} className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-700">Delete</button>
              </div>
            </form>
          </Card>
        ))}
        <Card>
          <form action={addStep} className="grid gap-2 text-sm">
            <input type="hidden" name="campaignId" value={c.id} />
            <div className="flex flex-wrap items-center gap-2">
              <select name="kind" className={input}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              {steps.length > 0 && <label className="flex items-center gap-1 text-stone-600">wait <input name="delayDays" type="number" min={0} max={60} defaultValue={3} className={`${input} w-16`} /> days</label>}
            </div>
            <input name="subject" placeholder={steps.length ? "Subject (empty = reply in thread)" : "Subject"} className={input} />
            <textarea name="body" rows={5} placeholder={"Email body, invite note (max 300 characters) or LinkedIn message. Hi {{firstName}}, …"} className={input} />
            <button className={btn}>Add step</button>
          </form>
        </Card>
      </div>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-medium">Sending mailboxes</h2>
          <form action={setCampaignMailboxes} className="flex flex-col gap-1 text-sm">
            <input type="hidden" name="campaignId" value={c.id} />
            {boxes.length ? boxes.map((b) => (
              <label key={b.id} className="flex items-center gap-2">
                <input type="checkbox" name="mailboxId" value={b.id} defaultChecked={linked.has(b.id)} /> {b.email}
                {b.status !== "connected" && <Badge tone="amber">{b.status}</Badge>}
              </label>
            )) : <p className="text-stone-500">Connect mailboxes on the Sending mailboxes page first.</p>}
            <button className={`${btn} mt-2`}>Save mailboxes</button>
          </form>
        </Card>
        <Card>
          <h2 className="mb-2 font-medium">Schedule</h2>
          <form action={updateCampaign} className="grid grid-cols-2 gap-2 text-sm">
            <input type="hidden" name="id" value={c.id} />
            <label className="col-span-2 flex flex-col gap-1">Name<input name="name" defaultValue={c.name} className={input} /></label>
            <label className="flex flex-col gap-1">From<input name="windowStart" defaultValue={c.windowStart} className={input} /></label>
            <label className="flex flex-col gap-1">To<input name="windowEnd" defaultValue={c.windowEnd} className={input} /></label>
            <label className="col-span-2 flex flex-col gap-1">Default time zone<input name="timezone" defaultValue={c.timezone} className={input} /></label>
            <div className="col-span-2 flex flex-wrap gap-3">{days.map((d, i) => (
              <label key={d} className="flex items-center gap-1"><input type="checkbox" name="sendDays" value={i} defaultChecked={c.sendDays.includes(i)} />{d}</label>
            ))}</div>
            <label className="col-span-2 flex items-center gap-2"><input type="checkbox" name="stopOnReply" defaultChecked={c.stopOnReply} /> Stop the sequence when the lead replies</label>
            <button className={btn}>Save schedule</button>
          </form>
        </Card>
      </div>

      <h2 className="mb-2 font-medium">Leads</h2>
      <Card className="mb-4">
        <form action={importLeads} className="grid gap-2 text-sm">
          <input type="hidden" name="campaignId" value={c.id} />
          <textarea name="csv" rows={4} placeholder={"email,firstName,lastName,company,linkedinUrl,timezone,sourceUrl\nana@example.com,Ana,Berg,Example AS,https://linkedin.com/in/…,Europe/Oslo,https://…"} className={`${input} font-mono text-xs`} />
          <button className={btn}>Import leads</button>
        </form>
      </Card>
      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-4 py-2">Lead</th><th className="px-4 py-2">Company</th><th className="px-4 py-2">Email check</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Next step</th><th className="px-4 py-2" /></tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {leads.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-2">{[l.firstName, l.lastName].filter(Boolean).join(" ")} <span className="text-stone-500">{l.email}</span></td>
                <td className="px-4 py-2 text-stone-600">{l.company}</td>
                <td className="px-4 py-2" title={l.emailCheckDetail ?? ""}><Badge tone={l.emailCheck === "valid" ? "green" : l.emailCheck === "unverified" ? "gray" : "red"}>{l.emailCheck}</Badge></td>
                <td className="px-4 py-2"><Badge tone={l.status === "replied" ? "green" : ["bounced", "failed"].includes(l.status) ? "red" : "gray"}>{l.status}</Badge></td>
                <td className="px-4 py-2 text-stone-500">{["queued", "active"].includes(l.status) ? `Step ${l.nextStep + 1}${l.nextAt ? `, ${l.nextAt.toLocaleString("en-GB", { timeZone: "Europe/Oslo", dateStyle: "short", timeStyle: "short" })}` : ""}` : ""}</td>
                <td className="px-4 py-2 text-right">{["queued", "active"].includes(l.status) && (
                  <form action={pauseLead}><input type="hidden" name="id" value={l.id} /><button className="text-xs text-stone-500 hover:text-stone-900">Pause</button></form>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
