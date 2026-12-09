-- Đội AI (/tools/teams): teams of bots that hand work to each other, and their members. Additions only.
-- CreateTable
CREATE TABLE "AiTeam" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "outcome" TEXT,
    "topicId" TEXT,
    "authorId" TEXT,
    "status" "ArticleStatus" NOT NULL DEFAULT 'PUBLISHED',
    "reviewNote" TEXT,
    "copyCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiTeamMember" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "handoff" TEXT,

    CONSTRAINT "AiTeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiTeam_slug_key" ON "AiTeam"("slug");

-- CreateIndex
CREATE INDEX "AiTeam_status_createdAt_idx" ON "AiTeam"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AiTeam_topicId_idx" ON "AiTeam"("topicId");

-- CreateIndex
CREATE INDEX "AiTeam_authorId_idx" ON "AiTeam"("authorId");

-- CreateIndex
CREATE INDEX "AiTeamMember_teamId_order_idx" ON "AiTeamMember"("teamId", "order");

-- AddForeignKey
ALTER TABLE "AiTeam" ADD CONSTRAINT "AiTeam_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTeam" ADD CONSTRAINT "AiTeam_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTeamMember" ADD CONSTRAINT "AiTeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "AiTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Cross-talk between bots and graph positions
ALTER TABLE "AiTeam" ADD COLUMN "layout" JSONB,
ADD COLUMN "links" JSONB;

ALTER TABLE "AiTeamMember" ADD COLUMN "posX" DOUBLE PRECISION,
ADD COLUMN "posY" DOUBLE PRECISION;
