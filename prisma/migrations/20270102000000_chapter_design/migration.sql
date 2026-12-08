-- Sách: chapters designed page by page (colours, pictures, text boxes), laid out by the author's AI and edited by the
-- author. The design is JSON on the chapter; Markdown chapters keep it null. Additions only.

-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN "design" JSONB;
