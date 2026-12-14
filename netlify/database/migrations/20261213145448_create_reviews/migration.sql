CREATE TABLE "notes" (
	"id" serial PRIMARY KEY,
	"review_id" text NOT NULL,
	"body" text NOT NULL,
	"link" text DEFAULT '' NOT NULL,
	"happened_on" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" text PRIMARY KEY,
	"username" text NOT NULL,
	"year" integer NOT NULL,
	"rubric" text NOT NULL,
	"extra" text DEFAULT '' NOT NULL,
	"cache_key" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"stage" text DEFAULT 'queued' NOT NULL,
	"log" jsonb DEFAULT '[]' NOT NULL,
	"profile" jsonb,
	"stats" jsonb,
	"evidence" jsonb,
	"result" jsonb,
	"error" text,
	"model" text,
	"owner_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "notes_review_idx" ON "notes" ("review_id");--> statement-breakpoint
CREATE INDEX "reviews_cache_idx" ON "reviews" ("cache_key","status");--> statement-breakpoint
CREATE INDEX "reviews_created_idx" ON "reviews" ("created_at");--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_review_id_reviews_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE CASCADE;