import React from 'react';
import { StatGrid } from './StatsCards';
import { MessageSquare, Eye, EyeOff, ShieldAlert } from 'lucide-react';

interface Props {
  counts: { all: number; visible: number; hidden: number; spam: number };
}

export default function CommentStatsCards({ counts }: Props) {
  return (
    <StatGrid stats={[
      { label: 'Tổng bình luận', value: counts.all,     icon: MessageSquare, tint: 'text-primary' },
      { label: 'Đang hiển thị',  value: counts.visible, icon: Eye,           tint: 'text-emerald-500' },
      { label: 'Đã ẩn',          value: counts.hidden,  icon: EyeOff,        tint: 'text-muted' },
      { label: 'Spam',           value: counts.spam,    icon: ShieldAlert,   tint: 'text-rose-500' },
    ]} />
  );
}
