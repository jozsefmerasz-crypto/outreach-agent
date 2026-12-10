CREATE TABLE "mailbox_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "replies" (
	"id" serial PRIMARY KEY NOT NULL,
	"activity_id" text NOT NULL,
	"channel" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"campaign_id" text,
	"campaign_name" text,
	"lead_id" text,
	"contact_id" text,
	"lead_email" text,
	"lead_name" text,
	"lead_company" text,
	"from_email" text,
	"mailbox" text,
	"subject" text,
	"body_html" text,
	"forward_to" text,
	"forward_status" text DEFAULT 'pending' NOT NULL,
	"forward_error" text,
	"forwarded_at" timestamp with time zone,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "replies_activity_idx" ON "replies" USING btree ("activity_id");--> statement-breakpoint
CREATE INDEX "replies_received_idx" ON "replies" USING btree ("received_at");