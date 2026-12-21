import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed unsubscribe tokens: base64url(campaignLeadId).signature
 * Used for the unsubscribe link in every email and the one-click List-Unsubscribe header.
 */
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set");
  return s;
}

const sign = (payload: string, key: string) => createHmac("sha256", `unsub:${key}`).update(payload).digest("base64url").slice(0, 22);

export function unsubscribeToken(campaignLeadId: number, key = secret()) {
  const payload = Buffer.from(String(campaignLeadId)).toString("base64url");
  return `${payload}.${sign(payload, key)}`;
}

export function verifyUnsubscribeToken(token: string, key = secret()): number | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload, key);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const id = Number(Buffer.from(payload, "base64url").toString());
  return Number.isInteger(id) && id > 0 ? id : null;
}
