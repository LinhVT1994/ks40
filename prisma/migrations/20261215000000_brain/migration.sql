-- Lenote Brain: each user's projects (found again by fingerprints), chat sessions, JSON records and logs.

-- CreateEnum
CREATE TYPE "BrainLogLevel" AS ENUM ('DEBUG', 'INFO', 'WARN', 'ERROR');

-- CreateTable
CREATE TABLE "BrainProject" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainFingerprint" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainFingerprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainSession" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "BrainSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sessionId" TEXT,
    "kind" TEXT,
    "data" JSONB NOT NULL,
    "size" INTEGER NOT NULL,
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrainLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sessionId" TEXT,
    "level" "BrainLogLevel" NOT NULL DEFAULT 'INFO',
    "message" TEXT NOT NULL,
    "source" TEXT,
    "data" JSONB,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrainProject_userId_lastActiveAt_idx" ON "BrainProject"("userId", "lastActiveAt");

-- CreateIndex
CREATE INDEX "BrainFingerprint_projectId_idx" ON "BrainFingerprint"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "BrainFingerprint_userId_value_key" ON "BrainFingerprint"("userId", "value");

-- CreateIndex
CREATE INDEX "BrainSession_projectId_lastAt_idx" ON "BrainSession"("projectId", "lastAt");

-- CreateIndex
CREATE UNIQUE INDEX "BrainSession_projectId_key_key" ON "BrainSession"("projectId", "key");

-- CreateIndex
CREATE INDEX "BrainRecord_projectId_createdAt_idx" ON "BrainRecord"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "BrainRecord_projectId_kind_createdAt_idx" ON "BrainRecord"("projectId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "BrainRecord_sessionId_createdAt_idx" ON "BrainRecord"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "BrainRecord_userId_idx" ON "BrainRecord"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BrainRecord_projectId_dedupeKey_key" ON "BrainRecord"("projectId", "dedupeKey");

-- CreateIndex
CREATE INDEX "BrainLog_projectId_at_idx" ON "BrainLog"("projectId", "at");

-- CreateIndex
CREATE INDEX "BrainLog_projectId_level_at_idx" ON "BrainLog"("projectId", "level", "at");

-- CreateIndex
CREATE INDEX "BrainLog_sessionId_at_idx" ON "BrainLog"("sessionId", "at");

-- CreateIndex
CREATE INDEX "BrainLog_userId_idx" ON "BrainLog"("userId");

-- CreateIndex
CREATE INDEX "BrainLog_createdAt_idx" ON "BrainLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BrainLog_projectId_dedupeKey_key" ON "BrainLog"("projectId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "BrainProject" ADD CONSTRAINT "BrainProject_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainFingerprint" ADD CONSTRAINT "BrainFingerprint_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainFingerprint" ADD CONSTRAINT "BrainFingerprint_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BrainProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainSession" ADD CONSTRAINT "BrainSession_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BrainProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainRecord" ADD CONSTRAINT "BrainRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainRecord" ADD CONSTRAINT "BrainRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BrainProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainRecord" ADD CONSTRAINT "BrainRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BrainSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainLog" ADD CONSTRAINT "BrainLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainLog" ADD CONSTRAINT "BrainLog_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "BrainProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrainLog" ADD CONSTRAINT "BrainLog_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BrainSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
