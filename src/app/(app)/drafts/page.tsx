import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { db, drafts, contacts, projects } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { PageHeader, Empty } from "@/components/ui";
import { DraftCard } from "@/components/draft-card";

const TABS = [
  { key: "pending", label: "Awaiting approval", statuses: ["pending", "push_failed"] },
  { key: "pushed", label: "Sent to Lemlist", statuses: ["pushed", "approved"] },
  { key: "rejected", label: "Rejected", statuses: ["rejected"] },
] as const;

export default async function DraftsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "pending" } = await searchParams;
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const s = await getSettings();
  const rows = await db.select({ d: drafts, c: contacts, p: projects }).from(drafts)
    .innerJoin(contacts, eq(drafts.contactId, contacts.id))
    .innerJoin(projects, eq(drafts.projectId, projects.id))
    .where(inArray(drafts.status, [...current.statuses]))
    .orderBy(desc(projects.relevance), desc(drafts.createdAt))
    .limit(100);

  return (
    <>
      <PageHeader title="Approvals" subtitle="Nothing is sent until you approve it. Approving adds the person to the brand's Lemlist campaign with this exact email and LinkedIn note." />
      <div className="mb-5 flex gap-1 border-b border-stone-200 text-sm">
        {TABS.map((t) => (
          <Link key={t.key} href={`/drafts?tab=${t.key}`}
            className={`-mb-px border-b-2 px-3 py-2 ${t.key === current.key ? "border-stone-900 font-medium text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? <Empty>{current.key === "pending" ? "No drafts waiting. The agent writes new ones as it finds contacts." : "Nothing here yet."}</Empty> : (
        <div className="space-y-5">
          {rows.map(({ d, c, p }) => (
            <DraftCard key={d.id} draft={d} contact={c} project={p}
              brands={Object.values(s.brands).map((b) => ({ key: b.key, name: b.name, signature: b.signature, hasCampaign: !!b.lemlistCampaignId }))} />
          ))}
        </div>
      )}
    </>
  );
}
