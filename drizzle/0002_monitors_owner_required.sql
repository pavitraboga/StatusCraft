-- CONTRACT step: every monitor must now have an owner.
-- Hand-written guard: if the backfill hasn't run, stop with a clear message
-- instead of Postgres's generic "column contains null values" error.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "monitors" WHERE "user_id" IS NULL) THEN
    RAISE EXCEPTION 'Some monitors have no owner. Sign up, then run: npm run db:claim -- you@example.com';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "monitors" ALTER COLUMN "user_id" SET NOT NULL;
