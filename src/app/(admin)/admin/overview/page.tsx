import React from 'react';
import Link from 'next/link';
import { ChevronRight, FileClock, ShoppingBag, Wallet } from 'lucide-react';
import { auth } from '@/auth';
import AdminHeader from '@/features/admin/components/AdminHeader';
import StatsCards from '@/features/admin/components/StatsCards';
import ActivityFeed from '@/features/admin/components/ActivityFeed';
import TopArticles from '@/features/admin/components/TopArticles';
import TopAuthors from '@/features/admin/components/TopAuthors';
import { getAdminStatsAction, getTopArticlesAction, getTopAuthorsAction } from '@/features/admin/actions/stats';
import { getRecentActivityAction } from '@/features/admin/actions/activity';

const TZ = 'Asia/Ho_Chi_Minh';

function greeting(now: Date) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(now));
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export default async function AdminDashboardPage() {
  const [session, stats, activities, topArticles, topAuthors] = await Promise.all([
    auth(),
    getAdminStatsAction(),
    getRecentActivityAction({ limit: 5 }),
    getTopArticlesAction(5),
    getTopAuthorsAction(5),
  ]);

  const now = new Date();
  const firstName = session?.user?.name?.trim().split(/\s+/).pop() || 'bạn';
  const today = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).format(now);

  const todo = [
    { href: '/admin/documents?tab=pending', icon: FileClock, label: 'Bài viết chờ duyệt', count: stats.pendingArticles, tint: 'text-amber-500 bg-amber-500/10' },
    { href: '/admin/payments', icon: Wallet, label: 'Lịch tư vấn chờ thanh toán', count: stats.awaitingPayments, tint: 'text-primary bg-primary/10' },
    { href: '/admin/payments?queue=orders', icon: ShoppingBag, label: 'Đơn hàng chờ xác nhận', count: stats.awaitingOrders, tint: 'text-emerald-500 bg-emerald-500/10' },
  ];
  const todoTotal = todo.reduce((n, t) => n + t.count, 0);

  return (
    <>
      <AdminHeader breadcrumb={[{ label: 'Studio', href: '/admin/overview' }, { label: 'Tổng quan' }]} />
      <div className="mx-auto w-full max-w-[1400px] flex-1 p-4 md:p-6 lg:p-8 space-y-6 md:space-y-8">
        <div>
          <p className="text-[13px] font-semibold capitalize text-muted">{today}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink md:text-[2.5rem] md:leading-tight">
            {greeting(now)}, {firstName}.
          </h1>
          <p className="mt-1.5 text-[15px] text-muted">
            {todoTotal > 0 ? <>Có <strong className="font-semibold text-ink">{todoTotal} việc</strong> đang chờ bạn xử lý.</> : 'Mọi thứ đều ổn, không có việc nào đang chờ.'}
          </p>
        </div>

        <StatsCards
          totalArticles={stats.totalArticles}
          totalUsers={stats.totalUsers}
          totalViews={stats.totalViews}
          newCommentsToday={stats.newCommentsToday}
        />

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3 xl:gap-8">
          <div className="space-y-6 xl:col-span-2 xl:space-y-8">
            <TopArticles articles={topArticles} />
          </div>
          <div className="space-y-6 xl:space-y-8">
            <section className="ui-admin-card pb-2" aria-labelledby="todo-heading">
              <div className="ui-admin-card-head"><h3 id="todo-heading">Cần xử lý</h3></div>
              <ul>
                {todo.map(t => (
                  <li key={t.href}>
                    <Link href={t.href} className="ui-admin-row">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${t.tint}`}><t.icon className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink">{t.label}</span>
                      <span className={`min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-semibold tabular-nums ${t.count > 0 ? 'bg-primary text-white' : 'bg-ink/[0.06] text-muted'}`}>{t.count}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted/60" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <ActivityFeed activities={activities} />
            <TopAuthors authors={topAuthors} />
          </div>
        </div>
      </div>
    </>
  );
}
