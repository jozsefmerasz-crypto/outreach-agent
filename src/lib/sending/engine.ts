/**
 * The sender. Runs from /api/cron/send every 5 minutes.
 *  - sendDue(): sends the next step for leads that are due, inside their sending window,
 *    within each mailbox's daily cap and minimum gap.
 *  - syncInbound(): finds replies (in our threads) and bounces (mailer-daemon) and stops those leads.
 * A Postgres advisory lock keeps two runs from sending at the same time.
 */
import { and, asc, eq, gte, inArray, isNull, lte, or, sql as dsql } from "drizzle-orm";
import {
  db, sql, campaigns, campaignSteps, campaignMailboxes, campaignLeads, mailboxes, messages, suppressions, tasks,
  type Campaign, type CampaignLead, type CampaignStep, type Mailbox,
} from "@/lib/db";
import { gmail, GmailError, header, plainBody, emailOf } from "@/lib/gmail";
import { render, textToHtml, MissingVariableError } from "./template";
import { inWindow, leadWindow, pickMailbox, nextDueAt, isSuppressed, type MailboxLoad } from "./schedule";
import { buildMime } from "./mime";
import { unsubscribeToken } from "./unsubscribe";
import { verifyEmail, verifierConfigured } from "./verify";

const LOCK_SEND = 71_001;
const LOCK_SYNC = 71_002;

async function withLock<T>(key: number, fn: () => Promise<T>): Promise<T | "locked"> {
  const [{ ok }] = await sql<{ ok: boolean }[]>`select pg_try_advisory_lock(${key}) as ok`;
  if (!ok) return "locked";
  try { return await fn(); } finally { await sql`select pg_advisory_unlock(${key})`; }
}

export function unsubscribeUrl(leadId: number) {
  return `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/u/${unsubscribeToken(leadId)}`;
}

async function suppressedSet() {
  return new Set((await db.select({ v: suppressions.value }).from(suppressions)).map((r) => r.v));
}

export async function suppress(value: string, reason: string) {
  await db.insert(suppressions).values({ value: value.trim().toLowerCase(), reason }).onConflictDoNothing();
}

async function mailboxLoads(ids: number[], now: Date): Promise<Map<number, MailboxLoad & { box: Mailbox }>> {
  if (!ids.length) return new Map();
  const boxes = await db.select().from(mailboxes).where(inArray(mailboxes.id, ids));
  const since = new Date(now.getTime() - 86_400_000);
  const stats = await db.select({
    id: messages.mailboxId, n: dsql<number>`count(*)::int`, last: dsql<Date | null>`max(${messages.at})`,
  }).from(messages).where(and(inArray(messages.mailboxId, ids), eq(messages.direction, "out"), eq(messages.kind, "step"), gte(messages.at, since)))
    .groupBy(messages.mailboxId);
  const byId = new Map(stats.map((s) => [s.id, s]));
  return new Map(boxes.map((b) => [b.id, {
    id: b.id, dailyLimit: b.dailyLimit, minGapSeconds: b.minGapSeconds, status: b.status, box: b,
    sentLast24h: byId.get(b.id)?.n ?? 0, lastSentAt: byId.get(b.id)?.last ? new Date(byId.get(b.id)!.last!) : null,
  }]));
}

function leadVars(l: CampaignLead, box: Mailbox) {
  return {
    ...l.variables,
    email: l.email, firstName: l.firstName, lastName: l.lastName, company: l.company,
    senderName: box.fromName, senderFirstName: box.fromName.split(" ")[0],
  };
}

async function markMailboxError(box: Mailbox, e: unknown) {
  const reconnect = e instanceof GmailError && e.needsReconnect;
  await db.update(mailboxes).set({ status: reconnect ? "disconnected" : "error", statusReason: e instanceof Error ? e.message : String(e) })
    .where(eq(mailboxes.id, box.id));
}

export async function sendDue(now = new Date(), deadlineMs = 240_000) {
  const result = await withLock(LOCK_SEND, async () => {
    const started = Date.now();
    const active = await db.select().from(campaigns).where(eq(campaigns.status, "active"));
    if (!active.length) return { sent: 0, skipped: 0, note: "no active campaigns" };
    const byCampaign = new Map(active.map((c) => [c.id, c]));
    const steps = await db.select().from(campaignSteps).where(inArray(campaignSteps.campaignId, active.map((c) => c.id))).orderBy(asc(campaignSteps.position));
    const links = await db.select().from(campaignMailboxes).where(inArray(campaignMailboxes.campaignId, active.map((c) => c.id)));
    const loads = await mailboxLoads([...new Set(links.map((l) => l.mailboxId))], now);
    const supp = await suppressedSet();

    const due = await db.select().from(campaignLeads).where(and(
      inArray(campaignLeads.campaignId, active.map((c) => c.id)),
      inArray(campaignLeads.status, ["queued", "active"]),
      or(isNull(campaignLeads.nextAt), lte(campaignLeads.nextAt, now)),
    )).orderBy(asc(campaignLeads.nextAt), asc(campaignLeads.id)).limit(500);

    let sent = 0, skipped = 0;
    for (const lead of due) {
      if (Date.now() - started > deadlineMs) break;
      const c = byCampaign.get(lead.campaignId)!;
      const cSteps = steps.filter((s) => s.campaignId === c.id);
      const step = cSteps.find((s) => s.position === lead.nextStep);
      if (!step) { await db.update(campaignLeads).set({ status: "finished", nextAt: null }).where(eq(campaignLeads.id, lead.id)); continue; }
      if (isSuppressed(lead.email, supp)) { await db.update(campaignLeads).set({ status: "unsubscribed", nextAt: null }).where(eq(campaignLeads.id, lead.id)); continue; }

      if (step.kind !== "email") {
        const owner = links.filter((l) => l.campaignId === c.id).map((l) => loads.get(l.mailboxId)?.box.fromName).find(Boolean) ?? null;
        await openTask(lead, step, cSteps, owner, now);
        continue;
      }
      // Only verified addresses are ever emailed.
      if (lead.emailCheck === "invalid") { await db.update(campaignLeads).set({ status: "invalid_email", nextAt: null }).where(eq(campaignLeads.id, lead.id)); continue; }
      if (lead.emailCheck === "risky") { await db.update(campaignLeads).set({ status: "held", nextAt: null }).where(eq(campaignLeads.id, lead.id)); continue; }
      if (lead.emailCheck !== "valid") { skipped++; continue; }
      if (!inWindow(now, leadWindow(c, lead.timezone))) { skipped++; continue; }

      const candidates = lead.mailboxId
        ? [loads.get(lead.mailboxId)].filter((m): m is NonNullable<typeof m> => !!m)
        : links.filter((l) => l.campaignId === c.id).map((l) => loads.get(l.mailboxId)).filter((m): m is NonNullable<typeof m> => !!m);
      const pick = pickMailbox(candidates, now);
      if (!pick) { skipped++; continue; }
      const box = loads.get(pick.id)!.box;

      try {
        await sendStep(c, lead, step, box, now, cSteps);
        const load = loads.get(box.id)!;
        load.sentLast24h++; load.lastSentAt = now;
        sent++;
      } catch (e) {
        if (e instanceof GmailError) { await markMailboxError(box, e); loads.get(box.id)!.status = "error"; continue; }
        await db.update(campaignLeads).set({ status: "failed", nextAt: null }).where(eq(campaignLeads.id, lead.id));
        await db.insert(messages).values({ campaignLeadId: lead.id, mailboxId: box.id, direction: "out", kind: "error", stepPosition: step.position, body: e instanceof MissingVariableError ? e.message : String(e) });
      }
    }
    return { sent, skipped, note: `${due.length} due` };
  });
  return result === "locked" ? { sent: 0, skipped: 0, note: "another run is sending" } : result;
}


/** Where the lead goes after finishing `step`. */
function advanceAfter(step: CampaignStep, cSteps: CampaignStep[], now: Date) {
  const next = cSteps.find((s) => s.position > step.position);
  return {
    nextStep: next ? next.position : step.position + 1,
    nextAt: next ? nextDueAt(now, next.delayDays) : null,
    status: next ? "active" : "finished",
  };
}

/** LinkedIn and manual steps: open a task and wait for a person. Without a LinkedIn URL, LinkedIn steps are skipped. */
async function openTask(lead: CampaignLead, step: CampaignStep, cSteps: CampaignStep[], owner: string | null, now: Date) {
  if (step.kind.startsWith("linkedin_") && !lead.linkedinUrl) {
    await db.update(campaignLeads).set(advanceAfter(step, cSteps, now)).where(eq(campaignLeads.id, lead.id));
    return;
  }
  let body: string | null = null;
  try { body = step.body ? render(step.body, { ...lead.variables, firstName: lead.firstName, lastName: lead.lastName, company: lead.company }, `${lead.id}:${step.position}`) : null; }
  catch (e) { body = `${step.body}\n\n(${e instanceof Error ? e.message : e})`; }
  await db.insert(tasks).values({ campaignLeadId: lead.id, stepPosition: step.position, kind: step.kind, body, owner, dueAt: now }).onConflictDoNothing();
  await db.update(campaignLeads).set({ status: "task", nextAt: null }).where(eq(campaignLeads.id, lead.id));
}

/** A person finished (or skipped) a task: move the lead on to its next step. */
export async function completeTask(taskId: number, outcome: "done" | "skipped", now = new Date()) {
  const [t] = await db.update(tasks).set({ status: outcome, doneAt: now }).where(and(eq(tasks.id, taskId), eq(tasks.status, "open"))).returning();
  if (!t) return null;
  const lead = await db.query.campaignLeads.findFirst({ where: eq(campaignLeads.id, t.campaignLeadId) });
  if (!lead || lead.status !== "task") return t;
  const cSteps = await db.select().from(campaignSteps).where(eq(campaignSteps.campaignId, lead.campaignId)).orderBy(asc(campaignSteps.position));
  const step = cSteps.find((s) => s.position === t.stepPosition);
  if (step) await db.update(campaignLeads).set(advanceAfter(step, cSteps, now)).where(eq(campaignLeads.id, lead.id));
  return t;
}

/** Verifies up to `limit` unverified leads. Does nothing when no verifier is configured (those leads are never emailed). */
export async function verifyPending(limit = 40) {
  if (!verifierConfigured()) return { checked: 0, note: "no verifier configured" };
  const pending = await db.select().from(campaignLeads)
    .where(and(eq(campaignLeads.emailCheck, "unverified"), inArray(campaignLeads.status, ["queued", "active", "task"]))).limit(limit);
  let checked = 0;
  for (const l of pending) {
    try {
      const r = await verifyEmail(l.email);
      await db.update(campaignLeads).set({ emailCheck: r.check, emailCheckDetail: r.detail, emailCheckedAt: new Date() }).where(eq(campaignLeads.email, l.email));
      checked++;
    } catch (e) {
      return { checked, note: `stopped: ${e instanceof Error ? e.message : e}` };
    }
  }
  return { checked, note: `${pending.length} pending` };
}

async function sendStep(c: Campaign, lead: CampaignLead, step: CampaignStep, box: Mailbox, now: Date, cSteps: CampaignStep[]) {
  const vars = leadVars(lead, box);
  const seed = `${lead.id}:${step.position}`;
  const body = render(step.body, vars, seed);
  const advance = { ...advanceAfter(step, cSteps, now), mailboxId: box.id };

  const isFollowUp = !step.subject && !!lead.threadId;
  const subject = isFollowUp ? `Re: ${lead.firstSubject ?? ""}` : render(step.subject ?? "", vars, seed);
  const unsub = unsubscribeUrl(lead.id);
  const sigText = box.signatureHtml ? `\n\n${box.signatureHtml.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")}` : "";
  const text = `${body}${sigText}\n\nIf this isn't relevant, you can unsubscribe here: ${unsub}`;
  const html = `${textToHtml(body)}${box.signatureHtml ? `<br>${box.signatureHtml}` : ""}<p style="color:#888;font-size:12px">If this isn't relevant, you can <a href="${unsub}">unsubscribe</a>.</p>`;

  const g = gmail(box.refreshTokenEnc!);
  const raw = buildMime({
    from: { name: box.fromName, email: box.email },
    to: { name: [lead.firstName, lead.lastName].filter(Boolean).join(" ") || null, email: lead.email },
    subject, text, html, inReplyTo: isFollowUp ? lead.lastMessageId : null, unsubscribeUrl: unsub,
  });
  const res = await g.send(raw, isFollowUp ? lead.threadId : null);
  const meta = await g.getHeaders(res.id, ["Message-ID"]).catch(() => null);
  const messageId = meta ? header(meta, "Message-ID") : null;

  await db.insert(messages).values({
    campaignLeadId: lead.id, mailboxId: box.id, direction: "out", kind: "step", stepPosition: step.position,
    gmailId: res.id, threadId: res.threadId, messageId, fromEmail: box.email, toEmail: lead.email, subject, body, at: now,
  });
  await db.update(campaignLeads).set({
    ...advance, threadId: res.threadId, lastMessageId: messageId ?? lead.lastMessageId,
    firstSubject: lead.firstSubject ?? subject,
  }).where(eq(campaignLeads.id, lead.id));
}

/** Looks for replies in our threads and for bounces. Replies stop the sequence (when the campaign says so). */
export async function syncInbound() {
  const result = await withLock(LOCK_SYNC, async () => {
    const boxes = await db.select().from(mailboxes).where(eq(mailboxes.status, "connected"));
    let replies = 0, bounces = 0;
    for (const box of boxes) {
      const g = gmail(box.refreshTokenEnc!);
      try {
        const leads = await db.select({ lead: campaignLeads, stopOnReply: campaigns.stopOnReply }).from(campaignLeads)
          .innerJoin(campaigns, eq(campaigns.id, campaignLeads.campaignId))
          .where(and(eq(campaignLeads.mailboxId, box.id), inArray(campaignLeads.status, ["active", "finished"]), dsql`${campaignLeads.threadId} is not null`));
        for (const { lead, stopOnReply } of leads) {
          const thread = await g.getThread(lead.threadId!);
          for (const m of thread.messages) {
            const from = emailOf(header(m, "From"));
            if (from === box.email || m.labelIds?.includes("SENT")) continue;
            const inserted = await db.insert(messages).values({
              campaignLeadId: lead.id, mailboxId: box.id, direction: "in", kind: "reply", gmailId: m.id, threadId: m.threadId,
              messageId: header(m, "Message-ID"), fromEmail: from, toEmail: box.email, subject: header(m, "Subject"),
              body: plainBody(m).slice(0, 20_000), at: new Date(Number(m.internalDate)),
            }).onConflictDoNothing().returning({ id: messages.id });
            if (!inserted.length) continue;
            replies++;
            if (stopOnReply) await db.update(campaignLeads).set({ status: "replied", nextAt: null }).where(eq(campaignLeads.id, lead.id));
          }
        }

        const found = await g.search("from:(mailer-daemon OR postmaster) newer_than:3d", 50);
        for (const { id } of found.messages ?? []) {
          const m = await g.getMessage(id);
          const failed = (header(m, "X-Failed-Recipients") ?? "").toLowerCase().split(/[,\s]+/).filter(Boolean);
          const text = plainBody(m).toLowerCase();
          const hits = await db.select().from(campaignLeads).where(and(eq(campaignLeads.mailboxId, box.id), inArray(campaignLeads.status, ["active", "finished", "queued"])));
          for (const lead of hits) {
            const e = lead.email.toLowerCase();
            if (!failed.includes(e) && !text.includes(e)) continue;
            const inserted = await db.insert(messages).values({
              campaignLeadId: lead.id, mailboxId: box.id, direction: "in", kind: "bounce", gmailId: m.id, threadId: m.threadId,
              fromEmail: emailOf(header(m, "From")), toEmail: box.email, subject: header(m, "Subject"), body: text.slice(0, 4000),
              at: new Date(Number(m.internalDate)),
            }).onConflictDoNothing().returning({ id: messages.id });
            if (!inserted.length) continue;
            bounces++;
            await db.update(campaignLeads).set({ status: "bounced", nextAt: null }).where(eq(campaignLeads.id, lead.id));
            await suppress(e, "bounced");
          }
        }
      } catch (e) {
        if (e instanceof GmailError) await markMailboxError(box, e);
        else throw e;
      }
    }
    return { replies, bounces, mailboxes: boxes.length };
  });
  return result === "locked" ? { replies: 0, bounces: 0, mailboxes: 0 } : result;
}

/** Unsubscribe by signed token: suppress the address and stop every campaign for it. */
export async function unsubscribeLead(leadId: number) {
  const lead = await db.query.campaignLeads.findFirst({ where: eq(campaignLeads.id, leadId) });
  if (!lead) return null;
  await suppress(lead.email, "unsubscribed");
  await db.update(campaignLeads).set({ status: "unsubscribed", nextAt: null })
    .where(and(eq(campaignLeads.email, lead.email), inArray(campaignLeads.status, ["queued", "active", "paused"])));
  return lead.email;
}
