-- CreateEnum
CREATE TYPE "NotesPlan" AS ENUM ('MONTH', 'YEAR');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "notesPremiumUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "NotesPlanOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" "NotesPlan" NOT NULL,
    "amount" INTEGER NOT NULL,
    "paymentCode" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "paymentReportedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "paymentConfirmedById" TEXT,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotesPlanOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotesPlanOrder_paymentCode_key" ON "NotesPlanOrder"("paymentCode");

-- CreateIndex
CREATE INDEX "NotesPlanOrder_userId_createdAt_idx" ON "NotesPlanOrder"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "NotesPlanOrder_status_createdAt_idx" ON "NotesPlanOrder"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "NotesPlanOrder" ADD CONSTRAINT "NotesPlanOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

