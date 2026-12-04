-- Readers' donations to authors, paid by bank transfer with a payment code (LD…) and settled with the monthly payouts.
-- CreateTable
CREATE TABLE "Donation" (
    "id" TEXT NOT NULL,
    "donorId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "articleId" TEXT,
    "amount" INTEGER NOT NULL,
    "platformFee" INTEGER NOT NULL DEFAULT 0,
    "message" TEXT,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "paymentCode" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "paymentReportedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "paymentConfirmedById" TEXT,
    "cancelReason" TEXT,
    "refundedAt" TIMESTAMP(3),
    "payoutId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Donation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Donation_paymentCode_key" ON "Donation"("paymentCode");

-- CreateIndex
CREATE INDEX "Donation_recipientId_createdAt_idx" ON "Donation"("recipientId", "createdAt");

-- CreateIndex
CREATE INDEX "Donation_donorId_createdAt_idx" ON "Donation"("donorId", "createdAt");

-- CreateIndex
CREATE INDEX "Donation_status_createdAt_idx" ON "Donation"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Donation_payoutId_idx" ON "Donation"("payoutId");

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_donorId_fkey" FOREIGN KEY ("donorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "ConsultationPayout"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Amounts in VND; a message is at most 300 characters.
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_amount_check" CHECK ("amount" > 0 AND "platformFee" >= 0 AND "platformFee" <= "amount");
ALTER TABLE "Donation" ADD CONSTRAINT "Donation_message_len" CHECK ("message" IS NULL OR char_length("message") <= 300);
