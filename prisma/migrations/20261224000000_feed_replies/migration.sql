-- Replies on the community feed: a comment may answer another comment on the same post (one level deep).
-- And a notification type for @mentions there. Only adds: a nullable column, an index, a foreign key and an enum value.

-- AlterTable
ALTER TABLE "FeedComment" ADD COLUMN "parentId" TEXT;

-- CreateIndex
CREATE INDEX "FeedComment_parentId_idx" ON "FeedComment"("parentId");

-- AddForeignKey
ALTER TABLE "FeedComment" ADD CONSTRAINT "FeedComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "FeedComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'MENTION';
