import { and, count, desc, eq, gte } from "drizzle-orm";
import { db, projects, runs } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { findContacts } from "./contacts";
import { enrichStep } from "./enrich";
import { draftStep } from "./draft";
import { withRun } from "./runs";

/**
 * One scheduled tick: research contacts for the best new projects,
 * move email lookups forward, and write drafts. Bounded so it fits in one function run.
 */
export async function tick(opts: { force?: boolean; budgetMs?: number } = {}) {
  const started = Date.now();
  const budget = opts.budgetMs ?? 10 * 60_000;
  const left = () => budget - (Date.now() - started);
  const s = await getSettings();
  const log: string[] = [];

  if (!s.autopilot && !opts.force) return { summary: "Autopilot is off", log };

  // Cost control: only the best projects, and a daily cap on research runs.
  const midnight = new Date(); midnight.setUTCHours(0, 0, 0, 0);
  const [{ n: doneToday }] = await db.select({ n: count() }).from(runs).where(and(eq(runs.kind, "contacts"), gte(runs.startedAt, midnight)));
  const room = Math.max(0, Math.min(2, s.maxResearchPerDay - doneToday));
  const next = room === 0 ? [] : await db.select({ id: projects.id }).from(projects)
    .where(and(eq(projects.status, "new"), gte(projects.relevance, s.minRelevanceForResearch)))
    .orderBy(desc(projects.relevance), desc(projects.createdAt)).limit(room);
  if (room === 0) log.push(`daily research limit reached (${s.maxResearchPerDay})`);
  for (const p of next) {
    if (left() < 4 * 60_000) break;
    try { await findContacts(p.id); log.push(`contacts for project ${p.id}`); }
    catch (e) { log.push(`contacts for project ${p.id} failed: ${e instanceof Error ? e.message : e}`); }
  }

  const e = await enrichStep();
  if (e.started || e.found || e.notFound || e.failed) log.push(`emails: ${e.started} started, ${e.found} found, ${e.notFound} not found, ${e.failed} failed`);

  if (left() > 90_000) {
    const d = await withRun("draft", async () => {
      const r = await draftStep(left() > 5 * 60_000 ? 8 : 3);
      return { summary: `${r.made} drafts written${r.dupes ? `, ${r.dupes} skipped as already contacted` : ""}`, ...r };
    });
    if (d.made || d.dupes) log.push(d.summary);
  }
  return { summary: log.join("; ") || "Nothing to do", log };
}
