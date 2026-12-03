'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { startOfDay, subDays, eachDayOfInterval, format } from 'date-fns';

async function requireAdmin() {
  const session = await auth();
  const role    = (session?.user as { role?: string })?.role;
  if (role !== 'ADMIN') throw new Error('Unauthorized');
}

export async function getOverallGrowthAction() {
  await requireAdmin();

  const thirtyDaysAgo = subDays(new Date(), 30);

  const [articles, users, readActivity] = await Promise.all([
    db.article.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true },
    }),
    db.user.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true },
    }),
    db.readHistory.findMany({
      where: { readAt: { gte: thirtyDaysAgo } },
      select: { readAt: true },
    }),
  ]);

  // Generate date interval for the last 30 days
  const interval = eachDayOfInterval({
    start: thirtyDaysAgo,
    end:   new Date(),
  });

  const chartData = interval.map(date => {
    const dStr = format(date, 'yyyy-MM-dd');
    const articlesCount = articles.filter(a => format(a.createdAt, 'yyyy-MM-dd') === dStr).length;
    const usersCount    = users.filter(u => format(u.createdAt, 'yyyy-MM-dd') === dStr).length;
    const activityCount = readActivity.filter(r => format(r.readAt, 'yyyy-MM-dd') === dStr).length;

    return {
      date: format(date, 'dd/MM'),
      articles: articlesCount,
      users:    usersCount,
      activity: activityCount,
    };
  });

  return chartData;
}

export async function getEngagementMetricsAction() {
  await requireAdmin();

  const [totalArticles, totalViewsResult, totalLikes, totalComments] = await Promise.all([
    db.article.count(),
    db.article.aggregate({ _sum: { viewCount: true } }),
    db.like.count(),
    db.comment.count(),
  ]);

  const totalViews = totalViewsResult._sum.viewCount ?? 0;

  return {
    totalArticles,
    totalViews,
    totalLikes,
    totalComments,
    // Derived metrics
    likesPerView:    totalViews > 0 ? (totalLikes / totalViews) * 100 : 0,
    commentsPerView: totalViews > 0 ? (totalComments / totalViews) * 100 : 0,
  };
}

export async function getTopicPerformanceAction() {
  await requireAdmin();

  const topics = await db.topic.findMany({
    include: {
      _count: { select: { articles: true } },
      articles: { select: { viewCount: true, _count: { select: { likes: true, comments: true } } } },
    },
  });

  return topics.map(t => {
    const totalViews = t.articles.reduce((sum, a) => sum + a.viewCount, 0);
    const totalLikes = t.articles.reduce((sum, a) => sum + a._count.likes, 0);
    
    return {
      label:        t.label,
      articleCount: t._count.articles,
      totalViews,
      totalLikes,
      engagement:   t._count.articles > 0 ? (totalViews / t._count.articles) : 0,
      color:        t.color ?? '#3b82f6',
    };
  }).sort((a, b) => b.totalViews - a.totalViews);
}

export async function getDetailedContentStatsAction() {
  await requireAdmin();

  // Get top 20 articles with more details for analytics table
  return db.article.findMany({
    orderBy: { viewCount: 'desc' },
    take:    20,
    select: {
      id: true,
      title: true,
      slug: true,
      viewCount: true,
      publishedAt: true,
      topic: { select: { label: true, color: true } },
      _count: { select: { likes: true, comments: true, bookmarks: true } },
      author: { select: { name: true } },
    },
  });
}

// ── Traffic (PageView rows from /api/track) ───────────────────────────

export type TrafficAnalytics = {
  days: number;
  views: number;
  visitors: number;
  daily: { date: string; views: number; visitors: number }[];
  topPages: { path: string; views: number; visitors: number }[];
  referrers: { host: string; visits: number }[];
  devices: { device: string; views: number }[];
};

export async function getTrafficAnalyticsAction(days = 30): Promise<TrafficAnalytics> {
  await requireAdmin();
  const since = startOfDay(subDays(new Date(), days - 1));
  const where = { createdAt: { gte: since } };

  const [views, visitorRows, dailyRows, pageRows, refRows, deviceRows] = await Promise.all([
    db.pageView.count({ where }),
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT "visitorId") AS n FROM "PageView" WHERE "createdAt" >= ${since}`,
    db.$queryRaw<{ day: Date; views: bigint; visitors: bigint }[]>`
      SELECT date_trunc('day', "createdAt") AS day, COUNT(*) AS views, COUNT(DISTINCT "visitorId") AS visitors
      FROM "PageView" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 1`,
    db.$queryRaw<{ path: string; views: bigint; visitors: bigint }[]>`
      SELECT "path", COUNT(*) AS views, COUNT(DISTINCT "visitorId") AS visitors
      FROM "PageView" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
    db.pageView.groupBy({ by: ['referrer'], where: { ...where, referrer: { not: null } }, _count: { _all: true }, orderBy: { _count: { referrer: 'desc' } }, take: 8 }),
    db.pageView.groupBy({ by: ['device'], where, _count: { _all: true } }),
  ]);

  const byDay = new Map(dailyRows.map(r => [format(r.day, 'yyyy-MM-dd'), r]));
  const daily = eachDayOfInterval({ start: since, end: new Date() }).map(d => {
    const key = format(d, 'yyyy-MM-dd');
    const r = byDay.get(key);
    return { date: key, views: Number(r?.views ?? 0), visitors: Number(r?.visitors ?? 0) };
  });

  return {
    days,
    views,
    visitors: Number(visitorRows[0]?.n ?? 0),
    daily,
    topPages: pageRows.map(r => ({ path: r.path, views: Number(r.views), visitors: Number(r.visitors) })),
    referrers: refRows.map(r => ({ host: r.referrer!, visits: r._count._all })),
    devices: deviceRows.map(r => ({ device: r.device, views: r._count._all })).sort((a, b) => b.views - a.views),
  };
}

// ── Revenue (paid shop orders + paid consultations, VND) ─────────────────

export type RevenueAnalytics = {
  gross: number;
  platformFee: number;
  creatorShare: number;
  paidOut: number;
  owed: number;
  shop: { gross: number; fee: number; orders: number };
  consultations: { gross: number; fee: number; sessions: number };
  monthly: { month: string; shop: number; consultations: number; fee: number }[];
  topProducts: { title: string; sales: number; gross: number }[];
};

export async function getRevenueAnalyticsAction(months = 6): Promise<RevenueAnalytics> {
  await requireAdmin();

  // Money that actually came in: orders marked PAID; sessions with a payment confirmed and not refunded.
  const paidItems = { order: { status: 'PAID' as const } };
  const paidSessions = { paidAt: { not: null }, refundedAt: null, price: { gt: 0 } };
  const start = new Date(new Date().getFullYear(), new Date().getMonth() - (months - 1), 1);

  const [shopAgg, shopOrders, consAgg, payouts, items, sessions, products] = await Promise.all([
    db.orderItem.aggregate({ where: paidItems, _sum: { price: true, platformFee: true } }),
    db.order.count({ where: { status: 'PAID', total: { gt: 0 } } }),
    db.consultation.aggregate({ where: paidSessions, _sum: { price: true, platformFee: true }, _count: { _all: true } }),
    db.consultationPayout.aggregate({ _sum: { amount: true } }),
    db.orderItem.findMany({
      where: { ...paidItems, order: { status: 'PAID', paidAt: { gte: start } } },
      select: { price: true, platformFee: true, order: { select: { paidAt: true } } },
    }),
    db.consultation.findMany({ where: { ...paidSessions, paidAt: { gte: start } }, select: { price: true, platformFee: true, paidAt: true } }),
    db.orderItem.groupBy({ by: ['productId'], where: paidItems, _sum: { price: true }, _count: { _all: true }, orderBy: { _sum: { price: 'desc' } }, take: 5 }),
  ]);

  const monthKeys = Array.from({ length: months }, (_, i) => format(new Date(start.getFullYear(), start.getMonth() + i, 1), 'yyyy-MM'));
  const monthly = new Map(monthKeys.map(m => [m, { month: m, shop: 0, consultations: 0, fee: 0 }]));
  for (const it of items) {
    const m = it.order.paidAt && monthly.get(format(it.order.paidAt, 'yyyy-MM'));
    if (m) { m.shop += it.price; m.fee += it.platformFee; }
  }
  for (const c of sessions) {
    const m = c.paidAt && monthly.get(format(c.paidAt, 'yyyy-MM'));
    if (m) { m.consultations += c.price; m.fee += c.platformFee; }
  }

  const titles = new Map((await db.product.findMany({
    where: { id: { in: products.map(p => p.productId) } }, select: { id: true, title: true },
  })).map(p => [p.id, p.title]));

  const shopGross = shopAgg._sum.price ?? 0;
  const shopFee = shopAgg._sum.platformFee ?? 0;
  const consGross = consAgg._sum.price ?? 0;
  const consFee = consAgg._sum.platformFee ?? 0;
  const gross = shopGross + consGross;
  const platformFee = shopFee + consFee;
  const creatorShare = gross - platformFee;
  const paidOut = payouts._sum.amount ?? 0;

  return {
    gross, platformFee, creatorShare, paidOut, owed: Math.max(0, creatorShare - paidOut),
    shop: { gross: shopGross, fee: shopFee, orders: shopOrders },
    consultations: { gross: consGross, fee: consFee, sessions: consAgg._count._all },
    monthly: [...monthly.values()],
    topProducts: products.map(p => ({ title: titles.get(p.productId) ?? 'Sản phẩm đã xoá', sales: p._count._all, gross: p._sum.price ?? 0 })),
  };
}
