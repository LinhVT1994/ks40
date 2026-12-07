-- Cộng đồng: each channel and group gets a workspace: plans and tasks (Kế hoạch), notes (Ghi chú) and one system prompt
-- (Prompt hệ thống, by its owner or an admin), which members' AIs read over MCP. Additions only.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'TASK_ASSIGNED';

-- The system prompt of a channel or group, written by its owner or an admin.
ALTER TABLE "FeedSpace" ADD COLUMN "systemPrompt" TEXT;

CREATE TYPE "FeedPlanStatus" AS ENUM ('ACTIVE', 'DONE');
CREATE TYPE "FeedTaskStatus" AS ENUM ('TODO', 'DOING', 'DONE');

CREATE TABLE "FeedPlan" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "dueAt" TIMESTAMP(3),
    "status" "FeedPlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" TEXT,
    "viaAi" BOOLEAN NOT NULL DEFAULT false,
    "aiClient" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeedPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FeedTask" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "planId" TEXT,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "status" "FeedTaskStatus" NOT NULL DEFAULT 'TODO',
    "assigneeId" TEXT,
    "dueAt" TIMESTAMP(3),
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "viaAi" BOOLEAN NOT NULL DEFAULT false,
    "aiClient" TEXT,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeedTask_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FeedDoc" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL DEFAULT '',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "updatedById" TEXT,
    "viaAi" BOOLEAN NOT NULL DEFAULT false,
    "aiClient" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FeedDoc_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FeedPlan_spaceId_status_createdAt_idx" ON "FeedPlan"("spaceId", "status", "createdAt");
CREATE INDEX "FeedTask_spaceId_status_idx" ON "FeedTask"("spaceId", "status");
CREATE INDEX "FeedTask_planId_order_idx" ON "FeedTask"("planId", "order");
CREATE INDEX "FeedTask_assigneeId_status_idx" ON "FeedTask"("assigneeId", "status");
CREATE INDEX "FeedDoc_spaceId_pinned_updatedAt_idx" ON "FeedDoc"("spaceId", "pinned", "updatedAt");

ALTER TABLE "FeedPlan" ADD CONSTRAINT "FeedPlan_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "FeedSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedPlan" ADD CONSTRAINT "FeedPlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedTask" ADD CONSTRAINT "FeedTask_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "FeedSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedTask" ADD CONSTRAINT "FeedTask_planId_fkey" FOREIGN KEY ("planId") REFERENCES "FeedPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedTask" ADD CONSTRAINT "FeedTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedTask" ADD CONSTRAINT "FeedTask_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedDoc" ADD CONSTRAINT "FeedDoc_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "FeedSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedDoc" ADD CONSTRAINT "FeedDoc_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FeedDoc" ADD CONSTRAINT "FeedDoc_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
