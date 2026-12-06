-- CreateTable
CREATE TABLE "BrainMemoryLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "condition" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainMemoryLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrainMemoryLink_toId_idx" ON "BrainMemoryLink"("toId");

-- CreateIndex
CREATE INDEX "BrainMemoryLink_userId_idx" ON "BrainMemoryLink"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BrainMemoryLink_fromId_toId_relation_key" ON "BrainMemoryLink"("fromId", "toId", "relation");

-- AddForeignKey
ALTER TABLE "BrainMemoryLink" ADD CONSTRAINT "BrainMemoryLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainMemoryLink" ADD CONSTRAINT "BrainMemoryLink_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "BrainMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainMemoryLink" ADD CONSTRAINT "BrainMemoryLink_toId_fkey" FOREIGN KEY ("toId") REFERENCES "BrainMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

