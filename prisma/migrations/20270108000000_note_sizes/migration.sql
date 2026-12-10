-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "textSize" TEXT,
ADD COLUMN     "width" INTEGER;

-- AlterTable
ALTER TABLE "NoteBoard" ADD COLUMN     "settings" JSONB;


-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "number" INTEGER;

-- Cards already on status boards get their numbers, in the order they were made.
UPDATE "Note" n SET "number" = r.k
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "path" ORDER BY "createdAt", "id") AS k FROM "Note" WHERE "path" LIKE '/notes/lanes/%') r
WHERE n."id" = r."id";

-- AlterTable
ALTER TABLE "NoteBoard" ADD COLUMN     "cardSeq" INTEGER NOT NULL DEFAULT 0;

-- Each status board's counter starts after the numbers its cards already have.
UPDATE "NoteBoard" b SET "cardSeq" = m.n
FROM (SELECT SUBSTRING("path" FROM 14) AS id, MAX("number") AS n FROM "Note" WHERE "path" LIKE '/notes/lanes/%' GROUP BY 1) m
WHERE b."id" = m.id;

-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "height" INTEGER;


-- CreateTable
CREATE TABLE "NoteDrawing" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "strokes" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NoteDrawing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NoteDrawing_userId_path_key" ON "NoteDrawing"("userId", "path");

-- AddForeignKey
ALTER TABLE "NoteDrawing" ADD CONSTRAINT "NoteDrawing_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CreateTable
CREATE TABLE "NotePage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "board" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "main" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotePage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotePage_userId_board_idx" ON "NotePage"("userId", "board");

-- AddForeignKey
ALTER TABLE "NotePage" ADD CONSTRAINT "NotePage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AlterTable
ALTER TABLE "NotePage" ADD COLUMN     "order" DOUBLE PRECISION NOT NULL DEFAULT 0;


-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "day" TEXT;

