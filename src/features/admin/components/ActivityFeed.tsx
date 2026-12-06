"use client";

import React, { useSyncExternalStore } from 'react';
import { UserPlus, FileText, MessageSquare, Star, Bell, Brain, ChevronRight } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import Link from 'next/link';
import type { Activity } from '@prisma/client';

export type ActivityWithActor = Activity & {
  actor?: { name: string; image: string | null; email: string } | null;
};

const TYPE_CONFIG: Record<string, { icon: React.ElementType, color: string, bg: string }> = {
  USER_REGISTERED:   { icon: UserPlus,      color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  ARTICLE_PUBLISHED: { icon: FileText,      color: 'text-blue-500',    bg: 'bg-blue-500/10' },
  COMMENT_POSTED:    { icon: MessageSquare, color: 'text-violet-500',  bg: 'bg-violet-500/10' },
  USER_UPGRADED:     { icon: Star,          color: 'text-amber-500',   bg: 'bg-amber-500/10' },
  SYSTEM_ALERT:      { icon: Bell,          color: 'text-rose-500',    bg: 'bg-rose-500/10' },
  BRAIN_ADMIN_ACCESS: { icon: Brain,        color: 'text-teal-500',    bg: 'bg-teal-500/10' },
};

const noopSubscribe = () => () => {};

function renderMessage(msg: string) {
  const parts = msg.split(/\*\*(.*?)\*\*/g);
  return parts.map((part, i) =>
    i % 2 === 1
      ? <span key={i} className="font-semibold text-ink">{part}</span>
      : <span key={i}>{part}</span>
  );
}

export default function ActivityFeed({ activities = [] }: { activities: ActivityWithActor[] }) {
  // Relative times depend on the viewer's clock: render them only in the browser.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  return (
    <section className="ui-admin-card pb-2" aria-labelledby="activity-heading">
      <div className="ui-admin-card-head">
        <h3 id="activity-heading">Hoạt động gần đây</h3>
        <Link href="/admin/activity">Xem tất cả <ChevronRight className="h-3.5 w-3.5" /></Link>
      </div>
      <div>
        {activities.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-muted">Không có hoạt động nào.</div>
        ) : (
          activities.map((activity) => {
            const config = TYPE_CONFIG[activity.type] || TYPE_CONFIG.SYSTEM_ALERT;
            const Icon = config.icon;
            
            const content = (
              <div className="ui-admin-row !items-start">
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${config.bg}`}>
                  <Icon className={`w-4 h-4 ${config.color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] leading-snug text-ink/80">
                    {renderMessage(activity.message)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {mounted ? formatDistanceToNow(new Date(activity.createdAt), { addSuffix: true, locale: vi }) : ''}
                  </p>
                </div>
              </div>
            );

            if (activity.link) {
              return (
                <Link key={activity.id} href={activity.link} className="block group">
                  {content}
                </Link>
              );
            }

            return <div key={activity.id}>{content}</div>;
          })
        )}
      </div>
    </section>
  );
}
