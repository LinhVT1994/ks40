-- Cộng đồng: files in a group's workspace (tab Tệp), kept in private storage and served only to the group's members.
-- Additions only.
-- CreateTable
CREATE TABLE "FeedFile" (
    "id" TEXT NOT NULL,
    "spaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeedFile_storageKey_key" ON "FeedFile"("storageKey");

-- CreateIndex
CREATE INDEX "FeedFile_spaceId_createdAt_idx" ON "FeedFile"("spaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "FeedFile" ADD CONSTRAINT "FeedFile_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "FeedSpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedFile" ADD CONSTRAINT "FeedFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

