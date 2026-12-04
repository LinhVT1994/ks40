import 'server-only';

import { SITE_URL } from '@/lib/seo';
import { sourceLabel } from '@/lib/traffic-source';
import { ANALYTICS_RANGES, getWriterAnalytics, type AnalyticsRange, type ArticlePerformance } from '@/features/member/server/analytics';
import { ToolInputError, optInt, optString, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { ARTICLE_UI } from './ui';

/*
 * The writer's analytics, the same numbers as /analytics on the site (getWriterAnalytics), for Claude
 * and for the view, which draws them like the site's page: range switch, tiles, daily views, per-article
 * rows, sources and devices.
 */

const DEVICE_LABEL: Record<string, string> = { desktop: 'Máy tính', mobile: 'Điện thoại', tablet: 'Máy tính bảng' };

const row = (a: ArticlePerformance) => ({
  id: a.id, title: a.title, slug: a.slug, topic: a.topic.label, pinned: a.pinned,
  publishedAt: a.publishedAt?.toISOString() ?? null,
  views: a.views, visitors: a.visitors, signups: a.signups, likes: a.likes, comments: a.comments, bookmarks: a.bookmarks,
  totalViews: a.totalViews, readers: a.readers, completion: a.completion, rating: a.rating, ratingCount: a.ratingCount,
});

export type AnalyticsView = {
  kind: 'analytics';
  days: AnalyticsRange;
  url: string;
  focus: ReturnType<typeof row> | null;
  totals: { views: number; visitors: number; signups: number; likes: number; comments: number; bookmarks: number; previousViews: number };
  daily: { date: string; label: string; views: number; visitors: number }[];
  articles: ReturnType<typeof row>[];
  referrers: { label: string; visits: number }[];
  devices: { device: string; label: string; views: number }[];
};

const num = (n: number) => n.toLocaleString('vi-VN');
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function analyticsTool(viewer: Viewer): Tool {
  return {
    name: 'get_writing_analytics',
    title: 'Phân tích bài viết',
    ui: ARTICLE_UI,
    outputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['analytics'] } }, required: ['kind'] },
    description: 'Hiệu suất các bài đã đăng của tài khoản (như trang Phân tích trên Lenote): lượt xem, người đọc, đăng ký mới, thích, bình luận theo 7/30/90 ngày, lượt xem theo ngày, từng bài, nguồn truy cập và thiết bị. Truyền article (id) để xem riêng một bài.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', enum: [...ANALYTICS_RANGES], default: 30, description: 'Khoảng thời gian: 7, 30 hoặc 90 ngày.' },
        article: { type: 'string', description: 'Id một bài đã đăng của bạn (từ list_my_articles) để xem riêng bài đó.' },
      },
      additionalProperties: false,
    },
    async run(args) {
      if (!viewer.isWriter) throw new ToolInputError('Phân tích chỉ dành cho tài khoản người viết.');
      const asked = optInt(args, 'days', 1, 365, 30);
      const days = (ANALYTICS_RANGES.find(d => d === asked) ?? 30) as AnalyticsRange;
      const article = optString(args, 'article', 50);
      const data = await getWriterAnalytics(viewer.id, days, article || undefined);
      if (!data) throw new ToolInputError(`"${article}" không phải bài đã đăng của bạn. Dùng list_my_articles để lấy id bài đã đăng.`);

      const view: AnalyticsView = {
        kind: 'analytics', days,
        url: `${SITE_URL}/analytics?days=${days}${article ? `&article=${article}` : ''}`,
        focus: data.focus && row(data.focus),
        totals: data.totals,
        daily: data.daily,
        articles: data.articles.map(row),
        referrers: data.referrers.map(r => ({ label: sourceLabel(r.host), visits: r.visits })),
        devices: data.devices.map(d => ({ device: d.device, label: DEVICE_LABEL[d.device] ?? d.device, views: d.views })),
      };

      const t = data.totals;
      const change = t.previousViews ? ` (${t.views >= t.previousViews ? '+' : '−'}${Math.abs(Math.round(((t.views - t.previousViews) / t.previousViews) * 100))}% so với kỳ trước)` : '';
      const lines = [
        data.focus ? `# ${data.focus.title}: ${days} ngày qua` : `# Hiệu suất ${data.articles.length} bài đã đăng: ${days} ngày qua`,
        `- Lượt xem: ${num(t.views)}${change} · Người đọc: ${num(t.visitors)} · Đăng ký mới: ${num(t.signups)}`,
        `- Thích: ${num(t.likes)} · Lưu: ${num(t.bookmarks)} · Bình luận: ${num(t.comments)}`,
        ...(data.focus ? [
          `- Tổng lượt xem từ khi đăng: ${num(data.focus.totalViews)} · Đọc hết bài: ${data.focus.completion === null ? '—' : pct(data.focus.completion)} · Đánh giá: ${data.focus.rating === null ? '—' : `${data.focus.rating.toFixed(1)} (${data.focus.ratingCount})`}`,
        ] : [
          '', '## Từng bài (theo lượt xem)',
          ...data.articles.slice(0, 10).map((a, i) => `${i + 1}. ${a.title}: ${num(a.views)} xem, ${num(a.likes)} thích, ${num(a.comments)} bình luận${a.completion === null ? '' : `, ${pct(a.completion)} đọc hết`} (id: ${a.id})`),
        ]),
        ...(data.referrers.length ? ['', `Nguồn: ${data.referrers.slice(0, 5).map(r => `${sourceLabel(r.host)} ${num(r.visits)}`).join(', ')}`] : []),
        ...(data.devices.length ? [`Thiết bị: ${data.devices.map(d => `${DEVICE_LABEL[d.device] ?? d.device} ${num(d.views)}`).join(', ')}`] : []),
        '', view.url,
      ];
      return { ...text(lines.join('\n')), structuredContent: view };
    },
  };
}
