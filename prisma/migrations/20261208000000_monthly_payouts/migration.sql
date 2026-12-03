-- AlterTable
ALTER TABLE "ConsultationPayout" ADD COLUMN "period" TEXT;

-- CreateIndex (NULL periods, i.e. one-off payouts, never collide)
CREATE UNIQUE INDEX "ConsultationPayout_hostId_period_key" ON "ConsultationPayout"("hostId", "period");

ALTER TABLE "ConsultationPayout" ADD CONSTRAINT "ConsultationPayout_period_format" CHECK ("period" IS NULL OR "period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

-- Which payout settled each paid session and shop sale.
ALTER TABLE "Consultation" ADD COLUMN "payoutId" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "payoutId" TEXT;
CREATE INDEX "Consultation_payoutId_idx" ON "Consultation"("payoutId");
CREATE INDEX "OrderItem_payoutId_idx" ON "OrderItem"("payoutId");
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "ConsultationPayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "ConsultationPayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;
