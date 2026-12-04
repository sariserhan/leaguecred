-- The slip being built on the Sports Intel admin page, one per admin, so the phone and the
-- computer show the same one. Only leg keys are kept; prices come from the page's own data.
CREATE TABLE IF NOT EXISTS "sports_intel_slips" (
  "user_id" text PRIMARY KEY NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
  "legs" jsonb NOT NULL CHECK (jsonb_typeof("legs") = 'array' AND jsonb_array_length("legs") <= 40),
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
