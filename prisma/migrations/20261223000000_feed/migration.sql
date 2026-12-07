-- Feed (/feed): members, or their AI over MCP, post Markdown and images to channels and groups.
-- Channels (FeedSpace.kind = CHANNEL) are made by admins and read by anyone; any member may post.
-- Groups (kind = GROUP) are made by members; only their members (FeedMember) read and post, joining by invite link.
-- Readers like posts (FeedPostLike) and comment on them (FeedComment). Hashtags in a post are kept in FeedPost.tags. Admins hide posts and comments (status).

-- CreateEnum
CREATE TYPE "FeedSpaceKind" AS ENUM ('CHANNEL', 'GROUP');

-- CreateEnum
CREATE TYPE "FeedMemberRole" AS ENUM ('OWNER', 'MEMBER');

-- CreateTable
CREATE TABLE "FeedSpace" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "kind" "FeedSpaceKind" NOT NULL,
    "ownerId" TEXT,
    "inviteCode" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedSpace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedMember" (
    "spaceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "FeedMemberRole" NOT NULL DEFAULT 'MEMBER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedMember_pkey" PRIMARY KEY ("spaceId","userId")
);

-- CreateTable
CREATE TABLE "FeedPost" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "images" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "viaAi" BOOLEAN NOT NULL DEFAULT false,
    "aiClient" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "CommentStatus" NOT NULL DEFAULT 'VISIBLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedPostLike" (
    "userId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedPostLike_pkey" PRIMARY KEY ("userId","postId")
);

-- CreateTable
CREATE TABLE "FeedComment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "viaAi" BOOLEAN NOT NULL DEFAULT false,
    "aiClient" TEXT,
    "status" "CommentStatus" NOT NULL DEFAULT 'VISIBLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeedSpace_slug_key" ON "FeedSpace"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "FeedSpace_inviteCode_key" ON "FeedSpace"("inviteCode");

-- CreateIndex
CREATE INDEX "FeedSpace_kind_archived_order_idx" ON "FeedSpace"("kind", "archived", "order");

-- CreateIndex
CREATE INDEX "FeedMember_userId_idx" ON "FeedMember"("userId");

-- CreateIndex
CREATE INDEX "FeedPost_spaceId_status_createdAt_idx" ON "FeedPost"("spaceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "FeedPost_status_createdAt_idx" ON "FeedPost"("status", "createdAt");

-- CreateIndex
CREATE INDEX "FeedPost_authorId_idx" ON "FeedPost"("authorId");

-- CreateIndex
CREATE INDEX "FeedPostLike_postId_idx" ON "FeedPostLike"("postId");

-- CreateIndex
CREATE INDEX "FeedComment_postId_createdAt_idx" ON "FeedComment"("postId", "createdAt");

-- CreateIndex
CREATE INDEX "FeedComment_authorId_idx" ON "FeedComment"("authorId");

-- AddForeignKey
ALTER TABLE "FeedSpace" ADD CONSTRAINT "FeedSpace_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedMember" ADD CONSTRAINT "FeedMember_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "FeedSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedMember" ADD CONSTRAINT "FeedMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "FeedSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPostLike" ADD CONSTRAINT "FeedPostLike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPostLike" ADD CONSTRAINT "FeedPostLike_postId_fkey" FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedComment" ADD CONSTRAINT "FeedComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedComment" ADD CONSTRAINT "FeedComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CreateIndex
CREATE INDEX "FeedPost_tags_idx" ON "FeedPost" USING GIN ("tags");

-- Starter channels, so the feed has somewhere to post on day one. Admins rename or add more in Studio → Feed.
INSERT INTO "FeedSpace" ("id", "slug", "name", "description", "icon", "kind", "order", "updatedAt") VALUES
  ('feed_chan_chung', 'chung', 'Chung', 'Chuyện gì cũng được: chia sẻ, hỏi đáp, cập nhật.', '💬', 'CHANNEL', 0, CURRENT_TIMESTAMP),
  ('feed_chan_ai', 'ai', 'AI & công cụ', 'Tin mới, mẹo dùng AI và công cụ hay.', '🤖', 'CHANNEL', 1, CURRENT_TIMESTAMP),
  ('feed_chan_bim', 'bim-xay-dung', 'BIM & Xây dựng', 'Revit, BIM, kết cấu và công trường.', '🏗️', 'CHANNEL', 2, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
