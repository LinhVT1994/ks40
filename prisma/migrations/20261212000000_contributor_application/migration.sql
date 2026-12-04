-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ContributorStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ContributorApplication" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "topicIds" TEXT[],
    "description" TEXT NOT NULL,
    "status" "ContributorStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "ContributorApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ContributorApplication_userId_key" ON "ContributorApplication"("userId");
CREATE INDEX IF NOT EXISTS "ContributorApplication_status_createdAt_idx" ON "ContributorApplication"("status", "createdAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ContributorApplication" ADD CONSTRAINT "ContributorApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
