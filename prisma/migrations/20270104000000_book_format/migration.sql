CREATE TYPE "BookFormat" AS ENUM ('MARKDOWN', 'DESIGN', 'LATEX');
ALTER TABLE "Book" ADD COLUMN "format" "BookFormat" NOT NULL DEFAULT 'MARKDOWN';

-- Books already written one way keep it: any chapter in LaTeX makes a LaTeX book, else any designed chapter a designed one.
UPDATE "Book" b SET "format" = 'LATEX' WHERE EXISTS (SELECT 1 FROM "Chapter" c WHERE c."bookId" = b.id AND c."latex" IS NOT NULL);
UPDATE "Book" b SET "format" = 'DESIGN' WHERE b."format" = 'MARKDOWN' AND EXISTS (SELECT 1 FROM "Chapter" c WHERE c."bookId" = b.id AND c."design" IS NOT NULL);
