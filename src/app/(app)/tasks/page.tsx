import { asc, eq } from "drizzle-orm";
import { db, tasks, campaignLeads, campaigns } from "@/lib/db";
import { PageHeader, Empty, Badge, Card } from "@/components/ui";
import { finishTask } from "../sequences/actions";

const LABEL: Record<string, string> = {
  linkedin_visit: "Visit profile", linkedin_invite: "Send invite with note", linkedin_message: "Send message", manual: "Task",
};

/** LinkedIn steps are done by a person: open the profile, paste the ready text, press Done. */
export default async function TasksPage() {
  const rows = await db.select({ t: tasks, l: campaignLeads, c: campaigns }).from(tasks)
    .innerJoin(campaignLeads, eq(campaignLeads.id, tasks.campaignLeadId))
    .innerJoin(campaigns, eq(campaigns.id, campaignLeads.campaignId))
    .where(eq(tasks.status, "open")).orderBy(asc(tasks.dueAt)).limit(200);
  return (
    <>
      <PageHeader title="LinkedIn tasks" subtitle="LinkedIn steps from your campaigns. Open the profile, paste the text, then press Done so the sequence moves on." />
      {!rows.length ? <Empty>Nothing to do right now.</Empty> : (
        <div className="flex flex-col gap-3">
          {rows.map(({ t, l, c }) => (
            <Card key={t.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone="violet">{LABEL[t.kind] ?? t.kind}</Badge>
                    <span className="font-medium">{[l.firstName, l.lastName].filter(Boolean).join(" ") || l.email}</span>
                    <span className="text-stone-500">{l.company}</span>
                    <span className="text-xs text-stone-400">· {c.name}{t.owner ? ` · from ${t.owner}` : ""}</span>
                  </div>
                  {t.body && <pre className="mt-2 whitespace-pre-wrap rounded bg-stone-50 p-3 font-sans text-sm text-stone-800">{t.body}</pre>}
                  {t.kind === "linkedin_invite" && t.body && t.body.length > 300 && <p className="mt-1 text-xs text-red-700">Invite notes are limited to 300 characters ({t.body.length} now).</p>}
                </div>
                <div className="flex flex-col gap-2">
                  {l.linkedinUrl && <a href={l.linkedinUrl} target="_blank" rel="noreferrer" className="rounded-md border border-stone-300 px-3 py-1.5 text-center text-sm">Open profile</a>}
                  <form action={finishTask} className="flex gap-2">
                    <input type="hidden" name="id" value={t.id} />
                    <button name="outcome" value="done" className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white">Done</button>
                    <button name="outcome" value="skipped" className="rounded-md border border-stone-300 px-3 py-1.5 text-sm">Skip</button>
                  </form>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
