-- A cover picture for each community channel or group, set by its owner (or an admin). Only adds a nullable column.

-- AlterTable
ALTER TABLE "FeedSpace" ADD COLUMN "coverImage" TEXT;
