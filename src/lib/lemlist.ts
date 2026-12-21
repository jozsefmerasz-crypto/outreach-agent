/** Minimal Lemlist API client. Docs: https://developer.lemlist.com */
const BASE = "https://api.lemlist.com/api";

export class LemlistError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

function auth() {
  const key = process.env.LEMLIST_API_KEY;
  if (!key) throw new LemlistError(0, "LEMLIST_API_KEY is not set");
  return "Basic " + Buffer.from(":" + key).toString("base64");
}

async function call<T>(method: string, path: string, query?: Record<string, string | boolean | undefined>, body?: unknown): Promise<{ status: number; data: T }> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method,
    headers: { Authorization: auth(), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const raw = await res.text();
  let data: unknown = raw;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* plain-text error */ }
  if (!res.ok && res.status !== 202) {
    const obj = (typeof data === "object" && data) as { message?: string; error?: string; code?: string } | false;
    const msg = obj ? obj.message || obj.error || raw : raw;
    throw new LemlistError(res.status, `Lemlist ${res.status}: ${msg}`.slice(0, 500), obj ? obj.code : undefined);
  }
  return { status: res.status, data: data as T };
}

export interface LemlistCampaign { _id: string; name: string; status?: string; hasError?: boolean; createdAt?: string }

export async function listCampaigns(): Promise<LemlistCampaign[]> {
  const out: LemlistCampaign[] = [];
  for (let page = 1; page <= 5; page++) {
    const { data } = await call<LemlistCampaign[]>("GET", "/campaigns", { version: "v2", limit: "100", page: String(page), sortBy: "createdAt", sortOrder: "desc" });
    const list = Array.isArray(data) ? data : [];
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
}

/** Start an asynchronous email lookup. Returns the enrichment id. */
export async function startFindEmail(p: { firstName: string; lastName: string; companyDomain?: string | null; companyName?: string | null; linkedinUrl?: string | null; jobTitle?: string | null }) {
  const { data } = await call<{ id: string }>("POST", "/enrich", {
    findEmail: true,
    firstName: p.firstName,
    lastName: p.lastName,
    companyDomain: p.companyDomain ?? undefined,
    companyName: p.companyName ?? undefined,
    linkedinUrl: p.linkedinUrl ?? undefined,
    jobTitle: p.jobTitle ?? undefined,
  });
  return data.id;
}

export interface EnrichmentResult {
  enrichmentStatus: "done" | "in-progress" | "failed" | "not-found";
  data?: { email?: { email?: string; notFound?: boolean; status?: string } };
  reason?: string;
}

export async function getEnrichment(id: string): Promise<EnrichmentResult> {
  try {
    const { data } = await call<EnrichmentResult>("GET", `/enrich/${encodeURIComponent(id)}`);
    return data;
  } catch (e) {
    if (e instanceof LemlistError && (e.status === 400 || e.status === 404)) {
      return { enrichmentStatus: e.status === 404 ? "not-found" : "failed", reason: e.message };
    }
    throw e;
  }
}

/** Add an approved lead to a campaign. The draft travels as custom variables. */
export async function addLeadToCampaign(campaignId: string, lead: Record<string, string | undefined | null>) {
  const body = Object.fromEntries(Object.entries(lead).filter(([, v]) => v != null && v !== ""));
  const { data } = await call<{ _id: string; campaignId: string }>(
    "POST",
    `/campaigns/${encodeURIComponent(campaignId)}/leads/`,
    { deduplicate: true },
    body,
  );
  return data;
}

// ---------- Monitoring ----------

export interface CampaignStats {
  campaignId: string;
  nbLeads?: number; nbLeadsLaunched?: number; nbLeadsReached?: number; nbLeadsOpened?: number;
  nbLeadsAnswered?: number; nbLeadsInterested?: number; nbLeadsNotInterested?: number; nbLeadsUnsubscribed?: number;
  messagesSent?: number; messagesBounced?: number; delivered?: number; opened?: number; clicked?: number; replied?: number;
  invitationAccepted?: number; meetingBooked?: number;
  perChannel?: {
    email?: { sent?: number; delivered?: number; opened?: number; clicked?: number; replied?: number; bounced?: number; unsubscribed?: number };
    linkedin?: { sent?: number; replied?: number; invitationAccepted?: number };
  };
}

export async function batchCampaignStats(campaignIds: string[], start: Date, end: Date) {
  const results: CampaignStats[] = [];
  const errors: { campaignId: string; error: string }[] = [];
  for (let i = 0; i < campaignIds.length; i += 100) {
    const url = new URL(BASE + "/v2/campaigns/stats/batch");
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: auth(), "Content-Type": "application/json" },
      body: JSON.stringify({ campaignIds: campaignIds.slice(i, i + 100), startDate: start.toISOString(), endDate: end.toISOString() }),
      cache: "no-store",
    });
    if (!res.ok) throw new LemlistError(res.status, `Lemlist ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as { results?: CampaignStats[]; errors?: { campaignId: string; error: string }[] };
    results.push(...(data.results ?? []));
    errors.push(...(data.errors ?? []));
  }
  return { results, errors };
}

export interface LemlistActivity {
  _id: string; type: string; createdAt: string;
  campaignId?: string; campaignName?: string; leadId?: string; contactId?: string;
  leadEmail?: string; leadFirstName?: string; leadLastName?: string; leadCompanyName?: string;
  sendUserEmail?: string; sendUserName?: string; subject?: string;
}

export async function listActivities(type: "emailsReplied" | "linkedinReplied", minDate: Date, max = 500) {
  const out: LemlistActivity[] = [];
  for (let offset = 0; offset < max; offset += 100) {
    const { data } = await call<LemlistActivity[]>("GET", "/activities", { version: "v2", type, minDate: minDate.toISOString(), limit: "100", offset: String(offset) });
    const list = Array.isArray(data) ? data : [];
    out.push(...list);
    if (list.length < 100) break;
  }
  return out;
}

export interface InboxMessage {
  _id: string; type: string; createdAt: string; fromEmail?: string; leadEmail?: string;
  sendUserEmail?: string; sendUserName?: string; subject?: string; message?: string; campaignId?: string;
}

export async function contactMessages(contactId: string) {
  const { data } = await call<{ data: InboxMessage[] }>("GET", `/inbox/${encodeURIComponent(contactId)}`, { limit: "50" });
  return data?.data ?? [];
}

export interface Mailbox { _id: string; email: string; provider?: string; status?: string; lemlist?: { emailLimit?: number }; lemwarm?: { active?: boolean } }

export async function listMailboxes() {
  const { data: team } = await call<{ userIds: string[]; users?: { userId: string; name?: string; email?: string }[] }>("GET", "/team", { version: "v2" });
  const names = new Map((team.users ?? []).map((u) => [u.userId, u.name || u.email || u.userId]));
  const out: (Mailbox & { owner: string; userId: string })[] = [];
  for (const userId of team.userIds ?? []) {
    const { data: user } = await call<{ mailboxes?: Mailbox[] }>("GET", `/users/${encodeURIComponent(userId)}`);
    for (const m of user.mailboxes ?? []) out.push({ ...m, userId, owner: names.get(userId) ?? userId });
  }
  return out;
}

export async function warmupSettings(mailboxId: string) {
  const { data } = await call<{ active?: boolean; dailyLimit?: number; deliverability?: { score?: number; lastAt?: string } }>("GET", `/warmup/${encodeURIComponent(mailboxId)}/settings`);
  return data;
}

export interface Incident { _id: string; userMailboxId?: string; mailboxEmail?: string; type: string; state: string; code?: string; message?: string; openedAt?: string; resolvedAt?: string }

export async function activeIncidents() {
  const { data } = await call<{ data?: { incidents?: Incident[] }; incidents?: Incident[] }>("GET", "/deliverability/incidents", { state: "active", limit: "100" });
  return data?.data?.incidents ?? data?.incidents ?? [];
}

export async function campaignSendersInUse() {
  const { data } = await call<{ userId: string; campaigns: { _id: string; name: string; status: string }[] }[]>("GET", "/team/senders", { state: "running" });
  return Array.isArray(data) ? data : [];
}

// ---------- Import into the own sender ----------

export interface LemlistStep {
  _id: string; index?: number; type: string; delay?: number; subject?: string; message?: string;
  altMessage?: string; title?: string; customName?: string;
}
export interface LemlistSequence { _id: string; level: number; steps: LemlistStep[]; parentId?: string }

/** All sequences of a campaign, keyed by sequence id (level 0 = main sequence). */
export async function getCampaignSequences(campaignId: string) {
  const { data } = await call<Record<string, LemlistSequence>>("GET", `/campaigns/${encodeURIComponent(campaignId)}/sequences`);
  return data ?? {};
}

/** Every lead of a campaign as CSV (includes custom variables, emailStatus and lastState). */
export async function exportCampaignLeadsCsv(campaignId: string) {
  const { data } = await call<string>("GET", `/campaigns/${encodeURIComponent(campaignId)}/export/leads`, { state: "all", format: "csv" });
  return typeof data === "string" ? data : "";
}
