-- Cộng đồng: a group's feed shows when someone joins ("👋 X đã tham gia nhóm"), stored as a post with an event.
-- Additions only.
ALTER TABLE "FeedPost" ADD COLUMN IF NOT EXISTS "event" TEXT;
