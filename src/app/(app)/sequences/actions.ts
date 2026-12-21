"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { db, campaigns, campaignSteps, campaignMailboxes, campaignLeads, mailboxes, suppressions } from "@/lib/db";
import { isSuppressed } from "@/lib/sending/schedule";
import { parseLeadCsv } from "@/lib/sending/csv";
import { completeTask } from "@/lib/sending/engine";
import { importLemlistCampaign } from "@/lib/sending/lemlist-import";

const id = (f: FormData, k = "id") => z.coerce.number().int().positive().parse(f.get(k));
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export async function createCampaign(f: FormData) {
  const name = str(f, "name") || "Untitled campaign";
  const [c] = await db.insert(campaigns).values({ name, brand: str(f, "brand") || null }).returning();
  redirect(`/sequences/${c.id}`);
}

export async function updateCampaign(f: FormData) {
  const cid = id(f);
  const tz = str(f, "timezone");
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { throw new Error(`Unknown time zone ${tz}`); }
  await db.update(campaigns).set({
    name: str(f, "name"),
    timezone: tz,
    windowStart: hhmm.parse(str(f, "windowStart")),
    windowEnd: hhmm.parse(str(f, "windowEnd")),
    sendDays: f.getAll("sendDays").map(Number).filter((d) => d >= 0 && d <= 6),
    stopOnReply: f.get("stopOnReply") === "on",
  }).where(eq(campaigns.id, cid));
  revalidatePath(`/sequences/${cid}`);
}

export async function setCampaignStatus(f: FormData) {
  const cid = id(f);
  const status = z.enum(["active", "paused", "draft"]).parse(str(f, "status"));
  if (status === "active") {
    const [steps, boxes] = await Promise.all([
      db.select().from(campaignSteps).where(eq(campaignSteps.campaignId, cid)),
      db.select().from(campaignMailboxes).where(eq(campaignMailboxes.campaignId, cid)),
    ]);
    if (!steps.some((s) => s.kind === "email")) throw new Error("Add at least one email step first.");
    const firstEmail = steps.filter((s) => s.kind === "email").sort((a, b) => a.position - b.position)[0];
    if (!firstEmail.subject) throw new Error("The first email step needs a subject.");
    if (!boxes.length) throw new Error("Choose at least one sending mailbox first.");
  }
  await db.update(campaigns).set({ status }).where(eq(campaigns.id, cid));
  revalidatePath(`/sequences/${cid}`);
  revalidatePath("/sequences");
}

export async function addStep(f: FormData) {
  const cid = id(f, "campaignId");
  const [{ m }] = await db.select({ m: max(campaignSteps.position) }).from(campaignSteps).where(eq(campaignSteps.campaignId, cid));
  await db.insert(campaignSteps).values({
    campaignId: cid,
    position: (m ?? -1) + 1,
    kind: z.enum(["email", "linkedin_visit", "linkedin_invite", "linkedin_message", "manual"]).parse(str(f, "kind") || "email"),
    delayDays: m == null ? 0 : z.coerce.number().int().min(0).max(60).parse(f.get("delayDays") || 3),
    subject: str(f, "subject") || null,
    body: str(f, "kind") === "linkedin_visit" ? str(f, "body") : z.string().min(1, "The step needs a body").parse(str(f, "body")),
  });
  revalidatePath(`/sequences/${cid}`);
}

export async function updateStep(f: FormData) {
  const sid = id(f);
  const [s] = await db.update(campaignSteps).set({
    delayDays: z.coerce.number().int().min(0).max(60).parse(f.get("delayDays") || 0),
    subject: str(f, "subject") || null,
    body: z.string().min(1).parse(str(f, "body")),
  }).where(eq(campaignSteps.id, sid)).returning();
  revalidatePath(`/sequences/${s.campaignId}`);
}

export async function deleteStep(f: FormData) {
  const sid = id(f);
  const [s] = await db.delete(campaignSteps).where(eq(campaignSteps.id, sid)).returning();
  revalidatePath(`/sequences/${s.campaignId}`);
}

export async function setCampaignMailboxes(f: FormData) {
  const cid = id(f, "campaignId");
  const ids = f.getAll("mailboxId").map(Number).filter(Boolean);
  await db.delete(campaignMailboxes).where(eq(campaignMailboxes.campaignId, cid));
  if (ids.length) await db.insert(campaignMailboxes).values(ids.map((mailboxId) => ({ campaignId: cid, mailboxId })));
  revalidatePath(`/sequences/${cid}`);
}

export async function importLeads(f: FormData) {
  const cid = id(f, "campaignId");
  const { leads, errors } = parseLeadCsv(str(f, "csv"));
  const supp = new Set((await db.select({ v: suppressions.value }).from(suppressions)).map((r) => r.v));
  const ok = leads.filter((l) => !isSuppressed(l.email, supp));
  if (ok.length) {
    await db.insert(campaignLeads).values(ok.map((l) => ({
      campaignId: cid, email: l.email, firstName: l.firstName, lastName: l.lastName, company: l.company,
      timezone: l.timezone, variables: l.variables, sourceUrl: l.sourceUrl, linkedinUrl: l.linkedinUrl,
      // Addresses already verified elsewhere can be marked with an emailStatus column (valid/deliverable).
      emailCheck: l.verified ? "valid" : "unverified", emailCheckDetail: l.verified ? "imported as verified" : null,
    }))).onConflictDoNothing();
  }
  revalidatePath(`/sequences/${cid}`);
  redirect(`/sequences/${cid}?msg=${encodeURIComponent(`Imported ${ok.length} leads. ${leads.length - ok.length} on the suppression list. ${errors.length ? `${errors.length} rows skipped: ${errors.slice(0, 3).join("; ")}` : ""}`)}`);
}

export async function pauseLead(f: FormData) {
  const lid = id(f);
  const [l] = await db.update(campaignLeads).set({ status: "paused" })
    .where(and(eq(campaignLeads.id, lid), inArray(campaignLeads.status, ["queued", "active"]))).returning();
  if (l) revalidatePath(`/sequences/${l.campaignId}`);
}

export async function finishTask(f: FormData) {
  await completeTask(id(f), str(f, "outcome") === "skipped" ? "skipped" : "done");
  revalidatePath("/tasks");
}

export async function updateMailbox(f: FormData) {
  const mid = id(f);
  await db.update(mailboxes).set({
    dailyLimit: z.coerce.number().int().min(1).max(100).parse(f.get("dailyLimit")),
    fromName: z.string().min(1).parse(str(f, "fromName")),
    signatureHtml: str(f, "signatureHtml") || null,
  }).where(eq(mailboxes.id, mid));
  revalidatePath("/senders");
}

export async function setMailboxPaused(f: FormData) {
  const mid = id(f);
  const paused = str(f, "paused") === "1";
  await db.update(mailboxes).set({ status: paused ? "paused" : "connected", statusReason: paused ? "Paused by hand" : null })
    .where(and(eq(mailboxes.id, mid), inArray(mailboxes.status, paused ? ["connected", "error"] : ["paused", "error"])));
  revalidatePath("/senders");
}

export async function importFromLemlist(f: FormData) {
  const lemlistId = z.string().regex(/^cam_\w+$/).parse(str(f, "lemlistCampaignId"));
  const r = await importLemlistCampaign(lemlistId);
  revalidatePath("/sequences");
  redirect(`/sequences/${r.campaignId}?msg=${encodeURIComponent(
    `Imported ${r.steps} steps and ${r.leads} leads from Lemlist (${r.queued} not contacted yet; the rest are marked done so nobody is emailed twice). The campaign is a draft: add mailboxes and press Start. ${r.notes.join(" ")}`,
  )}`);
}
