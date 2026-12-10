import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db, projects, contacts } from "@/lib/db";
import { PageHeader, StatusBadge, BrandBadge, Empty, ago } from "@/components/ui";

const FILTERS = [
  ["all", "All"], ["new", "New"], ["contacts_found", "Contacts found"], ["no_contacts", "No contacts"], ["skipped", "Skipped"], ["error", "Errors"],
] as const;

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "all" } = await searchParams;
  const rows = await db.select({
    p: projects,
    nContacts: sql<number>`(select count(*)::int from ${contacts} where ${contacts.projectId} = ${projects.id})`,
  }).from(projects)
    .where(status === "all" ? undefined : eq(projects.status, status))
    .orderBy(desc(projects.createdAt)).limit(300);

  return (
    <>
      <PageHeader title="Projects" subtitle="New developments the agent found, newest first." />
      <div className="mb-4 flex flex-wrap gap-1 text-sm">
        {FILTERS.map(([k, l]) => (
          <Link key={k} href={`/projects?status=${k}`} className={`rounded-full px-3 py-1 ${status === k ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50"}`}>{l}</Link>
        ))}
      </div>
      {rows.length === 0 ? <Empty>No projects here.</Empty> : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-2">Project</th><th className="px-4 py-2">Location</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Fit</th><th className="px-4 py-2 text-right">Score</th><th className="px-4 py-2">Contacts</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Found</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map(({ p, nContacts }) => (
                <tr key={p.id} className="hover:bg-stone-50">
                  <td className="px-4 py-2.5"><Link href={`/projects/${p.id}`} className="font-medium text-stone-900 hover:underline">{p.name}</Link><div className="text-xs text-stone-500">{p.developer}</div></td>
                  <td className="px-4 py-2.5 text-stone-600">{[p.city, p.country].filter(Boolean).join(", ")}</td>
                  <td className="px-4 py-2.5 capitalize text-stone-600">{p.projectType}</td>
                  <td className="px-4 py-2.5"><BrandBadge brand={p.recommendedBrand} /></td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{p.relevance}</td>
                  <td className="px-4 py-2.5 tabular-nums">{nContacts}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={p.status} /></td>
                  <td className="px-4 py-2.5 text-xs text-stone-500">{ago(p.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
