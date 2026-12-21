/**
 * Minimal Gmail API client over fetch (no googleapis dependency).
 * Each mailbox is connected once with Google OAuth; we keep only its encrypted refresh token.
 *
 * Every sending domain is its own Google Workspace, so the OAuth app is "External". To avoid
 * Google's verification for the restricted gmail.readonly scope, each Workspace admin marks the
 * app as Trusted (Admin console > Security > API controls > App access control).
 */
import { decrypt } from "@/lib/crypto";

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
  "openid",
  "email",
  "profile",
];

function cfg() {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const base = process.env.APP_URL;
  if (!id || !secret || !base) throw new Error("GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and APP_URL must be set");
  return { id, secret, redirect: `${base.replace(/\/$/, "")}/api/google/callback` };
}

export function authUrl(state: string, loginHint?: string) {
  const c = cfg();
  const p = new URLSearchParams({
    client_id: c.id, redirect_uri: c.redirect, response_type: "code", scope: GMAIL_SCOPES.join(" "),
    access_type: "offline", prompt: "consent", state, include_granted_scopes: "true",
  });
  if (loginHint) p.set("login_hint", loginHint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body),
  });
  const json = await res.json();
  if (!res.ok) throw new GmailError(json.error_description ?? json.error ?? `token ${res.status}`, res.status, json.error);
  return json as { access_token: string; refresh_token?: string; id_token?: string; expires_in: number };
}

export async function exchangeCode(code: string) {
  const c = cfg();
  const t = await tokenRequest({ code, client_id: c.id, client_secret: c.secret, redirect_uri: c.redirect, grant_type: "authorization_code" });
  const profile = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${t.access_token}` } }).then((r) => r.json());
  return { refreshToken: t.refresh_token, email: String(profile.email ?? "").toLowerCase(), name: String(profile.name ?? "") };
}

export class GmailError extends Error {
  constructor(message: string, public status: number, public code?: string) { super(message); }
  /** The mailbox must be reconnected by a person (revoked or expired grant). */
  get needsReconnect() { return this.code === "invalid_grant" || this.status === 401; }
}

const accessCache = new Map<string, { token: string; until: number }>();

async function accessToken(refreshTokenEnc: string) {
  const hit = accessCache.get(refreshTokenEnc);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  const c = cfg();
  const t = await tokenRequest({ refresh_token: decrypt(refreshTokenEnc), client_id: c.id, client_secret: c.secret, grant_type: "refresh_token" });
  accessCache.set(refreshTokenEnc, { token: t.access_token, until: Date.now() + t.expires_in * 1000 });
  return t.access_token;
}

export function gmail(refreshTokenEnc: string) {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, {
      ...init,
      headers: { authorization: `Bearer ${await accessToken(refreshTokenEnc)}`, "content-type": "application/json", ...init?.headers },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new GmailError(json.error?.message ?? `Gmail ${res.status}`, res.status, json.error?.status);
    return json as T;
  }
  return {
    send: (raw: string, threadId?: string | null) =>
      call<{ id: string; threadId: string }>("messages/send", { method: "POST", body: JSON.stringify({ raw, ...(threadId ? { threadId } : {}) }) }),
    getMessage: (id: string) => call<GmailMessage>(`messages/${id}?format=full`),
    getHeaders: (id: string, names: string[]) =>
      call<GmailMessage>(`messages/${id}?format=metadata&${names.map((n) => `metadataHeaders=${encodeURIComponent(n)}`).join("&")}`),
    getThread: (id: string) => call<{ id: string; messages: GmailMessage[] }>(`threads/${id}?format=full`),
    search: (q: string, max = 50) => call<{ messages?: { id: string; threadId: string }[] }>(`messages?q=${encodeURIComponent(q)}&maxResults=${max}`),
  };
}

export type GmailPart = { mimeType: string; headers?: { name: string; value: string }[]; body?: { data?: string }; parts?: GmailPart[] };
export type GmailMessage = { id: string; threadId: string; labelIds?: string[]; internalDate: string; snippet?: string; payload: GmailPart };

export function header(m: GmailMessage | GmailPart, name: string) {
  const h = ("payload" in m ? m.payload : m).headers ?? [];
  return h.find((x) => x.name.toLowerCase() === name.toLowerCase())?.value ?? null;
}

/** First text/plain body (falls back to stripped text/html). */
export function plainBody(m: GmailMessage): string {
  const walk = (p: GmailPart, type: string): string | null => {
    if (p.mimeType === type && p.body?.data) return Buffer.from(p.body.data, "base64url").toString("utf8");
    for (const c of p.parts ?? []) { const r = walk(c, type); if (r) return r; }
    return null;
  };
  return walk(m.payload, "text/plain") ?? (walk(m.payload, "text/html") ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export const emailOf = (from: string | null) => (from?.match(/<([^>]+)>/)?.[1] ?? from ?? "").trim().toLowerCase();
