-- Slips the admin follows on the Sports Intel page (from Picks or Model slips), tracked on its
-- Following tab until every leg settles. Each leg is kept whole (game, pick, price), so a slip is
-- still shown after its games leave the page's board; results are written back as the page settles
-- them from ESPN's scores. Stopping a follow stamps stopped_at, so the record stays.
CREATE TABLE IF NOT EXISTS "sports_intel_follows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
  "source" text NOT NULL CHECK ("source" IN ('picks', 'model')),
  "title" text NOT NULL CHECK (char_length("title") BETWEEN 1 AND 120),
  "legs" jsonb NOT NULL CHECK (jsonb_typeof("legs") = 'array' AND jsonb_array_length("legs") BETWEEN 1 AND 40),
  "results" jsonb DEFAULT '{}'::jsonb NOT NULL CHECK (jsonb_typeof("results") = 'object'),
  "followed_at" timestamp with time zone DEFAULT now() NOT NULL,
  "stopped_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sports_intel_follows_user_idx" ON "sports_intel_follows" ("user_id", "followed_at");
