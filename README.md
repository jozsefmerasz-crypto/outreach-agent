# Outreach agent (arqsix · dotperspective)

A private dashboard and agent for Lemlist outreach:

- **Inbox**: every Lemlist reply (email and LinkedIn) in one place. Email replies to sending mailboxes
  (`jozsef.merasz@…`, `jozsef.m@…`, `joseph.m@…`, `remi.johnsen@…`, `remi.j@…`) are forwarded to the
  original inbox on arqsix.com or dotperspective.com (rules editable in Settings).
- **Campaigns**: live Lemlist stats per campaign (sent, opened, replied, interested, bounced, LinkedIn accepted).
- **Mailboxes**: connection, warm-up and deliverability score for every mailbox, checked hourly, with active Lemlist incidents.
- **Lead generation agent**:
  1. Every morning it searches the web for newly announced residential and commercial developments by large
     developers in the configured regions, plus the watchlist developers anywhere.
  2. For each project it researches the marketing and design directors (name, title, LinkedIn).
  3. Lemlist's email finder looks up their work email.
  4. Claude writes a short email and a LinkedIn note for the studio that fits best.
  5. **You approve** on the Approvals page. Only then is the lead added to that studio's Lemlist campaign.

## Stack

Next.js 15 (App Router) · Postgres (Supabase) with Drizzle · Claude API (`claude-opus-5-5`, web search tool) ·
Lemlist API · Resend (forwarding) · Vercel Cron.

## Lemlist campaign setup (once per studio)

Create one campaign per studio with these steps, using the custom variables the agent fills in:

1. Email step: subject `{{emailSubject}}`, body `Hi {{firstName}},<br><br>{{emailBody}}` + your signature.
2. LinkedIn invite step with note `{{linkedinNote}}`.
3. Any follow-ups you like.

Then pick the campaign for each studio in **Settings**. Test with one lead before scaling up.

## Schedules (vercel.json)

| Path | When | What |
|---|---|---|
| `/api/cron/discover` | daily 04:00 UTC (08:00 Dubai) | find new projects |
| `/api/cron/tick` | every 15 min | research contacts, find emails, write drafts |
| `/api/cron/monitor` | every 5 min | pull replies, forward them, hourly mailbox check |

## Local development

```bash
cp .env.example .env.local   # fill in values
npm install
npm run db:migrate
npm run dev
```

## Deploy

1. Supabase: create a project in the Frankfurt region (functions run in Vercel's `fra1`), copy the "Session pooler" connection string into `DATABASE_URL`.
2. Vercel (Pro, needed for commercial use and long-running agent steps): import this repo, add the env vars from `.env.example`.
3. Database tables are created automatically on each deploy (`vercel-build` runs `drizzle-kit migrate`).
4. Domain: add `agent.arqsixstudio.com` in Vercel, then in GoDaddy DNS add a `CNAME` record `agent` → `cname.vercel-dns.com`.
5. Resend: verify `notify.arqsixstudio.com` (DNS records in GoDaddy) and set `FORWARD_FROM`.

## Own sender (beta): replacing Lemlist

Campaigns can now run from our own Google Workspace mailboxes (nav: **Own sender**). Lemlist keeps working alongside
until we switch. The full plan: domains, mailboxes, campaigns, warm-up, health monitoring and lead generation.

- **Sending mailboxes**: connect each mailbox with Google (Gmail API). Daily cap (default 30) and a minimum
  gap between sends per mailbox.
- **Campaigns**: sequences of email and LinkedIn steps with delays, a sending window in each lead's time zone,
  variables, fallbacks (`{{firstName|there}}`) and variations (`{Hi|Hello}`). A follow-up without a subject replies in the same thread.
- **Verified only**: every address is checked (MillionVerifier or ZeroBounce) and only `valid` ones are emailed.
  Catch-all and unknown are held. A CSV `emailStatus` column of `valid`/`deliverable` counts as already verified.
- **LinkedIn steps** (visit, invite with note, message) become tasks on **LinkedIn tasks** with the profile link
  and the text ready. Press Done and the sequence moves on.
- Replies stop the sequence; bounces and unsubscribes go on a global suppression list. Every email has an
  unsubscribe link and a one-click `List-Unsubscribe` header.
- `/api/cron/send` runs every 5 minutes: sync replies and bounces, verify, send.

### One-time Google setup

1. Google Cloud console: create a project, enable the **Gmail API**, configure the OAuth consent screen (External),
   and create an OAuth client of type *Web application* with redirect URI `https://<APP_URL>/api/google/callback`.
2. In each sending domain's Workspace Admin console: Security > Access and data control > API controls >
   Manage third-party app access > add the OAuth client ID as **Trusted**. This lets the mailboxes grant the
   Gmail scopes without Google's app verification.
3. Set `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `EMAIL_VERIFIER`,
   `EMAIL_VERIFIER_API_KEY` in Vercel.
4. Sending mailboxes > Connect a Google mailbox, sign in as the sending address.
5. Test: one campaign, 3 mailboxes, your own addresses as leads.
