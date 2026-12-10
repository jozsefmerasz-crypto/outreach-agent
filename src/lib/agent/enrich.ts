import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, contacts } from "@/lib/db";
import { startFindEmail, getEnrichment, LemlistError } from "@/lib/lemlist";

/** Start Lemlist email lookups for new contacts and collect finished ones. */
export async function enrichStep(limits = { start: 10, poll: 25 }) {
  let started = 0, found = 0, notFound = 0, failed = 0;
  if (!process.env.LEMLIST_API_KEY) return { started, found, notFound, failed, skipped: "LEMLIST_API_KEY not set" };

  const pending = await db.select().from(contacts).where(eq(contacts.enrichStatus, "pending")).limit(limits.start);
  for (const c of pending) {
    if (!c.firstName || !c.lastName || !(c.companyDomain || c.company)) {
      await db.update(contacts).set({ enrichStatus: "not_found", enrichError: "Missing name or company" }).where(eq(contacts.id, c.id));
      notFound++;
      continue;
    }
    try {
      const id = await startFindEmail({ firstName: c.firstName, lastName: c.lastName, companyDomain: c.companyDomain, companyName: c.company, linkedinUrl: c.linkedinUrl, jobTitle: c.title });
      await db.update(contacts).set({ enrichStatus: "enriching", enrichmentId: id }).where(eq(contacts.id, c.id));
      started++;
    } catch (e) {
      // Out of credits or Lemlist paused: leave pending and stop for this tick.
      if (e instanceof LemlistError && (e.status === 402 || e.status === 403 || e.status === 503 || e.status === 429)) {
        await db.update(contacts).set({ enrichError: e.message }).where(eq(contacts.id, c.id));
        break;
      }
      await db.update(contacts).set({ enrichStatus: "failed", enrichError: e instanceof Error ? e.message : String(e) }).where(eq(contacts.id, c.id));
      failed++;
    }
  }

  const running = await db.select().from(contacts).where(eq(contacts.enrichStatus, "enriching")).limit(limits.poll);
  for (const c of running) {
    if (!c.enrichmentId) continue;
    const r = await getEnrichment(c.enrichmentId);
    if (r.enrichmentStatus === "in-progress") continue;
    const email = r.data?.email;
    if (r.enrichmentStatus === "done" && email?.email && !email.notFound) {
      await db.update(contacts).set({ enrichStatus: "found", email: email.email, emailStatus: email.status ?? null }).where(eq(contacts.id, c.id));
      found++;
    } else if (r.enrichmentStatus === "done") {
      await db.update(contacts).set({ enrichStatus: "not_found" }).where(eq(contacts.id, c.id));
      notFound++;
    } else {
      await db.update(contacts).set({ enrichStatus: "failed", enrichError: r.reason ?? r.enrichmentStatus }).where(eq(contacts.id, c.id));
      failed++;
    }
  }
  return { started, found, notFound, failed };
}

/** Re-queue contacts (e.g. after adding the Lemlist key). */
export async function requeue(ids: number[]) {
  if (!ids.length) return;
  await db.update(contacts).set({ enrichStatus: "pending", enrichError: null, enrichmentId: null })
    .where(and(inArray(contacts.id, ids), isNull(contacts.email)));
}
