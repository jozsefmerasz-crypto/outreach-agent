import { eq } from "drizzle-orm";
import { db, drafts, contacts, projects } from "@/lib/db";
import { addLeadToCampaign } from "@/lib/lemlist";
import { getSettings, type BrandKey } from "@/lib/settings";
import { withRun } from "./runs";

const toHtml = (s: string) => s.split(/\n{2,}/).map((p) => p.replace(/\n/g, "<br>")).join("<br><br>");

/**
 * Called only from the user's Approve button.
 * Adds the lead to the brand's Lemlist campaign; the campaign's steps use
 * {{emailSubject}}, {{emailBody}} and {{linkedinNote}} so the approved text is what goes out.
 */
export async function pushDraft(draftId: number) {
  return withRun("push", async () => {
    const d = await db.query.drafts.findFirst({ where: eq(drafts.id, draftId) });
    if (!d) throw new Error(`Draft ${draftId} not found`);
    const c = await db.query.contacts.findFirst({ where: eq(contacts.id, d.contactId) });
    const p = await db.query.projects.findFirst({ where: eq(projects.id, d.projectId) });
    if (!c || !p) throw new Error("Contact or project missing");
    const s = await getSettings();
    const brand = s.brands[d.brand as BrandKey];

    try {
      if (!brand?.lemlistCampaignId) throw new Error(`No Lemlist campaign set for ${brand?.name ?? d.brand}. Choose one in Settings.`);
      const lead = await addLeadToCampaign(brand.lemlistCampaignId, {
        email: c.email,
        firstName: c.firstName,
        lastName: c.lastName,
        companyName: c.company ?? p.developer,
        companyDomain: c.companyDomain,
        jobTitle: c.title,
        linkedinUrl: c.linkedinUrl,
        projectName: p.name,
        projectCity: p.city,
        emailSubject: d.subject,
        emailBody: toHtml(d.body),
        emailBodyText: d.body,
        linkedinNote: d.linkedinNote,
        brand: brand.name,
      });
      await db.update(drafts).set({ status: "pushed", lemlistLeadId: lead._id, lemlistCampaignId: brand.lemlistCampaignId, error: null, decidedAt: new Date() }).where(eq(drafts.id, d.id));
      return { summary: `Sent ${c.fullName} (${p.name}) to Lemlist campaign for ${brand.name}`, detail: { draftId, leadId: lead._id } };
    } catch (e) {
      await db.update(drafts).set({ status: "push_failed", error: e instanceof Error ? e.message : String(e), decidedAt: new Date() }).where(eq(drafts.id, d.id));
      throw e;
    }
  });
}
