/** Builds an RFC 2822 message for the Gmail API (base64url "raw"). */
import { randomBytes } from "node:crypto";

const encodeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
const quoteName = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? `"${s.replace(/["\\]/g, "\\$&")}"` : encodeWord(s));

export type Outgoing = {
  from: { name: string; email: string };
  to: { name?: string | null; email: string };
  subject: string;
  text: string;
  html: string;
  inReplyTo?: string | null;
  unsubscribeUrl: string;
};

export function buildMime(m: Outgoing) {
  const boundary = `b_${randomBytes(12).toString("hex")}`;
  const headers = [
    `From: ${quoteName(m.from.name)} <${m.from.email}>`,
    `To: ${m.to.name ? `${quoteName(m.to.name)} ` : ""}<${m.to.email}>`,
    `Subject: ${encodeWord(m.subject)}`,
    "MIME-Version: 1.0",
    `List-Unsubscribe: <${m.unsubscribeUrl}>`,
    "List-Unsubscribe-Post: List-Unsubscribe=One-Click",
    ...(m.inReplyTo ? [`In-Reply-To: ${m.inReplyTo}`, `References: ${m.inReplyTo}`] : []),
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const part = (type: string, body: string) =>
    [`--${boundary}`, `Content-Type: ${type}; charset="UTF-8"`, "Content-Transfer-Encoding: base64", "", Buffer.from(body).toString("base64").replace(/.{76}/g, "$&\r\n")].join("\r\n");
  const raw = [...headers, "", part("text/plain", m.text), part("text/html", m.html), `--${boundary}--`, ""].join("\r\n");
  return Buffer.from(raw).toString("base64url");
}
