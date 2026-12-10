import { and, eq, ne, or, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, contacts, drafts, projects } from "@/lib/db";
import { extract } from "@/lib/claude";
import { getSettings, type BrandKey } from "@/lib/settings";
import { projectBrief } from "./contacts";

const DraftSchema = z.object({
  subject: z.string().describe("Short, specific subject line, no clickbait, max 8 words"),
  body: z.string().describe("Email body without greeting line signature block; plain text with blank lines between paragraphs"),
  linkedinNote: z.string().describe("LinkedIn connection note, max 280 characters, no links"),
});

/** Write the email + LinkedIn note for one contact. Replaces an existing pending draft. */
export async function draftForContact(contactId: number, brandOverride?: BrandKey, instructions?: string) {
  const c = await db.query.contacts.findFirst({ where: eq(contacts.id, contactId) });
  if (!c) throw new Error(`Contact ${contactId} not found`);
  const p = await db.query.projects.findFirst({ where: eq(projects.id, c.projectId) });
  if (!p) throw new Error(`Project ${c.projectId} not found`);
  const s = await getSettings();
  const brandKey: BrandKey = brandOverride ?? ((p.recommendedBrand as BrandKey) || "arqsix");
  const brand = s.brands[brandKey];

  const out = await extract({
    schema: DraftSchema,
    effort: "medium",
    system: `You write first-touch B2B outreach for ${brand.name}, from ${brand.senderName}.
About ${brand.name}: ${brand.pitch}
${brand.proof ? "Proof points you may use (only these): " + brand.proof : "Do not cite past clients or numbers; none were provided."}

Rules:
- Open with something specific about the project (its launch, location, scale or design). Show you know it.
- One clear idea of how ${brand.name} helps this project's launch or sales marketing, then a low-friction ask (a short call, or sending a few relevant samples).
- 60 to 110 words in the body. Plain, warm, confident. No hype words, no emojis, no bullet lists, no links.
- Never invent facts about the project or the person. Never say how you found them.
- The body starts after "Hi {firstName}," and ends before the signature; do not include either.
- The LinkedIn note is a short, friendly connection request that references the project; max 280 characters.`,
    prompt: `${projectBrief(p)}
Why it fits: ${p.fitReason ?? ""}

Recipient: ${c.fullName}, ${c.title ?? ""} at ${c.company ?? p.developer}
${instructions ? "\nExtra instructions from the user: " + instructions : ""}`,
  });

  const values = {
    contactId, projectId: p.id, brand: brandKey,
    subject: out.subject.trim(),
    body: out.body.trim(),
    linkedinNote: out.linkedinNote.trim().slice(0, 300),
    status: "pending", error: null, createdAt: new Date(), decidedAt: null,
  };
  const [row] = await db.insert(drafts).values(values)
    .onConflictDoUpdate({ target: drafts.contactId, set: values }).returning();
  return row;
}

/** Draft for contacts whose enrichment finished and who have no draft yet. Skips people already in outreach. */
export async function draftStep(limit = 6) {
  const ready = await db.select({ c: contacts }).from(contacts)
    .leftJoin(drafts, eq(drafts.contactId, contacts.id))
    .where(and(inArray(contacts.enrichStatus, ["found", "not_found"]), isNull(drafts.id)))
    .limit(limit);
  let made = 0, dupes = 0;
  for (const { c } of ready) {
    if (!c.email && !c.linkedinUrl) {
      await db.update(contacts).set({ enrichStatus: "skipped", enrichError: "No email or LinkedIn profile" }).where(eq(contacts.id, c.id));
      continue;
    }
    const dupeConds = [c.email ? eq(contacts.email, c.email) : undefined, c.linkedinUrl ? eq(contacts.linkedinUrl, c.linkedinUrl) : undefined].filter(Boolean);
    const other = await db.select({ id: drafts.id }).from(drafts).innerJoin(contacts, eq(drafts.contactId, contacts.id))
      .where(and(ne(contacts.id, c.id), inArray(drafts.status, ["pending", "approved", "pushed"]), or(...dupeConds))).limit(1);
    if (other.length) {
      await db.update(contacts).set({ enrichStatus: "skipped", enrichError: "Already has a draft or is in outreach for another project" }).where(eq(contacts.id, c.id));
      dupes++;
      continue;
    }
    await draftForContact(c.id);
    made++;
  }
  return { made, dupes };
}

