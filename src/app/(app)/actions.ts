"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, drafts, projects, developers, contacts, replies } from "@/lib/db";
import { syncReplies, snapshotMailboxes } from "@/lib/agent/monitor";
import { discoverProjects } from "@/lib/agent/discover";
import { findContacts } from "@/lib/agent/contacts";
import { draftForContact } from "@/lib/agent/draft";
import { pushDraft } from "@/lib/agent/push";
import { tick } from "@/lib/agent/pipeline";
import { requeue } from "@/lib/agent/enrich";
import { getSettings, saveSettings, SEED_DEVELOPERS, type BrandKey } from "@/lib/settings";
import { SESSION_COOKIE } from "@/lib/auth";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
export type ActionResult = { ok: boolean; message: string };

export async function runDiscovery(): Promise<ActionResult> {
  try {
    const r = await discoverProjects();
    revalidatePath("/", "layout");
    return { ok: true, message: r.summary };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

export async function runTick(): Promise<ActionResult> {
  try {
    const r = await tick({ force: true, budgetMs: 10 * 60_000 });
    revalidatePath("/", "layout");
    return { ok: true, message: r.summary };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

export async function researchProject(projectId: number): Promise<ActionResult> {
  try {
    const r = await findContacts(projectId);
    revalidatePath(`/projects/${projectId}`);
    return { ok: true, message: r.summary };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

export async function setProjectStatus(projectId: number, status: "new" | "skipped") {
  await db.update(projects).set({ status, updatedAt: new Date() }).where(eq(projects.id, projectId));
  revalidatePath("/", "layout");
}

export async function setProjectBrand(projectId: number, brand: BrandKey) {
  await db.update(projects).set({ recommendedBrand: brand, updatedAt: new Date() }).where(eq(projects.id, projectId));
  revalidatePath(`/projects/${projectId}`);
}

export async function draftContact(contactId: number, brand?: BrandKey, instructions?: string): Promise<ActionResult> {
  try {
    await draftForContact(contactId, brand, instructions);
    revalidatePath("/", "layout");
    return { ok: true, message: "Draft ready" };
  } catch (e) { return { ok: false, message: msg(e) }; }
}

export async function retryEmail(contactId: number) {
  await requeue([contactId]);
  revalidatePath("/", "layout");
}

export async function saveDraft(draftId: number, data: { subject: string; body: string; linkedinNote: string; brand: BrandKey }) {
  await db.update(drafts).set({
    subject: data.subject.trim(), body: data.body.trim(), linkedinNote: data.linkedinNote.trim().slice(0, 300), brand: data.brand,
  }).where(eq(drafts.id, draftId));
  revalidatePath("/drafts");
}

export async function approveDraft(draftId: number, data: { subject: string; body: string; linkedinNote: string; brand: BrandKey }): Promise<ActionResult> {
  await saveDraft(draftId, data);
  const brand = (await getSettings()).brands[data.brand];
  if (!brand?.lemlistCampaignId && !brand?.ownCampaignId) return { ok: false, message: `Choose a campaign for ${brand?.name ?? data.brand} in Settings first. Your edits are saved.` };
  await db.update(drafts).set({ status: "approved", decidedAt: new Date() }).where(eq(drafts.id, draftId));
  try {
    const r = await pushDraft(draftId);
    revalidatePath("/", "layout");
    return { ok: true, message: r.summary };
  } catch (e) {
    revalidatePath("/", "layout");
    return { ok: false, message: msg(e) };
  }
}

export async function rejectDraft(draftId: number) {
  await db.update(drafts).set({ status: "rejected", decidedAt: new Date() }).where(eq(drafts.id, draftId));
  revalidatePath("/", "layout");
}

export async function reopenDraft(draftId: number) {
  await db.update(drafts).set({ status: "pending", decidedAt: null, error: null }).where(eq(drafts.id, draftId));
  revalidatePath("/", "layout");
}

export async function addDeveloper(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  await db.insert(developers).values({
    name,
    website: String(formData.get("website") ?? "").trim() || null,
    hq: String(formData.get("hq") ?? "").trim() || null,
  }).onConflictDoNothing();
  revalidatePath("/watchlist");
}

export async function toggleDeveloper(id: number, active: boolean) {
  await db.update(developers).set({ active }).where(eq(developers.id, id));
  revalidatePath("/watchlist");
}

export async function removeDeveloper(id: number) {
  await db.delete(developers).where(eq(developers.id, id));
  revalidatePath("/watchlist");
}

export async function seedDevelopers() {
  await db.insert(developers).values(SEED_DEVELOPERS.map((d) => ({ name: d.name, website: d.website ?? null, hq: d.hq ?? null }))).onConflictDoNothing();
  revalidatePath("/watchlist");
}

export async function updateSettings(formData: FormData) {
  const s = await getSettings();
  const lines = (k: string) => String(formData.get(k) ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  for (const key of ["arqsix", "dotperspective"] as const) {
    const b = s.brands[key];
    for (const f of ["name", "website", "pitch", "proof", "senderName", "signature", "lemlistCampaignId", "ownCampaignId"] as const) {
      const v = formData.get(`${key}.${f}`);
      if (v !== null) b[f] = String(v).trim();
    }
  }
  s.regions = lines("regions");
  s.targetRoles = lines("targetRoles");
  s.lookbackDays = clamp(Number(formData.get("lookbackDays")), 1, 30, 7);
  s.maxProjectsPerRun = clamp(Number(formData.get("maxProjectsPerRun")), 1, 30, 12);
  s.maxContactsPerProject = clamp(Number(formData.get("maxContactsPerProject")), 1, 5, 3);
  s.minRelevanceForResearch = clamp(Number(formData.get("minRelevanceForResearch")), 1, 10, 7);
  s.maxResearchPerDay = clamp(Number(formData.get("maxResearchPerDay")), 1, 50, 5);
  s.autopilot = formData.get("autopilot") === "on";
  await saveSettings(s);
  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}

function clamp(n: number, lo: number, hi: number, d: number) {
  return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
}

export async function deleteContact(contactId: number) {
  await db.delete(contacts).where(eq(contacts.id, contactId));
  revalidatePath("/", "layout");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

// ---------- Monitoring ----------

export async function refreshReplies(): Promise<ActionResult> {
  try { const r = await syncReplies(); revalidatePath("/", "layout"); return { ok: true, message: r.summary }; }
  catch (e) { return { ok: false, message: msg(e) }; }
}

export async function refreshMailboxes(): Promise<ActionResult> {
  try { const r = await snapshotMailboxes(); revalidatePath("/mailboxes"); return { ok: true, message: r.summary }; }
  catch (e) { return { ok: false, message: msg(e) }; }
}

export async function markReplyRead(id: number, read = true) {
  await db.update(replies).set({ read }).where(eq(replies.id, id));
  revalidatePath("/", "layout");
}

export async function retryForward(id: number) {
  await db.update(replies).set({ forwardStatus: "pending", forwardError: null }).where(eq(replies.id, id));
  const r = await syncReplies().catch((e) => ({ summary: msg(e) }));
  revalidatePath("/inbox");
  return { ok: true, message: r.summary };
}

export async function updateForwarding(formData: FormData) {
  const s = await getSettings();
  s.forwarding.enabled = formData.get("fwd.enabled") === "on";
  s.forwarding.arqsixDomain = String(formData.get("fwd.arqsixDomain") ?? s.forwarding.arqsixDomain).trim();
  s.forwarding.dotperspectiveDomain = String(formData.get("fwd.dotperspectiveDomain") ?? s.forwarding.dotperspectiveDomain).trim();
  s.forwarding.dotperspectiveDomainHints = String(formData.get("fwd.hints") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  s.forwarding.people = String(formData.get("fwd.people") ?? "").split("\n").map((line) => {
    const [target, aliases = ""] = line.split(":");
    return { target: target.trim(), aliases: [target.trim(), ...aliases.split(",").map((a) => a.trim())].filter(Boolean) };
  }).filter((p) => p.target);
  await saveSettings(s);
  revalidatePath("/settings");
  redirect("/settings?saved=1");
}
