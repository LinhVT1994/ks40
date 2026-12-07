-- Cộng đồng: when a question's answer was chosen, so the "your answer was chosen" event no longer follows updatedAt
-- (which also moves when a post is hidden or shown again). Additions only; answers already chosen keep their updatedAt.
ALTER TABLE "FeedPost" ADD COLUMN IF NOT EXISTS "answeredAt" TIMESTAMP(3);
UPDATE "FeedPost" SET "answeredAt" = "updatedAt" WHERE "answerId" IS NOT NULL AND "answeredAt" IS NULL;
