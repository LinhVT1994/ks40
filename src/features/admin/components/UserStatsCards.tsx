import React from 'react';
import { StatGrid } from './StatsCards';
import { Users, UserCheck, UserX, Crown } from 'lucide-react';
import { User } from '@/features/admin/data/users';

interface Props {
  users: User[];
}

export default function UserStatsCards({ users }: Props) {
  const total = users.length;
  const active = users.filter(u => u.status === 'active').length;
  const locked = users.filter(u => u.status === 'locked').length;
  const premium = users.filter(u => u.role === 'Premium' || u.role === 'Admin').length;

  const pct = (n: number) => total > 0 ? Math.round((n / total) * 100) : 0;

  return (
    <StatGrid stats={[
      { label: 'Tổng thành viên', value: total,   icon: Users,     tint: 'text-primary' },
      { label: 'Đang hoạt động',  value: active,  icon: UserCheck, tint: 'text-emerald-500', sub: `${pct(active)}% thành viên` },
      { label: 'Đã khoá',         value: locked,  icon: UserX,     tint: 'text-rose-500',    sub: `${pct(locked)}% thành viên` },
      { label: 'Premium / Admin', value: premium, icon: Crown,     tint: 'text-amber-500',   sub: `${pct(premium)}% thành viên` },
    ]} />
  );
}
