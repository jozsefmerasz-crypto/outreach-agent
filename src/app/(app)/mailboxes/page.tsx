import { latestSnapshots, type MailboxHealth } from "@/lib/agent/monitor";
import { PageHeader, Empty, Badge, ago, Stat } from "@/components/ui";
import { ActionButton } from "@/components/action-button";
import { refreshMailboxes } from "../actions";

function group(m: MailboxHealth) {
  const [local, domain] = m.email.toLowerCase().split("@");
  if (domain === "arqsix.com" || domain === "dotperspective.com") return "Original inboxes";
  if (["joseph.m", "jozsef.m", "remi.j"].includes(local)) return "New sending domains (warming)";
  return "Backup sending domains";
}

export default async function MailboxesPage() {
  const [now, prev] = await latestSnapshots(2);
  const boxes = (now?.data as MailboxHealth[] | undefined) ?? [];
  const before = new Map(((prev?.data as MailboxHealth[] | undefined) ?? []).map((m) => [m.email, m]));
  const groups = new Map<string, MailboxHealth[]>();
  for (const m of boxes) groups.set(group(m), [...(groups.get(group(m)) ?? []), m]);
  const problems = boxes.filter((m) => m.status !== "CONNECTED" || m.incidents.length > 0);

  return (
    <>
      <PageHeader title="Mailboxes" subtitle={now ? `Health of every Lemlist mailbox. Checked ${ago(now.takenAt)}, refreshed hourly.` : "Health of every Lemlist mailbox, refreshed hourly."}>
        <ActionButton action={refreshMailboxes} label="Check now" busyLabel="Checking… (about 30 s)" variant="secondary" />
      </PageHeader>
      {!now ? <Empty>No check yet. Press “Check now” once the Lemlist key is set.</Empty> : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Mailboxes" value={boxes.length} />
            <Stat label="Need attention" value={problems.length} />
            <Stat label="Warm-up on" value={boxes.filter((m) => m.warmupActive).length} />
            <Stat label="Average score" value={Math.round(avg(boxes.map((m) => m.score)) ?? 0)} />
          </div>
          {[...groups.entries()].map(([g, list]) => (
            <div key={g} className="mb-8">
              <h2 className="mb-2 font-medium">{g} <span className="text-sm font-normal text-stone-400">({list.length})</span></h2>
              <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                <table className="w-full text-sm">
                  <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
                    <tr><th className="px-4 py-2">Mailbox</th><th className="px-4 py-2">Owner</th><th className="px-4 py-2">Connection</th><th className="px-4 py-2">Warm-up</th><th className="px-4 py-2 text-right">Score</th><th className="px-4 py-2 text-right">Cold limit</th><th className="px-4 py-2">Alerts</th></tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {list.map((m) => {
                      const p = before.get(m.email);
                      const delta = m.score != null && p?.score != null ? m.score - p.score : 0;
                      return (
                        <tr key={m.id} className={m.status !== "CONNECTED" || m.incidents.length ? "bg-red-50/40" : ""}>
                          <td className="px-4 py-2.5 font-medium">{m.email}</td>
                          <td className="px-4 py-2.5 text-stone-600">{m.owner}</td>
                          <td className="px-4 py-2.5"><Badge tone={m.status === "CONNECTED" ? "green" : "red"}>{(m.status ?? "unknown").toLowerCase()}</Badge></td>
                          <td className="px-4 py-2.5">{m.warmupActive ? <Badge tone="green">on</Badge> : <Badge>off</Badge>}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            <span className={m.score == null ? "text-stone-400" : m.score >= 90 ? "text-emerald-700" : m.score >= 80 ? "text-stone-900" : "text-amber-700"}>{m.score ?? "–"}</span>
                            {delta !== 0 && <span className={`ml-1 text-xs ${delta > 0 ? "text-emerald-600" : "text-red-600"}`}>{delta > 0 ? "+" : ""}{delta}</span>}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{m.coldLimit ?? "–"}</td>
                          <td className="px-4 py-2.5 text-xs text-red-700">{m.incidents.map((x) => x.message || x.type).join("; ")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          <p className="text-xs text-stone-400">Warm-up inbox rate, blacklists and per-day bounce detail aren&apos;t in Lemlist&apos;s public API; the morning report in this project keeps covering those.</p>
        </>
      )}
    </>
  );
}

function avg(xs: (number | undefined)[]) {
  const v = xs.filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
