-- The phrase an article targets in search; drives the keyword checks in the SEO tab. Not shown on the page.
ALTER TABLE "Article" ADD COLUMN "focusKeyword" TEXT;
ALTER TABLE "Article" ADD CONSTRAINT "Article_focusKeyword_len" CHECK ("focusKeyword" IS NULL OR char_length("focusKeyword") <= 100);
