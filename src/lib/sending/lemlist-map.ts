/** Pure mapping from Lemlist sequences and lead states to the own sender (no database access, easy to test). */
import type { LemlistSequence } from "@/lib/lemlist";

const STEP_KIND: Record<string, string> = {
  email: "email", linkedinInvite: "linkedin_invite", linkedinSend: "linkedin_message", linkedinInMail: "linkedin_message",
  linkedinVisit: "linkedin_visit", linkedinVoiceNote: "manual", manual: "manual", phone: "manual",
};

/** Lemlist HTML to our plain-text bodies. Lemlist variables ({{firstName}}) use the same syntax. */
export function htmlToText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, (_, href, text) => (text.replace(/<[^>]+>/g, "") === href ? href : `${text.replace(/<[^>]+>/g, "")} (${href})`))
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export type MappedStep = { kind: string; delayDays: number; subject: string | null; body: string };

/** Main sequence (level 0) only. Conditional branches are not supported yet and are reported back. */
export function mapSequence(seqs: Record<string, LemlistSequence>) {
  const main = Object.values(seqs).find((s) => s.level === 0);
  const notes: string[] = [];
  const steps: MappedStep[] = [];
  for (const st of [...(main?.steps ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))) {
    if (st.type === "conditional") { notes.push("A conditional step and its branches were left out; only the main path was imported."); break; }
    const kind = STEP_KIND[st.type];
    if (!kind) { notes.push(`Skipped a "${st.type}" step.`); continue; }
    const text = htmlToText(st.message || st.altMessage || "");
    steps.push({
      kind,
      delayDays: steps.length === 0 ? 0 : Math.max(0, Math.round(st.delay ?? 0)),
      subject: kind === "email" ? (st.subject?.trim() || null) : null,
      body: text || (kind === "manual" ? st.title || st.customName || st.type : ""),
    });
  }
  return { steps, notes };
}

const REPLIED = /interested|notinterested|replied|meetingbooked|answered/i;

/** Lemlist lastState to our lead status. Not contacted yet = queued. */
export function mapLeadState(lastState: string | undefined) {
  const s = (lastState ?? "").trim();
  if (!s || /^(scanned|reviewed|skipped|imported|notcontacted|added)$/i.test(s)) return "queued";
  if (/bounced/i.test(s)) return "bounced";
  if (/unsubscribed/i.test(s)) return "unsubscribed";
  if (REPLIED.test(s)) return "replied";
  if (/paused/i.test(s)) return "paused";
  return "finished";
}

