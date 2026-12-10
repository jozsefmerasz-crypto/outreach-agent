import { desc, eq, lt } from "drizzle-orm";
import { db, replies, mailboxSnapshots } from "@/lib/db";
import { listActivities, contactMessages, listMailboxes, warmupSettings, activeIncidents, type LemlistActivity } from "@/lib/lemlist";
import { getSettings, type AgentSettings } from "@/lib/settings";
import { withRun } from "./runs";

// ---------- Reply forwarding ----------

/** Work out which original inbox a reply should go to, from the mailbox that received it. */
export function forwardTarget(mailbox: string | null | undefined, f: AgentSettings["forwarding"]): string | null {
  if (!mailbox) return null;
  const [local, domain = ""] = mailbox.toLowerCase().split("@");
  const person = f.people.find((p) => p.aliases.some((a) => a.toLowerCase() === local));
  if (!person) return null;
  const isDot = f.dotperspectiveDomainHints.some((h) => domain.includes(h.toLowerCase()));
  const target = `${person.target}@${isDot ? f.dotperspectiveDomain : f.arqsixDomain}`;
  return target === mailbox.toLowerCase() ? null : target; // already the original inbox
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function sendForward(r: typeof replies.$inferSelect) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.FORWARD_FROM;
  if (!key || !from) throw new Error("RESEND_API_KEY or FORWARD_FROM not set");
  // Forwarding only ever goes to our own inboxes, never to a lead or any outside address.
  const allowed = (process.env.FORWARD_ALLOWED_DOMAINS ?? "arqsix.com,dotperspective.com").split(",").map((d) => d.trim().toLowerCase());
  const toDomain = (r.forwardTo ?? "").toLowerCase().split("@")[1] ?? "";
  if (!r.forwardTo || !allowed.includes(toDomain)) throw new Error(`Refusing to forward outside ${allowed.join(", ")}`);
  const header = `<div style="font:13px/1.5 sans-serif;color:#555;border-left:3px solid #ccc;padding:6px 12px;margin-bottom:16px">
<b>Lemlist reply forwarded by the outreach agent</b><br>
From: ${esc(r.leadName ?? "")} &lt;${esc(r.fromEmail ?? r.leadEmail ?? "")}&gt;${r.leadCompany ? " · " + esc(r.leadCompany) : ""}<br>
To: ${esc(r.mailbox ?? "")}<br>
Campaign: ${esc(r.campaignName ?? "")}<br>
Received: ${r.receivedAt.toUTCString()}<br>
Hit Reply to answer the lead directly, or answer from Lemlist so the thread stays in your campaign.</div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [r.forwardTo],
      reply_to: r.fromEmail ?? r.leadEmail ?? undefined,
      subject: `Fwd: ${r.subject ?? "Reply from " + (r.leadName ?? r.leadEmail)}`,
      html: header + (r.bodyHtml ?? "<p>(no message body)</p>"),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** Pull new replies from Lemlist, store them, and forward email replies to the original inbox. */
export async function syncReplies() {
  if (!process.env.LEMLIST_API_KEY) return { summary: "LEMLIST_API_KEY not set", added: 0, forwarded: 0 };
  return withRun("replies", async () => {
    const s = await getSettings();
    const [latest] = await db.select({ t: replies.receivedAt }).from(replies).orderBy(desc(replies.receivedAt)).limit(1);
    const firstSync = !latest;
    const since = latest ? new Date(latest.t.getTime() - 60 * 60_000) : new Date(Date.now() - 30 * 864e5);

    const acts: [LemlistActivity, "email" | "linkedin"][] = [
      ...(await listActivities("emailsReplied", since)).map((a) => [a, "email"] as [LemlistActivity, "email"]),
      ...(await listActivities("linkedinReplied", since)).map((a) => [a, "linkedin"] as [LemlistActivity, "linkedin"]),
    ];

    let added = 0;
    for (const [a, channel] of acts) {
      const exists = await db.query.replies.findFirst({ where: eq(replies.activityId, a._id), columns: { id: true } });
      if (exists) continue;
      let msg: Awaited<ReturnType<typeof contactMessages>>[number] | undefined;
      if (a.contactId) {
        try {
          const msgs = await contactMessages(a.contactId);
          msg = msgs.find((m) => m._id === a._id) ?? msgs.filter((m) => m.type === a.type).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
        } catch { /* body stays empty; still record the reply */ }
      }
      const mailbox = msg?.sendUserEmail ?? a.sendUserEmail ?? null;
      const receivedAt = new Date(a.createdAt);
      const target = channel === "email" ? forwardTarget(mailbox, s.forwarding) : null;
      const old = firstSync && Date.now() - receivedAt.getTime() > 2 * 864e5;
      await db.insert(replies).values({
        activityId: a._id, channel, receivedAt,
        campaignId: a.campaignId ?? msg?.campaignId ?? null, campaignName: a.campaignName ?? null,
        leadId: a.leadId ?? null, contactId: a.contactId ?? null, leadEmail: a.leadEmail ?? msg?.leadEmail ?? null,
        leadName: [a.leadFirstName, a.leadLastName].filter(Boolean).join(" ") || null, leadCompany: a.leadCompanyName ?? null,
        fromEmail: msg?.fromEmail ?? a.leadEmail ?? null, mailbox, subject: msg?.subject ?? a.subject ?? null, bodyHtml: msg?.message ?? null,
        forwardTo: target,
        forwardStatus: !target || !s.forwarding.enabled || old ? "skipped" : "pending",
        forwardError: !target ? (channel === "linkedin" ? "LinkedIn reply" : "No forwarding rule for this mailbox") : !s.forwarding.enabled ? "Forwarding is off" : old ? "Received before forwarding started" : null,
      }).onConflictDoNothing();
      added++;
    }

    // Forward anything pending (including earlier failures, up to 3 days old).
    let forwarded = 0, failed = 0;
    const pending = await db.select().from(replies).where(eq(replies.forwardStatus, "pending")).limit(50);
    for (const r of pending) {
      try {
        await sendForward(r);
        await db.update(replies).set({ forwardStatus: "sent", forwardedAt: new Date(), forwardError: null }).where(eq(replies.id, r.id));
        forwarded++;
      } catch (e) {
        const tooOld = Date.now() - r.receivedAt.getTime() > 3 * 864e5;
        await db.update(replies).set({ forwardStatus: tooOld ? "failed" : "pending", forwardError: e instanceof Error ? e.message : String(e) }).where(eq(replies.id, r.id));
        failed++;
      }
    }
    return { summary: `${added} new repl${added === 1 ? "y" : "ies"}, ${forwarded} forwarded${failed ? `, ${failed} forward failures` : ""}`, added, forwarded };
  });
}

// ---------- Mailbox health ----------

export interface MailboxHealth {
  id: string; email: string; owner: string; provider?: string; status?: string;
  coldLimit?: number; warmupActive?: boolean; score?: number; scoreAt?: string;
  campaigns: string[]; incidents: { type: string; message?: string; openedAt?: string }[];
}

export async function snapshotMailboxes() {
  return withRun("mailboxes", async () => {
    const [boxes, incidents] = await Promise.all([listMailboxes(), activeIncidents().catch(() => [])]);
    const out: MailboxHealth[] = [];
    // Respect Lemlist's 20 req / 2 s limit: 4 at a time.
    for (let i = 0; i < boxes.length; i += 4) {
      const chunk = boxes.slice(i, i + 4);
      const settled = await Promise.all(chunk.map((m) => warmupSettings(m._id).catch(() => null)));
      chunk.forEach((m, j) => {
        const w = settled[j];
        out.push({
          id: m._id, email: m.email, owner: m.owner, provider: m.provider, status: m.status,
          coldLimit: m.lemlist?.emailLimit, warmupActive: w?.active ?? m.lemwarm?.active,
          score: w?.deliverability?.score, scoreAt: w?.deliverability?.lastAt,
          campaigns: [],
          incidents: incidents.filter((x) => x.userMailboxId === m._id || x.mailboxEmail?.toLowerCase() === m.email.toLowerCase())
            .map((x) => ({ type: x.type, message: x.message, openedAt: x.openedAt })),
        });
      });
      await new Promise((r) => setTimeout(r, 500));
    }
    out.sort((a, b) => a.email.localeCompare(b.email));
    await db.insert(mailboxSnapshots).values({ data: out });
    // keep 60 days
    await db.delete(mailboxSnapshots).where(lt(mailboxSnapshots.takenAt, new Date(Date.now() - 60 * 864e5)));
    const issues = out.filter((m) => m.status !== "CONNECTED" || m.incidents.length).length;
    return { summary: `${out.length} mailboxes checked, ${issues} with issues`, count: out.length };
  });
}

export async function latestSnapshots(n = 2) {
  return db.select().from(mailboxSnapshots).orderBy(desc(mailboxSnapshots.takenAt)).limit(n);
}

export async function snapshotIfStale(maxAgeMin = 60) {
  const [last] = await latestSnapshots(1);
  if (last && Date.now() - last.takenAt.getTime() < maxAgeMin * 60_000) return null;
  return snapshotMailboxes();
}

