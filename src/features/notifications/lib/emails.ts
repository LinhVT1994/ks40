import { SITE_URL } from '@/lib/seo';
import type { ConsultationEmail } from '@/lib/email';
import { renderMarkdown } from '@/features/mcp/server/view-markdown';
import { drawCards, placeCards, type EmailCard } from './link-cards';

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

/** Inline styles for what renderMarkdown makes: many mail apps ignore a stylesheet. */
const BODY_STYLE: Record<string, string> = {
  p: 'margin:0 0 14px;font-size:16px;line-height:1.7;color:#424245;',
  h2: 'margin:26px 0 10px;font-size:20px;line-height:1.3;font-weight:700;letter-spacing:-0.01em;color:#1d1d1f;',
  h3: 'margin:22px 0 8px;font-size:17px;line-height:1.35;font-weight:600;color:#1d1d1f;',
  h4: 'margin:18px 0 6px;font-size:16px;line-height:1.4;font-weight:600;color:#1d1d1f;',
  ul: 'margin:0 0 14px;padding-left:22px;', ol: 'margin:0 0 14px;padding-left:22px;',
  li: 'margin:0 0 6px;font-size:16px;line-height:1.7;color:#424245;',
  a: 'color:#0071e3;text-decoration:underline;', strong: 'font-weight:600;color:#1d1d1f;',
  img: 'display:block;width:100%;max-width:456px;height:auto;margin:6px 0;border:0;border-radius:14px;',
  blockquote: 'margin:0 0 14px;padding:2px 0 2px 14px;border-left:3px solid #0071e3;',
  hr: 'margin:24px 0;border:0;border-top:1px solid #e5e5ea;',
  code: 'padding:2px 5px;border-radius:5px;background:#f5f5f7;font-family:Menlo,Consolas,monospace;font-size:14px;',
  pre: 'margin:0 0 14px;padding:14px;border-radius:12px;background:#f5f5f7;white-space:pre-wrap;overflow-wrap:anywhere;',
  table: 'width:100%;margin:0 0 14px;border-collapse:collapse;',
  th: 'padding:8px;border-bottom:1px solid #d2d2d7;text-align:left;font-size:14px;color:#1d1d1f;',
  td: 'padding:8px;border-bottom:1px solid #e5e5ea;font-size:14px;color:#424245;',
};
// What the writer typed is escaped by renderMarkdown, so every tag met here is one it made.
const styled = (html: string) => html.replace(/<([a-z][a-z0-9]*)(?=[\s>])/g, (tag, name: string) => (BODY_STYLE[name] ? `${tag} style="${BODY_STYLE[name]}"` : tag));

export type Broadcast = { subject: string; content: string; ctaLabel?: string; ctaUrl?: string };

/** An email an admin writes for many people (Studio → Thông báo → Gửi email). `content` is Markdown; `cards` are its link cards (emailCards). */
export function broadcastEmail({ subject, content, ctaLabel, ctaUrl }: Broadcast, cards: Record<string, EmailCard> = {}): Omit<ConsultationEmail, 'to' | 'footerLink'> {
  const { content: markdown, placed } = placeCards(content, cards);
  const html = styled(renderMarkdown(markdown));
  const text = html.replace(/\uE000\d+\uE000/g, '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return {
    subject,
    heading: subject,
    lines: [],
    bodyHtml: drawCards(html, placed),
    preheader: text.replace(/\s+/g, ' ').trim(),
    ctaUrl: ctaUrl?.trim() ? absolute(ctaUrl.trim()) : undefined,
    ctaLabel: ctaLabel?.trim() || undefined,
    footer: 'Bạn nhận email này vì có tài khoản trên Lenote.dev.',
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
