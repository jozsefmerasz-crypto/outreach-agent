import { eq } from "drizzle-orm";
import { db, runs } from "@/lib/db";

/** Record an agent step in the activity log. fn returns a one-line summary. */
export async function withRun<T extends { summary: string; detail?: unknown }>(kind: string, fn: () => Promise<T>): Promise<T> {
  const [run] = await db.insert(runs).values({ kind }).returning();
  try {
    const result = await fn();
    await db.update(runs).set({ status: "ok", summary: result.summary, detail: result.detail ?? null, finishedAt: new Date() }).where(eq(runs.id, run.id));
    return result;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(runs).set({ status: "error", summary: message.slice(0, 1000), finishedAt: new Date() }).where(eq(runs.id, run.id));
    throw e;
  }
}

export function dedupeKey(developer: string, name: string) {
  const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\b(properties|property|developments?|group|real estate|llc|inc|pjsc|company|co)\b/g, "").replace(/\s+/g, " ").trim();
  return `${norm(developer)}::${norm(name)}`;
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}
