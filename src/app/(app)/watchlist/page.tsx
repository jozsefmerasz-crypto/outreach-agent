import { asc } from "drizzle-orm";
import { db, developers } from "@/lib/db";
import { PageHeader, Card, Empty, Badge } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { addDeveloper, toggleDeveloper, removeDeveloper, seedDevelopers } from "../actions";

export default async function WatchlistPage() {
  const rows = await db.select().from(developers).orderBy(asc(developers.name));
  return (
    <>
      <PageHeader title="Watchlist" subtitle="Developers the agent always checks for new projects, anywhere in the world, on top of the regions in Settings." />
      <Card className="mb-6">
        <form action={addDeveloper} className="flex flex-wrap gap-2">
          <input name="name" required placeholder="Developer name" className="flex-1 rounded-md border border-stone-300 px-3 py-1.5 text-sm" />
          <input name="website" placeholder="website.com" className="w-44 rounded-md border border-stone-300 px-3 py-1.5 text-sm" />
          <input name="hq" placeholder="HQ city" className="w-36 rounded-md border border-stone-300 px-3 py-1.5 text-sm" />
          <button className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700">Add</button>
        </form>
      </Card>
      {rows.length === 0 ? (
        <Empty>
          <p>No developers yet.</p>
          <div className="mt-3 flex justify-center"><ActionButton action={seedDevelopers} label="Add suggested list (Emaar, Eagle Hills, Aldar, ROSHN, Related…)" /></div>
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-stone-100">
              {rows.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2.5 font-medium">{d.name}</td>
                  <td className="px-4 py-2.5 text-stone-500">{d.website}</td>
                  <td className="px-4 py-2.5 text-stone-500">{d.hq}</td>
                  <td className="px-4 py-2.5">{d.active ? <Badge tone="green">Watching</Badge> : <Badge>Paused</Badge>}</td>
                  <td className="px-4 py-2.5"><div className="flex justify-end gap-2">
                    <ActionButton action={toggleDeveloper.bind(null, d.id, !d.active)} label={d.active ? "Pause" : "Resume"} variant="secondary" />
                    <ActionButton action={removeDeveloper.bind(null, d.id)} label="Remove" variant="danger" />
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
