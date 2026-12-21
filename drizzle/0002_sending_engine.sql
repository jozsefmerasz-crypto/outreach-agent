CREATE TABLE "campaign_leads" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaign_id" integer NOT NULL,
	"email" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"company" text,
	"timezone" text,
	"variables" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source_url" text,
	"lawful_basis" text DEFAULT 'legitimate_interest' NOT NULL,
	"linkedin_url" text,
	"email_check" text DEFAULT 'unverified' NOT NULL,
	"email_check_detail" text,
	"email_checked_at" timestamp with time zone,
	"contact_id" integer,
	"draft_id" integer,
	"mailbox_id" integer,
	"status" text DEFAULT 'queued' NOT NULL,
	"next_step" integer DEFAULT 0 NOT NULL,
	"next_at" timestamp with time zone,
	"thread_id" text,
	"last_message_id" text,
	"first_subject" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaign_mailboxes" (
	"campaign_id" integer NOT NULL,
	"mailbox_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaign_steps" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaign_id" integer NOT NULL,
	"position" integer NOT NULL,
	"kind" text DEFAULT 'email' NOT NULL,
	"delay_days" integer DEFAULT 0 NOT NULL,
	"subject" text,
	"body" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"timezone" text DEFAULT 'Europe/Oslo' NOT NULL,
	"window_start" text DEFAULT '08:30' NOT NULL,
	"window_end" text DEFAULT '16:30' NOT NULL,
	"send_days" jsonb DEFAULT '[1,2,3,4,5]'::jsonb NOT NULL,
	"stop_on_reply" boolean DEFAULT true NOT NULL,
	"track_opens" boolean DEFAULT false NOT NULL,
	"imported_from" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mailboxes" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"from_name" text NOT NULL,
	"domain" text NOT NULL,
	"brand" text,
	"signature_html" text,
	"refresh_token_enc" text,
	"daily_limit" integer DEFAULT 30 NOT NULL,
	"min_gap_seconds" integer DEFAULT 300 NOT NULL,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"status_reason" text,
	"last_history_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaign_lead_id" integer,
	"mailbox_id" integer NOT NULL,
	"direction" text NOT NULL,
	"kind" text NOT NULL,
	"step_position" integer,
	"gmail_id" text,
	"thread_id" text,
	"message_id" text,
	"from_email" text,
	"to_email" text,
	"subject" text,
	"body" text,
	"label" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppressions" (
	"id" serial PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"campaign_lead_id" integer NOT NULL,
	"step_position" integer NOT NULL,
	"kind" text NOT NULL,
	"body" text,
	"owner" text,
	"status" text DEFAULT 'open' NOT NULL,
	"due_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "campaign_leads" ADD CONSTRAINT "campaign_leads_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_leads" ADD CONSTRAINT "campaign_leads_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_leads" ADD CONSTRAINT "campaign_leads_draft_id_drafts_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."drafts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_leads" ADD CONSTRAINT "campaign_leads_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_mailboxes" ADD CONSTRAINT "campaign_mailboxes_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_mailboxes" ADD CONSTRAINT "campaign_mailboxes_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "campaign_steps" ADD CONSTRAINT "campaign_steps_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_campaign_lead_id_campaign_leads_id_fk" FOREIGN KEY ("campaign_lead_id") REFERENCES "public"."campaign_leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_mailbox_id_mailboxes_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailboxes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_campaign_lead_id_campaign_leads_id_fk" FOREIGN KEY ("campaign_lead_id") REFERENCES "public"."campaign_leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_leads_email_idx" ON "campaign_leads" USING btree ("campaign_id","email");--> statement-breakpoint
CREATE INDEX "campaign_leads_due_idx" ON "campaign_leads" USING btree ("status","next_at");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_mailboxes_pk" ON "campaign_mailboxes" USING btree ("campaign_id","mailbox_id");--> statement-breakpoint
CREATE UNIQUE INDEX "campaign_steps_pos_idx" ON "campaign_steps" USING btree ("campaign_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "mailboxes_email_idx" ON "mailboxes" USING btree ("email");--> statement-breakpoint
CREATE INDEX "messages_mailbox_at_idx" ON "messages" USING btree ("mailbox_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_gmail_idx" ON "messages" USING btree ("mailbox_id","gmail_id");--> statement-breakpoint
CREATE UNIQUE INDEX "suppressions_value_idx" ON "suppressions" USING btree ("value");--> statement-breakpoint
CREATE INDEX "tasks_status_idx" ON "tasks" USING btree ("status","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_lead_step_idx" ON "tasks" USING btree ("campaign_lead_id","step_position");