import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, projects, contacts, drafts } from "@/lib/db";
import { PageHeader, Card, StatusBadge, BrandBadge, ExternalLink, Empty, Badge } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { researchProject, setProjectStatus, setProjectBrand, draftContact, retryEmail, deleteContact } from "../../actions";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const p = await db.query.projects.findFirst({ where: eq(projects.id, id) });
  if (!p) notFound();
  const people = await db.select({ c: contacts, d: drafts }).from(contacts).leftJoin(drafts, eq(drafts.contactId, contacts.id)).where(eq(contacts.projectId, id));

  return (
    <>
      <PageHeader title={p.name} subtitle={`${p.developer} · ${[p.city, p.country].filter(Boolean).join(", ")}`}>
        <ActionButton action={researchProject.bind(null, id)} label={people.length ? "Find more contacts" : "Find contacts"} busyLabel="Researching… (1-3 min)" />
        {p.status === "skipped"
          ? <ActionButton action={setProjectStatus.bind(null, id, "new")} label="Un-skip" variant="secondary" />
          : <ActionButton action={setProjectStatus.bind(null, id, "skipped")} label="Skip project" variant="secondary" />}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap gap-2"><StatusBadge status={p.status} /><Badge>{p.projectType}</Badge><Badge>Score {p.relevance}/10</Badge>{p.announcedOn && <Badge>Announced {p.announcedOn}</Badge>}</div>
          <p className="mt-3 leading-relaxed text-stone-700">{p.summary}</p>
          {p.fitReason && <p className="mt-3 text-sm text-stone-500"><span className="font-medium text-stone-700">Why it fits: </span>{p.fitReason}</p>}
          <div className="mt-3 text-sm"><ExternalLink href={p.sourceUrl}>{p.sourceTitle || "Source article"}</ExternalLink></div>
          {p.error && <p className="mt-3 text-sm text-red-600">{p.error}</p>}
        </Card>
        <Card>
          <div className="text-sm text-stone-500">Pitch as</div>
          <div className="mt-1"><BrandBadge brand={p.recommendedBrand} /></div>
          <div className="mt-3 flex gap-2">
            <ActionButton action={setProjectBrand.bind(null, id, "arqsix")} label="arqsix" variant="secondary" />
            <ActionButton action={setProjectBrand.bind(null, id, "dotperspective")} label="dotperspective" variant="secondary" />
          </div>
          <div className="mt-4 text-sm text-stone-500">Developer site</div>
          <div className="text-sm">{p.developerDomain ? <ExternalLink href={`https://${p.developerDomain}`}>{p.developerDomain}</ExternalLink> : "unknown"}</div>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 font-medium">Contacts</h2>
      {people.length === 0 ? <Empty>No contacts yet. The agent researches new projects automatically, or press “Find contacts”.</Empty> : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-2">Person</th><th className="px-4 py-2">Email</th><th className="px-4 py-2">Links</th><th className="px-4 py-2">Draft</th><th className="px-4 py-2"></th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {people.map(({ c, d }) => (
                <tr key={c.id} className="align-top">
                  <td className="px-4 py-3"><div className="font-medium">{c.fullName}</div><div className="text-xs text-stone-500">{c.title}</div><div className="text-xs text-stone-400">confidence: {c.confidence}</div></td>
                  <td className="px-4 py-3">{c.email ? <span className="break-all">{c.email}</span> : <StatusBadge status={c.enrichStatus} />}{c.enrichError && <div className="mt-1 text-xs text-stone-500">{c.enrichError}</div>}</td>
                  <td className="space-x-2 px-4 py-3"><ExternalLink href={c.linkedinUrl}>LinkedIn</ExternalLink><ExternalLink href={c.sourceUrl}>Source</ExternalLink></td>
                  <td className="px-4 py-3">{d ? <StatusBadge status={d.status} /> : <span className="text-xs text-stone-400">none</span>}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      {(!d || d.status === "pending") && <ActionButton action={draftContact.bind(null, c.id, undefined, undefined)} label={d ? "Redraft" : "Draft now"} busyLabel="Writing…" variant="secondary" />}
                      {!c.email && ["not_found", "failed", "skipped"].includes(c.enrichStatus) && <ActionButton action={retryEmail.bind(null, c.id)} label="Retry email" variant="secondary" />}
                      <ActionButton action={deleteContact.bind(null, c.id)} label="Remove" variant="danger" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
