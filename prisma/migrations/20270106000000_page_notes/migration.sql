-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "collapsed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "path" TEXT,
ADD COLUMN     "x" DOUBLE PRECISION,
ADD COLUMN     "y" DOUBLE PRECISION;

-- CreateIndex
CREATE INDEX "Note_userId_path_idx" ON "Note"("userId", "path");

