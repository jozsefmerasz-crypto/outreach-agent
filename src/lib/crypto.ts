import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";

/**
 * AES-256-GCM for secrets we must store (mailbox OAuth refresh tokens).
 * Key: TOKEN_ENCRYPTION_KEY (any long random string; hashed to 32 bytes).
 */
function key(raw = process.env.TOKEN_ENCRYPTION_KEY) {
  if (!raw || raw.length < 32) throw new Error("TOKEN_ENCRYPTION_KEY must be set (32+ characters)");
  return createHash("sha256").update(raw).digest();
}

export function encrypt(plain: string, raw?: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(raw), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(blob: string, raw?: string) {
  const [iv, tag, enc] = blob.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(raw), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}
