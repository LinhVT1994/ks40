-- Email broadcasts from Lenote (Studio → Thông báo → Gửi email): on by default, off through the link in each email.
ALTER TABLE "NotificationPrefs" ADD COLUMN IF NOT EXISTS "emailNews" BOOLEAN NOT NULL DEFAULT true;
