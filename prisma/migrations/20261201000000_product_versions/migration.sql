-- CreateEnum
CREATE TYPE "ProductTier" AS ENUM ('STANDARD', 'FULL');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "fullPrice" INTEGER;

-- AlterTable
ALTER TABLE "ProductFile" ADD COLUMN     "removedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "tier" "ProductTier" NOT NULL DEFAULT 'FULL';

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "tier" "ProductTier" NOT NULL DEFAULT 'FULL',
ADD COLUMN     "upgrade" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProductRelease" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductRelease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ProductFileToProductRelease" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ProductFileToProductRelease_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "ProductRelease_productId_createdAt_idx" ON "ProductRelease"("productId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductRelease_productId_version_key" ON "ProductRelease"("productId", "version");

-- CreateIndex
CREATE INDEX "_ProductFileToProductRelease_B_index" ON "_ProductFileToProductRelease"("B");

-- AddForeignKey
ALTER TABLE "ProductRelease" ADD CONSTRAINT "ProductRelease_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProductFileToProductRelease" ADD CONSTRAINT "_ProductFileToProductRelease_A_fkey" FOREIGN KEY ("A") REFERENCES "ProductFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProductFileToProductRelease" ADD CONSTRAINT "_ProductFileToProductRelease_B_fkey" FOREIGN KEY ("B") REFERENCES "ProductRelease"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bounds the app enforces as well
ALTER TABLE "ProductRelease" ADD CONSTRAINT "ProductRelease_version_check" CHECK (char_length("version") BETWEEN 1 AND 20);
ALTER TABLE "Product" ADD CONSTRAINT "Product_fullPrice_check" CHECK ("fullPrice" IS NULL OR "fullPrice" > "price");
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_upgrade_check" CHECK (NOT "upgrade" OR "tier" = 'FULL');
