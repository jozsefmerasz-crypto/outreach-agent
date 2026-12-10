import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, contacts, projects, drafts } from "@/lib/db";
import { PageHeader, StatusBadge, Empty, ExternalLink } from "@/components/ui";

export default async function ContactsPage() {
  const rows = await db.select({ c: contacts, p: projects, d: drafts }).from(contacts)
    .innerJoin(projects, eq(contacts.projectId, projects.id))
    .leftJoin(drafts, eq(drafts.contactId, contacts.id))
    .orderBy(desc(contacts.createdAt)).limit(500);
  return (
    <>
      <PageHeader title="Contacts" subtitle="Marketing and design leads the agent found, with their email lookup status." />
      {rows.length === 0 ? <Empty>No contacts yet.</Empty> : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-2">Person</th><th className="px-4 py-2">Company</th><th className="px-4 py-2">Project</th><th className="px-4 py-2">Email</th><th className="px-4 py-2">LinkedIn</th><th className="px-4 py-2">Outreach</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map(({ c, p, d }) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5"><div className="font-medium">{c.fullName}</div><div className="text-xs text-stone-500">{c.title}</div></td>
                  <td className="px-4 py-2.5 text-stone-600">{c.company}</td>
                  <td className="px-4 py-2.5"><Link className="hover:underline" href={`/projects/${p.id}`}>{p.name}</Link></td>
                  <td className="px-4 py-2.5">{c.email ? <span className="break-all">{c.email}</span> : <StatusBadge status={c.enrichStatus} />}</td>
                  <td className="px-4 py-2.5"><ExternalLink href={c.linkedinUrl}>Profile</ExternalLink></td>
                  <td className="px-4 py-2.5">{d ? <StatusBadge status={d.status} /> : <span className="text-xs text-stone-400">{c.enrichError ?? "—"}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
