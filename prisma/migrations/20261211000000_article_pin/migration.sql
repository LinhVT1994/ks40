-- AlterTable
ALTER TABLE "Article" ADD COLUMN IF NOT EXISTS "pinnedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Article_authorId_pinnedAt_idx" ON "Article"("authorId", "pinnedAt");
