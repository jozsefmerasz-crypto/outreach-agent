import { desc } from "drizzle-orm";
import { db, runs } from "@/lib/db";
import { PageHeader, StatusBadge, Empty } from "@/components/ui";

export default async function ActivityPage() {
  const rows = await db.select().from(runs).orderBy(desc(runs.startedAt)).limit(200);
  return (
    <>
      <PageHeader title="Activity" subtitle="Everything the agent did, newest first." />
      {rows.length === 0 ? <Empty>No activity yet.</Empty> : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Step</th><th className="px-4 py-2">Result</th><th className="px-4 py-2">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-stone-500">{new Date(r.startedAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" })}</td>
                  <td className="px-4 py-2.5 capitalize">{r.kind}</td>
                  <td className="px-4 py-2.5 text-stone-700">{r.summary}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
