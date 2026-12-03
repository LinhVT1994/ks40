-- AlterTable
ALTER TABLE "Consultation" ADD COLUMN "hiddenByHost" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "hiddenByGuest" BOOLEAN NOT NULL DEFAULT false;
