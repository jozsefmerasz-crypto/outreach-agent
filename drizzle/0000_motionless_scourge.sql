CREATE TABLE "contacts" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"full_name" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"title" text,
	"role" text,
	"company" text,
	"company_domain" text,
	"linkedin_url" text,
	"source_url" text,
	"confidence" text,
	"email" text,
	"email_status" text,
	"enrichment_id" text,
	"enrich_status" text DEFAULT 'pending' NOT NULL,
	"enrich_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "developers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"website" text,
	"hq" text,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drafts" (
	"id" serial PRIMARY KEY NOT NULL,
	"contact_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"brand" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"linkedin_note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"lemlist_lead_id" text,
	"lemlist_campaign_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"dedupe_key" text NOT NULL,
	"name" text NOT NULL,
	"developer" text NOT NULL,
	"developer_domain" text,
	"city" text,
	"country" text,
	"region" text,
	"project_type" text,
	"announced_on" text,
	"summary" text,
	"source_url" text,
	"source_title" text,
	"recommended_brand" text,
	"fit_reason" text,
	"relevance" integer DEFAULT 5 NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"summary" text,
	"detail" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contacts_project_idx" ON "contacts" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "contacts_enrich_idx" ON "contacts" USING btree ("enrich_status");--> statement-breakpoint
CREATE UNIQUE INDEX "developers_name_idx" ON "developers" USING btree ("name");--> statement-breakpoint
CREATE INDEX "drafts_status_idx" ON "drafts" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "drafts_contact_idx" ON "drafts" USING btree ("contact_id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_dedupe_idx" ON "projects" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "projects_status_idx" ON "projects" USING btree ("status");