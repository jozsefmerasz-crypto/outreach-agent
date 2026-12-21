/**
 * Pure scheduling rules for the sender. No database access here, so it is easy to test.
 */

export type Window = { timezone: string; windowStart: string; windowEnd: string; sendDays: number[] };

function localParts(at: Date, timezone: string) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const parts = Object.fromEntries(f.formatToParts(at).map((p) => [p.type, p.value]));
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { day, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** True when `at` falls inside the sending window, in the given time zone. */
export function inWindow(at: Date, w: Window) {
  const { day, minutes } = localParts(at, w.timezone);
  return w.sendDays.includes(day) && minutes >= toMinutes(w.windowStart) && minutes < toMinutes(w.windowEnd);
}

/** Use the lead's own time zone when it is a valid IANA zone, else the campaign's. */
export function leadWindow(campaign: Window, leadTz: string | null | undefined): Window {
  if (leadTz) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: leadTz });
      return { ...campaign, timezone: leadTz };
    } catch { /* invalid zone: fall through */ }
  }
  return campaign;
}

export type MailboxLoad = { id: number; dailyLimit: number; minGapSeconds: number; sentLast24h: number; lastSentAt: Date | null; status: string };

/** Can this mailbox send one more email right now? */
export function mailboxReady(m: MailboxLoad, now: Date) {
  if (m.status !== "connected") return false;
  if (m.sentLast24h >= m.dailyLimit) return false;
  if (m.lastSentAt && now.getTime() - m.lastSentAt.getTime() < m.minGapSeconds * 1000) return false;
  return true;
}

/** Pick the ready mailbox with the most room left today; null when none is ready. */
export function pickMailbox(candidates: MailboxLoad[], now: Date) {
  const ready = candidates.filter((m) => mailboxReady(m, now));
  ready.sort((a, b) => (b.dailyLimit - b.sentLast24h) - (a.dailyLimit - a.sentLast24h) || a.id - b.id);
  return ready[0] ?? null;
}

/**
 * When the next step becomes due, after a send. Adds a random jitter of up to 2 hours so follow-ups
 * do not all land at the same minute.
 */
export function nextDueAt(sentAt: Date, delayDays: number, rand = Math.random) {
  return new Date(sentAt.getTime() + delayDays * 86_400_000 + Math.floor(rand() * 7_200_000));
}

/** Suppression check: exact email or the whole domain. */
export function isSuppressed(email: string, suppressed: Set<string>) {
  const e = email.trim().toLowerCase();
  return suppressed.has(e) || suppressed.has(`@${e.split("@")[1]}`);
}
