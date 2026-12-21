/**
 * Imports a Lemlist campaign into the own sender: main sequence steps and every lead.
 * The new campaign starts as a draft, so nothing is sent until someone presses Start.
 * Leads Lemlist already contacted are imported as finished/replied/bounced/unsubscribed,
 * never queued, so nobody gets the sequence twice. Bounced and unsubscribed go on the suppression list.
 */
import { db, campaigns, campaignSteps, campaignLeads } from "@/lib/db";
import { getCampaignSequences, exportCampaignLeadsCsv, listCampaigns } from "@/lib/lemlist";
import { mapSequence, mapLeadState } from "./lemlist-map";
import { parseLeadCsv } from "./csv";
import { suppress } from "./engine";

const DROP = new Set(["lastState", "status", "_id", "lemlistContactId", "picture", "phone", "emailStatus", "companyDomain"]);

export async function importLemlistCampaign(lemlistCampaignId: string) {
  const all = await listCampaigns();
  const src = all.find((c) => c._id === lemlistCampaignId);
  if (!src) throw new Error("Lemlist campaign not found");
  const { steps, notes } = mapSequence(await getCampaignSequences(lemlistCampaignId));
  const csv = await exportCampaignLeadsCsv(lemlistCampaignId);
  const { leads } = parseLeadCsv(csv);

  const [c] = await db.insert(campaigns).values({
    name: `${src.name} (from Lemlist)`, importedFrom: lemlistCampaignId,
    brand: /dot\s*p/i.test(src.name) ? "dotperspective" : "arqsix",
  }).returning();
  if (steps.length) await db.insert(campaignSteps).values(steps.map((s, i) => ({ ...s, campaignId: c.id, position: i })));

  let queued = 0;
  const rows = leads.map((l) => {
    const status = mapLeadState(l.variables.lastState);
    if (status === "queued") queued++;
    const emailStatus = l.emailStatus ?? "";
    return {
      campaignId: c.id, email: l.email, firstName: l.firstName, lastName: l.lastName, company: l.company,
      timezone: l.timezone, linkedinUrl: l.linkedinUrl, sourceUrl: l.sourceUrl,
      variables: Object.fromEntries(Object.entries(l.variables).filter(([k]) => !DROP.has(k))),
      status,
      emailCheck: l.verified ? "valid" : emailStatus === "undeliverable" ? "invalid" : emailStatus === "risky" ? "risky" : "unverified",
      emailCheckDetail: emailStatus ? `lemlist:${emailStatus}` : null,
      lawfulBasis: "legitimate_interest",
    };
  });
  for (let i = 0; i < rows.length; i += 500) await db.insert(campaignLeads).values(rows.slice(i, i + 500)).onConflictDoNothing();
  for (const r of rows) if (r.status === "bounced" || r.status === "unsubscribed") await suppress(r.email, r.status);

  return { campaignId: c.id, steps: steps.length, leads: rows.length, queued, notes };
}
