-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "trialDays" INTEGER;

-- CreateTable
CREATE TABLE "ProductTrial" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "device" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductTrial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductTrial_productId_userId_key" ON "ProductTrial"("productId", "userId");

-- CreateIndex
CREATE INDEX "ProductTrial_productId_device_idx" ON "ProductTrial"("productId", "device");

-- CreateIndex
CREATE INDEX "ProductTrial_userId_idx" ON "ProductTrial"("userId");

-- AddForeignKey
ALTER TABLE "ProductTrial" ADD CONSTRAINT "ProductTrial_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductTrial" ADD CONSTRAINT "ProductTrial_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
