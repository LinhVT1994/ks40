-- AlterTable
ALTER TABLE "ConsultationSettings" ADD COLUMN     "packages" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "payoutAccount" JSONB;

-- AlterTable
ALTER TABLE "Consultation" ADD COLUMN     "packageName" TEXT,
ADD COLUMN     "platformFee" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ConsultationPayout" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsultationPayout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConsultationPayout_hostId_paidAt_idx" ON "ConsultationPayout"("hostId", "paidAt");

-- AddForeignKey
ALTER TABLE "ConsultationPayout" ADD CONSTRAINT "ConsultationPayout_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Payouts are positive amounts; fees never exceed the price.
ALTER TABLE "ConsultationPayout" ADD CONSTRAINT "ConsultationPayout_amount_check" CHECK ("amount" > 0);
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_platformFee_check" CHECK ("platformFee" >= 0 AND "platformFee" <= "price");
