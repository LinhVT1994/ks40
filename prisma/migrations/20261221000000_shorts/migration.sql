-- Shorts: short vertical videos, usually linked to an article: a YouTube Short embedded by id, or a video file uploaded to Lenote.
-- CreateTable
CREATE TABLE "Short" (
    "id" TEXT NOT NULL,
    "youtubeId" TEXT,
    "videoUrl" TEXT,
    "posterUrl" TEXT,
    "title" TEXT NOT NULL,
    "caption" TEXT,
    "articleId" TEXT,
    "topicId" TEXT,
    "authorId" TEXT NOT NULL,
    "status" "ArticleStatus" NOT NULL DEFAULT 'PUBLISHED',
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Short_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Short_status_publishedAt_idx" ON "Short"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "Short_articleId_idx" ON "Short"("articleId");

-- CreateIndex
CREATE INDEX "Short_topicId_idx" ON "Short"("topicId");

-- CreateIndex
CREATE INDEX "Short_authorId_idx" ON "Short"("authorId");

-- AddForeignKey
ALTER TABLE "Short" ADD CONSTRAINT "Short_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Short" ADD CONSTRAINT "Short_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Short" ADD CONSTRAINT "Short_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
