import { SITE_URL } from '@/lib/seo';
import type { ConsultationEmail } from '@/lib/email';

/** Notification kinds that can also arrive by email, each with its own switch in Settings → Thông báo. */
export type EmailKind = 'likes' | 'replies' | 'reviews';

export const EMAIL_KIND_LABEL: Record<EmailKind, string> = {
  likes: 'lượt thích',
  replies: 'bình luận và trả lời',
  reviews: 'đánh giá',
};

const SETTINGS_URL = `${SITE_URL}/settings?tab=notifications`;
const absolute = (link: string) => (/^https?:\/\//.test(link) ? link : `${SITE_URL}${link.startsWith('/') ? '' : '/'}${link}`);

/** The email twin of an in-app notification: same title and message, a button to the same place. */
export function notificationEmail({ to, kind, title, message, link }: {
  to: string; kind: EmailKind; title: string; message?: string; link?: string;
}): ConsultationEmail {
  return {
    to,
    subject: title,
    heading: title,
    lines: message ? [message] : [],
    ctaUrl: absolute(link ?? '/notifications'),
    ctaLabel: kind === 'likes' ? 'Xem bài viết' : kind === 'replies' ? 'Xem bình luận' : 'Xem đánh giá',
    footer: `Bạn nhận email này vì đã bật email báo ${EMAIL_KIND_LABEL[kind]} trên Lenote.dev.`,
    footerLink: { label: 'Tắt loại email này', url: SETTINGS_URL },
  };
}

export type DigestArticle = { title: string; slug: string; authorName: string; readTime?: number | null; summary?: string | null; image?: string | null };

/** Daily or weekly summary of new articles from the authors the reader follows. */
export function digestEmail({ to, frequency, articles }: { to: string; frequency: 'DAILY' | 'WEEKLY'; articles: DigestArticle[] }): ConsultationEmail {
  const span = frequency === 'DAILY' ? 'hôm nay' : 'tuần này';
  return {
    to,
    subject: `${articles.length} bài mới ${span} từ những tác giả bạn theo dõi`,
    heading: `Bài mới ${span}`,
    lines: [`Những tác giả bạn theo dõi vừa đăng **${articles.length} bài viết mới**.`],
    items: articles.map(a => ({
      title: a.title,
      url: `${SITE_URL}/article/${a.slug}`,
      meta: [a.authorName, a.readTime ? `${a.readTime} phút đọc` : null].filter(Boolean).join(' · '),
      summary: a.summary ?? undefined,
      // Uploaded thumbnail, else the article's generated share card (always exists).
      image: a.image || `${SITE_URL}/og/article/${a.slug}`,
    })),
    ctaUrl: `${SITE_URL}/`,
    ctaLabel: 'Đọc trên Lenote',
    footer: `Bạn nhận email tóm tắt ${frequency === 'DAILY' ? 'mỗi ngày' : 'mỗi tuần'} vì đang theo dõi các tác giả này.`,
    footerLink: { label: 'Đổi tần suất hoặc tắt email tóm tắt', url: SETTINGS_URL },
  };
}
