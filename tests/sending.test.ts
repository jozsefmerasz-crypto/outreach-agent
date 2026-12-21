import { test } from "node:test";
import assert from "node:assert/strict";
import { render, MissingVariableError, textToHtml } from "../src/lib/sending/template";
import { inWindow, leadWindow, pickMailbox, isSuppressed, nextDueAt } from "../src/lib/sending/schedule";
import { unsubscribeToken, verifyUnsubscribeToken } from "../src/lib/sending/unsubscribe";
import { encrypt, decrypt } from "../src/lib/crypto";

test("render fills variables and fallbacks", () => {
  assert.equal(render("Hi {{firstName}}, {{company|your team}}", { firstName: "Ana" }), "Hi Ana, your team");
  assert.throws(() => render("Hi {{firstName}}", {}), MissingVariableError);
});

test("spintax is stable per seed and leaves variables alone", () => {
  const a = render("{Hi|Hello|Hey} {{firstName}}", { firstName: "Ana" }, "lead-1");
  assert.equal(a, render("{Hi|Hello|Hey} {{firstName}}", { firstName: "Ana" }, "lead-1"));
  assert.match(a, /^(Hi|Hello|Hey) Ana$/);
});

test("textToHtml escapes and splits paragraphs", () => {
  assert.equal(textToHtml("a<b\nc\n\nd"), "<p>a&lt;b<br>c</p>\n<p>d</p>");
});

const w = { timezone: "Europe/Oslo", windowStart: "08:30", windowEnd: "16:30", sendDays: [1, 2, 3, 4, 5] };

test("sending window respects time zone and weekdays", () => {
  assert.equal(inWindow(new Date("2026-12-21T09:00:00Z"), w), true); // Mon 10:00 Oslo
  assert.equal(inWindow(new Date("2026-12-21T07:00:00Z"), w), false); // Mon 08:00 Oslo
  assert.equal(inWindow(new Date("2026-12-20T10:00:00Z"), w), false); // Sunday
  const dubai = leadWindow(w, "Asia/Dubai");
  assert.equal(inWindow(new Date("2026-12-21T05:00:00Z"), dubai), true); // Mon 09:00 Dubai
  assert.equal(leadWindow(w, "Not/AZone").timezone, "Europe/Oslo");
});

test("pickMailbox respects caps, gaps and status", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const m = (id: number, sent: number, last: Date | null, status = "connected") =>
    ({ id, dailyLimit: 30, minGapSeconds: 300, sentLast24h: sent, lastSentAt: last, status });
  assert.equal(pickMailbox([m(1, 30, null), m(2, 5, null), m(3, 1, null, "paused")], now)?.id, 2);
  assert.equal(pickMailbox([m(1, 0, new Date(now.getTime() - 60_000))], now), null);
  assert.equal(pickMailbox([m(1, 10, null), m(2, 3, null)], now)?.id, 2);
});

test("suppression by email and domain", () => {
  const s = new Set(["a@x.com", "@blocked.no"]);
  assert.equal(isSuppressed("A@X.com", s), true);
  assert.equal(isSuppressed("b@blocked.no", s), true);
  assert.equal(isSuppressed("b@x.com", s), false);
});

test("nextDueAt adds days plus jitter under 2h", () => {
  const t = new Date("2026-12-21T10:00:00Z");
  const d = nextDueAt(t, 3, () => 0.5).getTime() - t.getTime();
  assert.equal(d, 3 * 86_400_000 + 3_600_000);
});

test("unsubscribe tokens verify and reject tampering", () => {
  const tok = unsubscribeToken(42, "k".repeat(32));
  assert.equal(verifyUnsubscribeToken(tok, "k".repeat(32)), 42);
  assert.equal(verifyUnsubscribeToken(tok, "j".repeat(32)), null);
  assert.equal(verifyUnsubscribeToken(tok.replace(/^../, "Nz"), "k".repeat(32)), null);
});

test("token encryption round-trips", () => {
  const k = "x".repeat(40);
  assert.equal(decrypt(encrypt("refresh-token", k), k), "refresh-token");
});

import { buildMime } from "../src/lib/sending/mime";

test("mime has unsubscribe headers, threading and utf-8 subject", () => {
  const raw = Buffer.from(buildMime({
    from: { name: "Jozsef Merasz", email: "jozsef@arqsixlab.com" }, to: { name: "Åse", email: "a@x.no" },
    subject: "Visualisering for Bjørvika", text: "Hei", html: "<p>Hei</p>", inReplyTo: "<abc@mail.gmail.com>",
    unsubscribeUrl: "https://agent.example.com/u/tok",
  }), "base64url").toString();
  assert.match(raw, /List-Unsubscribe: <https:\/\/agent\.example\.com\/u\/tok>/);
  assert.match(raw, /List-Unsubscribe-Post: List-Unsubscribe=One-Click/);
  assert.match(raw, /In-Reply-To: <abc@mail\.gmail\.com>/);
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
  assert.match(raw, /To: =\?UTF-8\?B\?[^ ]+ <a@x\.no>/);
});

import { parseLeadCsv } from "../src/lib/sending/csv";

test("csv import maps known columns, keeps extras as variables, skips bad rows", () => {
  const { leads, errors } = parseLeadCsv('email;firstName;company;projectName\nA@x.com;Ana;"Acme; AS";Bjørvika\nnot-an-email;B;;\na@x.com;Dup;;');
  assert.equal(leads.length, 1);
  assert.deepEqual(leads[0], { email: "a@x.com", firstName: "Ana", lastName: null, company: "Acme; AS", timezone: null, sourceUrl: null, linkedinUrl: null, variables: { projectName: "Bjørvika" }, verified: false, emailStatus: null });
  assert.equal(errors.length, 1);
});

import { mapMillionVerifier, mapZeroBounce } from "../src/lib/sending/verify";

test("only clearly valid results count as valid", () => {
  assert.equal(mapMillionVerifier("ok"), "valid");
  assert.equal(mapMillionVerifier("catch_all"), "risky");
  assert.equal(mapMillionVerifier("disposable"), "invalid");
  assert.equal(mapZeroBounce("valid"), "valid");
  assert.equal(mapZeroBounce("catch-all"), "risky");
  assert.equal(mapZeroBounce("spamtrap"), "invalid");
});

test("csv emailStatus column marks verified leads", () => {
  const { leads } = parseLeadCsv("email,emailStatus,linkedin\na@x.com,deliverable,https://linkedin.com/in/a\nb@x.com,risky,");
  assert.equal(leads[0].verified, true);
  assert.equal(leads[0].linkedinUrl, "https://linkedin.com/in/a");
  assert.equal(leads[1].verified, false);
});

import { mapSequence, mapLeadState, htmlToText } from "../src/lib/sending/lemlist-map";

test("lemlist sequence maps to our steps, main path only", () => {
  const { steps, notes } = mapSequence({
    seq1: { _id: "seq1", level: 0, steps: [
      { _id: "a", index: 0, type: "email", delay: 0, subject: "Hi {{firstName}}", message: "<p>Hello {{firstName}},</p><p>Line&nbsp;two<br>three</p>" },
      { _id: "b", index: 1, type: "linkedinInvite", delay: 2, message: "Hi {{firstName}}" },
      { _id: "c", index: 2, type: "email", delay: 3, subject: "", message: "<div>Bump</div>" },
      { _id: "d", index: 3, type: "conditional", delay: 1 },
    ] },
    seq2: { _id: "seq2", level: 1, steps: [{ _id: "e", type: "email", delay: 1, message: "x" }] },
  });
  assert.deepEqual(steps, [
    { kind: "email", delayDays: 0, subject: "Hi {{firstName}}", body: "Hello {{firstName}},\n\nLine two\nthree" },
    { kind: "linkedin_invite", delayDays: 2, subject: null, body: "Hi {{firstName}}" },
    { kind: "email", delayDays: 3, subject: null, body: "Bump" },
  ]);
  assert.equal(notes.length, 1);
});

test("lemlist lead states never re-queue contacted leads", () => {
  assert.equal(mapLeadState(""), "queued");
  assert.equal(mapLeadState("scanned"), "queued");
  assert.equal(mapLeadState("emailsSent"), "finished");
  assert.equal(mapLeadState("emailsReplied"), "replied");
  assert.equal(mapLeadState("interested"), "replied");
  assert.equal(mapLeadState("emailsBounced"), "bounced");
  assert.equal(mapLeadState("emailsUnsubscribed"), "unsubscribed");
  assert.equal(htmlToText('<a href="https://x.com">site</a>'), "site (https://x.com)");
});
