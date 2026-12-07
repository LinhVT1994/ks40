-- Cộng đồng: questions with a chosen answer (lời giải).
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ANSWER_ACCEPTED';

ALTER TABLE "FeedPost" ADD COLUMN "question" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FeedPost" ADD COLUMN "answerId" TEXT;

CREATE UNIQUE INDEX "FeedPost_answerId_key" ON "FeedPost"("answerId");
CREATE INDEX "FeedPost_question_answerId_createdAt_idx" ON "FeedPost"("question", "answerId", "createdAt");

ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "FeedComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
