import React from 'react';
import { FileText, Users, Eye, MessageCircle, type LucideIcon } from 'lucide-react';

type StatsCardsProps = {
  totalArticles: number;
  totalUsers: number;
  totalViews: number;
  newCommentsToday: number;
};

const full = (n: number) => n.toLocaleString('vi-VN');

function short(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.', ',')}M`;
  if (n >= 10_000)    return `${(n / 1_000).toFixed(1).replace('.', ',')}k`;
  return full(n);
}

export type StatTile = { label: string; value: number; icon?: LucideIcon; tint?: string; sub?: string };

/** The Studio's number tiles: label with a tinted icon, one big figure, an optional note. Used across admin pages. */
export function StatGrid({ stats }: { stats: StatTile[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
      {stats.map(stat => {
        const Icon = stat.icon;
        return (
          <div key={stat.label} className="ui-admin-card ui-stat-card px-5 py-4 md:px-6 md:py-5">
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
              {Icon && <Icon className={`h-4 w-4 ${stat.tint ?? 'text-primary'}`} aria-hidden="true" />} {stat.label}
            </p>
            <p className="mt-2 font-display text-[2rem] font-semibold leading-none tracking-tight text-ink tabular-nums md:text-[2.5rem]"
              title={full(stat.value)}>
              {short(stat.value)}
            </p>
            {stat.sub && <p className="mt-2 text-xs text-muted">{stat.sub}</p>}
          </div>
        );
      })}
    </div>
  );
}

export default function StatsCards({ totalArticles, totalUsers, totalViews, newCommentsToday }: StatsCardsProps) {
  return (
    <StatGrid stats={[
      { label: 'Bài viết',          value: totalArticles,    icon: FileText,      tint: 'text-primary' },
      { label: 'Người dùng',        value: totalUsers,       icon: Users,         tint: 'text-emerald-500' },
      { label: 'Lượt xem',          value: totalViews,       icon: Eye,           tint: 'text-violet-500' },
      { label: 'Bình luận hôm nay', value: newCommentsToday, icon: MessageCircle, tint: 'text-orange-500' },
    ]} />
  );
}
