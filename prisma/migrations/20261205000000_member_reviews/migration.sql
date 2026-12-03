-- CreateTable
CREATE TABLE "MemberReview" (
    "id" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "consultationId" TEXT,
    "score" SMALLINT NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberReview_authorId_consultationId_key" ON "MemberReview"("authorId", "consultationId");
CREATE INDEX "MemberReview_subjectId_createdAt_idx" ON "MemberReview"("subjectId", "createdAt");
-- Buyer reviews (no session): one per author and subject.
CREATE UNIQUE INDEX "MemberReview_buyer_once" ON "MemberReview"("authorId", "subjectId") WHERE "consultationId" IS NULL;

-- AddForeignKey
ALTER TABLE "MemberReview" ADD CONSTRAINT "MemberReview_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberReview" ADD CONSTRAINT "MemberReview_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MemberReview" ADD CONSTRAINT "MemberReview_consultationId_fkey" FOREIGN KEY ("consultationId") REFERENCES "Consultation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MemberReview" ADD CONSTRAINT "MemberReview_score_check" CHECK ("score" BETWEEN 1 AND 5);
ALTER TABLE "MemberReview" ADD CONSTRAINT "MemberReview_comment_check" CHECK (char_length("comment") BETWEEN 10 AND 1000);
ALTER TABLE "MemberReview" ADD CONSTRAINT "MemberReview_not_self_check" CHECK ("authorId" <> "subjectId");
