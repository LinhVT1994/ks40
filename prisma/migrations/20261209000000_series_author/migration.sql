-- Writers can own series; admin-curated series keep authorId NULL.
ALTER TABLE "Series" ADD COLUMN "authorId" TEXT;
CREATE INDEX "Series_authorId_idx" ON "Series"("authorId");
ALTER TABLE "Series" ADD CONSTRAINT "Series_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
