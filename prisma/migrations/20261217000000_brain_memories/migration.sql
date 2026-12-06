-- CreateTable
CREATE TABLE "BrainMemory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT,
    "sessionId" TEXT,
    "scopeKey" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'note',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrainMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrainMemory_userId_updatedAt_idx" ON "BrainMemory"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "BrainMemory_projectId_updatedAt_idx" ON "BrainMemory"("projectId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BrainMemory_userId_scopeKey_key" ON "BrainMemory"("userId", "scopeKey");

-- AddForeignKey
ALTER TABLE "BrainMemory" ADD CONSTRAINT "BrainMemory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainMemory" ADD CONSTRAINT "BrainMemory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BrainProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainMemory" ADD CONSTRAINT "BrainMemory_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BrainSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

