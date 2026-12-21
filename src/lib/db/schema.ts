import {
  pgTable, serial, text, integer, timestamp, boolean, jsonb, uniqueIndex, index,
} from "drizzle-orm/pg-core";

/** Key/value settings (brands, regions, target titles). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Developers the agent always watches, wherever they build. */
export const developers = pgTable("developers", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  website: text("website"),
  hq: text("hq"),
  notes: text("notes"),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("developers_name_idx").on(t.name)]);

/**
 * Project lifecycle:
 * new -> researching -> contacts_found | no_contacts ; user can set skipped.
 */
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  dedupeKey: text("dedupe_key").notNull(),
  name: text("name").notNull(),
  developer: text("developer").notNull(),
  developerDomain: text("developer_domain"),
  city: text("city"),
  country: text("country"),
  region: text("region"),
  projectType: text("project_type"),
  announcedOn: text("announced_on"),
  summary: text("summary"),
  sourceUrl: text("source_url"),
  sourceTitle: text("source_title"),
  recommendedBrand: text("recommended_brand"),
  fitReason: text("fit_reason"),
  relevance: integer("relevance").default(5).notNull(),
  status: text("status").default("new").notNull(),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("projects_dedupe_idx").on(t.dedupeKey), index("projects_status_idx").on(t.status)]);

/**
 * Contact enrichment lifecycle:
 * pending -> enriching -> found | not_found | failed | skipped
 */
export const contacts = pgTable("contacts", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  title: text("title"),
  role: text("role"), // marketing | design | other
  company: text("company"),
  companyDomain: text("company_domain"),
  linkedinUrl: text("linkedin_url"),
  sourceUrl: text("source_url"),
  confidence: text("confidence"),
  email: text("email"),
  emailStatus: text("email_status"),
  enrichmentId: text("enrichment_id"),
  enrichStatus: text("enrich_status").default("pending").notNull(),
  enrichError: text("enrich_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("contacts_project_idx").on(t.projectId), index("contacts_enrich_idx").on(t.enrichStatus)]);

/**
 * Draft lifecycle: pending -> approved -> pushed | push_failed ; or rejected.
 * Nothing leaves the platform until the user approves.
 */
export const drafts = pgTable("drafts", {
  id: serial("id").primaryKey(),
  contactId: integer("contact_id").notNull().references(() => contacts.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  brand: text("brand").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  linkedinNote: text("linkedin_note"),
  status: text("status").default("pending").notNull(),
  lemlistLeadId: text("lemlist_lead_id"),
  lemlistCampaignId: text("lemlist_campaign_id"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [index("drafts_status_idx").on(t.status), uniqueIndex("drafts_contact_idx").on(t.contactId)]);

/** Agent activity log shown on the dashboard. */
export const runs = pgTable("runs", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // discover | contacts | enrich | draft | push
  status: text("status").default("running").notNull(), // running | ok | error
  summary: text("summary"),
  detail: jsonb("detail"),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export type Project = typeof projects.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Draft = typeof drafts.$inferSelect;
export type Developer = typeof developers.$inferSelect;
export type Run = typeof runs.$inferSelect;

/** Replies received in Lemlist (email and LinkedIn), polled from the activities API. */
export const replies = pgTable("replies", {
  id: serial("id").primaryKey(),
  activityId: text("activity_id").notNull(),
  channel: text("channel").notNull(), // email | linkedin
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  campaignId: text("campaign_id"),
  campaignName: text("campaign_name"),
  leadId: text("lead_id"),
  contactId: text("contact_id"),
  leadEmail: text("lead_email"),
  leadName: text("lead_name"),
  leadCompany: text("lead_company"),
  fromEmail: text("from_email"),
  mailbox: text("mailbox"), // our sending address that received the reply
  subject: text("subject"),
  bodyHtml: text("body_html"),
  forwardTo: text("forward_to"),
  forwardStatus: text("forward_status").default("pending").notNull(), // pending | sent | skipped | failed
  forwardError: text("forward_error"),
  forwardedAt: timestamp("forwarded_at", { withTimezone: true }),
  read: boolean("read").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("replies_activity_idx").on(t.activityId), index("replies_received_idx").on(t.receivedAt)]);

/** Periodic snapshot of every Lemlist mailbox's health. */
export const mailboxSnapshots = pgTable("mailbox_snapshots", {
  id: serial("id").primaryKey(),
  takenAt: timestamp("taken_at", { withTimezone: true }).defaultNow().notNull(),
  data: jsonb("data").notNull(),
});

export type Reply = typeof replies.$inferSelect;

/* ------------------------------------------------------------------ */
/* Own sending engine (phase 1): replaces Lemlist campaigns.           */
/* ------------------------------------------------------------------ */

/**
 * A Google Workspace mailbox we send from, connected with Google OAuth (Gmail API).
 * status: connected | paused | error | disconnected
 * The refresh token is stored encrypted (see src/lib/crypto.ts), never in plain text.
 */
export const mailboxes = pgTable("mailboxes", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  fromName: text("from_name").notNull(),
  domain: text("domain").notNull(),
  brand: text("brand"), // arqsix | dotperspective
  signatureHtml: text("signature_html"),
  refreshTokenEnc: text("refresh_token_enc"),
  dailyLimit: integer("daily_limit").default(30).notNull(),
  minGapSeconds: integer("min_gap_seconds").default(300).notNull(),
  status: text("status").default("disconnected").notNull(),
  statusReason: text("status_reason"),
  lastHistoryId: text("last_history_id"), // Gmail history cursor for reply/bounce sync
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("mailboxes_email_idx").on(t.email)]);

/**
 * status: draft | active | paused | finished
 * Sending window is in the lead's time zone (falls back to campaign time zone).
 */
export const campaigns = pgTable("campaigns", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  brand: text("brand"),
  status: text("status").default("draft").notNull(),
  timezone: text("timezone").default("Europe/Oslo").notNull(),
  windowStart: text("window_start").default("08:30").notNull(), // HH:MM local
  windowEnd: text("window_end").default("16:30").notNull(),
  sendDays: jsonb("send_days").$type<number[]>().default([1, 2, 3, 4, 5]).notNull(), // 0 = Sunday
  stopOnReply: boolean("stop_on_reply").default(true).notNull(),
  trackOpens: boolean("track_opens").default(false).notNull(),
  /** Lemlist campaign id this was imported from, if any. */
  importedFrom: text("imported_from"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * One step of a sequence. kind: email | linkedin_visit | linkedin_invite | linkedin_message | manual.
 * Non-email steps become tasks for a person (shown on the Tasks page with the profile link and the text ready).
 * delayDays counts from the previous step (0 for the first). An email step with an empty
 * subject replies in the same thread as the previous email.
 */
export const campaignSteps = pgTable("campaign_steps", {
  id: serial("id").primaryKey(),
  campaignId: integer("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  kind: text("kind").default("email").notNull(),
  delayDays: integer("delay_days").default(0).notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
}, (t) => [uniqueIndex("campaign_steps_pos_idx").on(t.campaignId, t.position)]);

export const campaignMailboxes = pgTable("campaign_mailboxes", {
  campaignId: integer("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  mailboxId: integer("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("campaign_mailboxes_pk").on(t.campaignId, t.mailboxId)]);

/**
 * A lead inside a campaign.
 * status: queued | active | task | replied | bounced | unsubscribed | finished | paused | failed | invalid_email
 * "task" = waiting for a person to do a LinkedIn/manual step (see tasks).
 * The lead keeps one mailbox for the whole sequence so follow-ups stay in one thread.
 */
export const campaignLeads = pgTable("campaign_leads", {
  id: serial("id").primaryKey(),
  campaignId: integer("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  company: text("company"),
  timezone: text("timezone"),
  variables: jsonb("variables").$type<Record<string, string>>().default({}).notNull(),
  sourceUrl: text("source_url"),
  lawfulBasis: text("lawful_basis").default("legitimate_interest").notNull(),
  linkedinUrl: text("linkedin_url"),
  /** Email verification. Only "valid" is ever sent to. unverified | valid | risky | invalid */
  emailCheck: text("email_check").default("unverified").notNull(),
  emailCheckDetail: text("email_check_detail"),
  emailCheckedAt: timestamp("email_checked_at", { withTimezone: true }),
  contactId: integer("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  draftId: integer("draft_id").references(() => drafts.id, { onDelete: "set null" }),
  mailboxId: integer("mailbox_id").references(() => mailboxes.id, { onDelete: "set null" }),
  status: text("status").default("queued").notNull(),
  nextStep: integer("next_step").default(0).notNull(), // position of the next step to run
  nextAt: timestamp("next_at", { withTimezone: true }), // earliest time the next step may run
  threadId: text("thread_id"), // Gmail thread id after the first send
  lastMessageId: text("last_message_id"), // RFC 822 Message-ID for In-Reply-To
  firstSubject: text("first_subject"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("campaign_leads_email_idx").on(t.campaignId, t.email),
  index("campaign_leads_due_idx").on(t.status, t.nextAt),
]);

/** Every email we send, and every reply or bounce we detect. direction: out | in ; kind: step | reply | bounce */
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  campaignLeadId: integer("campaign_lead_id").references(() => campaignLeads.id, { onDelete: "set null" }),
  mailboxId: integer("mailbox_id").notNull().references(() => mailboxes.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(),
  kind: text("kind").notNull(),
  stepPosition: integer("step_position"),
  gmailId: text("gmail_id"),
  threadId: text("thread_id"),
  messageId: text("message_id"),
  fromEmail: text("from_email"),
  toEmail: text("to_email"),
  subject: text("subject"),
  body: text("body"),
  label: text("label"), // reply class: interested | not_interested | ooo | wrong_person | unsubscribe
  at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("messages_mailbox_at_idx").on(t.mailboxId, t.at), uniqueIndex("messages_gmail_idx").on(t.mailboxId, t.gmailId)]);

/** A LinkedIn or manual step waiting for a person. status: open | done | skipped */
export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  campaignLeadId: integer("campaign_lead_id").notNull().references(() => campaignLeads.id, { onDelete: "cascade" }),
  stepPosition: integer("step_position").notNull(),
  kind: text("kind").notNull(),
  body: text("body"),
  owner: text("owner"), // sender name of the lead's campaign mailbox, so Josi and Remi see their own
  status: text("status").default("open").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).defaultNow().notNull(),
  doneAt: timestamp("done_at", { withTimezone: true }),
}, (t) => [index("tasks_status_idx").on(t.status, t.dueAt), uniqueIndex("tasks_lead_step_idx").on(t.campaignLeadId, t.stepPosition)]);

export type Task = typeof tasks.$inferSelect;

/** Never email these again, in any campaign. Domains are stored as "@example.com". */
export const suppressions = pgTable("suppressions", {
  id: serial("id").primaryKey(),
  value: text("value").notNull(), // lower-cased email or @domain
  reason: text("reason").notNull(), // unsubscribed | bounced | manual | complaint
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [uniqueIndex("suppressions_value_idx").on(t.value)]);

export type Mailbox = typeof mailboxes.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;
export type CampaignStep = typeof campaignSteps.$inferSelect;
export type CampaignLead = typeof campaignLeads.$inferSelect;
export type Message = typeof messages.$inferSelect;
