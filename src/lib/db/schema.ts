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
