import { eventBus, EVENTS } from './bus';
import { db } from '@/lib/db';
import { ActivityType, NotificationType } from '@prisma/client';
import { pushToUser } from '@/lib/sse';
import { logger } from '@/lib/logger';

const log = logger.child({ module: 'events/listeners' });

// Dùng globalThis để flag này sống sót qua HMR re-evaluation
const g = global as typeof global & { _listenersRegistered?: boolean };

export function registerEventListeners() {
  if (g._listenersRegistered) return;
  g._listenersRegistered = true;

  log.info('Khởi tạo Event Listener');

  // ── 1. User đăng ký → ghi Activity (idempotent) ────────────
  eventBus.on(EVENTS.USER_REGISTERED, async (payload: { userId: string; name: string }) => {
    try {
      // Chỉ tạo 1 bản ghi duy nhất cho mỗi user — tránh duplicate khi listener bị đăng ký nhiều lần
      const existing = await db.activity.findFirst({
        where: { type: ActivityType.USER_REGISTERED, actorId: payload.userId },
      });
      if (existing) return;

      await db.activity.create({
        data: {
          type: ActivityType.USER_REGISTERED,
          message: `Người dùng mới **${payload.name}** vừa đăng ký tài khoản.`,
          actorId: payload.userId,
        },
      });
    } catch (error) {
      log.error({ err: error, event: EVENTS.USER_REGISTERED, userId: payload.userId }, 'Lỗi xử lý event');
    }
  });

  // ── 2. Bài viết được đăng → ghi Activity + notify all users ─
  eventBus.on(EVENTS.ARTICLE_PUBLISHED, async (payload: {
    articleId: string; slug: string; title: string; actorId: string; authorName: string;
  }) => {
    try {
      // Ghi activity log (idempotent theo link)
      const existingActivity = await db.activity.findFirst({
        where: { type: ActivityType.ARTICLE_PUBLISHED, link: `/article/${payload.slug}` },
      });
      if (!existingActivity) {
        await db.activity.create({
          data: {
            type: ActivityType.ARTICLE_PUBLISHED,
            message: `**${payload.authorName}** vừa xuất bản bài viết **"${payload.title}"**.`,
            actorId: payload.actorId,
            link: `/article/${payload.slug}`,
          },
        });
      }

      // Only the author's followers hear about a new article (and get it in their email digest).
      const users = (await db.follow.findMany({
        where: { followingId: payload.actorId, followerId: { not: payload.actorId }, follower: { status: 'ACTIVE' } },
        select: { followerId: true },
      })).map(f => ({ id: f.followerId }));
      if (users.length === 0) return;

      const base = {
        type:    NotificationType.NEW_ARTICLE,
        title:   `Bài viết mới: "${payload.title}"`,
        message: `${payload.authorName} vừa đăng bài mới`,
        link:    `/article/${payload.slug}`,
      };

      // createManyAndReturn cho phép lấy id ngay, không cần findMany lần hai
      const created = await db.notification.createManyAndReturn({
        data: users.map(u => ({ userId: u.id, ...base })),
      });

      // Push SSE song song — không đợi tuần tự
      for (const notif of created) {
        pushToUser(notif.userId, 'notification', notif);
      }
    } catch (error) {
      log.error({ err: error, event: EVENTS.ARTICLE_PUBLISHED, actorId: payload.actorId, articleSlug: payload.slug }, 'Lỗi xử lý event');
    }
  });

  // ── 3. Comment được đăng → ghi Activity ─────────────────────
  eventBus.on(EVENTS.COMMENT_POSTED, async (payload: {
    commentId: string; articleTitle: string; authorName: string; actorId: string; articleSlug: string;
  }) => {
    try {
      await db.activity.create({
        data: {
          type: ActivityType.COMMENT_POSTED,
          message: `**${payload.authorName}** vừa bình luận trong bài **"${payload.articleTitle}"**.`,
          actorId: payload.actorId,
          link: `/article/${payload.articleSlug}`,
        },
      });
    } catch (error) {
      log.error({ err: error, event: EVENTS.COMMENT_POSTED, actorId: payload.actorId, articleSlug: payload.articleSlug }, 'Lỗi xử lý event');
    }
  });
}
