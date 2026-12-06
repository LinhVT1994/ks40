-- Lenote Brain: files stored in a project (bytes in private storage, group "brain").

-- CreateTable
CREATE TABLE "BrainFile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sessionId" TEXT,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "kind" TEXT,
    "note" TEXT,
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrainFile_projectId_createdAt_idx" ON "BrainFile"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "BrainFile_sessionId_createdAt_idx" ON "BrainFile"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "BrainFile_userId_idx" ON "BrainFile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BrainFile_projectId_dedupeKey_key" ON "BrainFile"("projectId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "BrainFile" ADD CONSTRAINT "BrainFile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainFile" ADD CONSTRAINT "BrainFile_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BrainProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainFile" ADD CONSTRAINT "BrainFile_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BrainSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

