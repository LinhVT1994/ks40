-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "canonicalUrl" TEXT,
ADD COLUMN     "ogImage" TEXT,
ADD COLUMN     "seoDescription" TEXT,
ADD COLUMN     "seoTitle" TEXT;


-- Guard rails the app also enforces.
ALTER TABLE "Article" ADD CONSTRAINT "Article_seoTitle_check" CHECK ("seoTitle" IS NULL OR char_length("seoTitle") BETWEEN 1 AND 100);
ALTER TABLE "Article" ADD CONSTRAINT "Article_seoDescription_check" CHECK ("seoDescription" IS NULL OR char_length("seoDescription") BETWEEN 1 AND 300);
ALTER TABLE "Article" ADD CONSTRAINT "Article_canonicalUrl_check" CHECK ("canonicalUrl" IS NULL OR "canonicalUrl" ~ '^https://');
