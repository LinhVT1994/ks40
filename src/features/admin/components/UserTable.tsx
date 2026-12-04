"use client";

import React from 'react';
import { Lock, UserCheck, Eye, UserMinus2, PenLine } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import { User, ROLE_CONFIG, STATUS_CONFIG } from '@/features/admin/data/users';
import { Chip, RowAction, StatusDot, type Tone } from './AdminBits';

interface Props {
  users: User[];
  onView: (u: User) => void;
  onEdit: (u: User) => void;
  onToggleStatus: (id: string) => void;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const ROLE_TONE: Record<string, Tone> = { Admin: 'violet', Premium: 'amber', Member: 'gray' };
const COLS = 'grid-cols-[minmax(0,3.2fr)_minmax(0,2.4fr)_0.8fr_1fr_1.1fr_1fr_104px]';

export default function UserTable({ users, onView, onEdit, onToggleStatus }: Props) {
  return (
    <div className="ui-admin-card relative flex flex-col min-w-[860px]">
      <div className={`grid ${COLS} gap-x-4 px-6 py-3 border-b border-card-line text-xs font-medium text-muted bg-panel/90 backdrop-blur-md rounded-t-[1.25rem] sticky top-14 z-20`}>
        <div>Người dùng</div>
        <div>Vai trò</div>
        <div className="text-right">Bài viết</div>
        <div className="text-right">Đã đọc</div>
        <div className="pl-2">Ngày tham gia</div>
        <div>Trạng thái</div>
        <div />
      </div>

      <div className="divide-y divide-card-line/70">
        {users.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted">
            <UserMinus2 className="w-10 h-10 mb-3 opacity-40" />
            <p className="text-sm font-medium">Không tìm thấy người dùng nào</p>
            <p className="text-xs mt-1">Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm</p>
          </div>
        ) : (
          users.map(user => {
            const role = ROLE_CONFIG[user.role];
            const status = STATUS_CONFIG[user.status];
            return (
              <div key={user.id} className={`grid ${COLS} gap-x-4 items-center px-6 py-3 hover:bg-ink/[0.025] transition-colors group`}>
                <button type="button" onClick={() => onView(user)} className="flex min-w-0 items-center gap-3 text-left">
                  <Avatar src={null} name={user.name} size={36} className="shrink-0 !border-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink truncate group-hover:text-primary transition-colors">{user.name}</p>
                    <p className="text-xs text-muted truncate">{user.email}</p>
                  </div>
                </button>

                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  <Chip tone={ROLE_TONE[user.role] ?? 'gray'}>{role.label}</Chip>
                  {user.canWrite && <Chip>Viết bài</Chip>}
                  {user.canConsult && <Chip>Tư vấn</Chip>}
                  {user.canSell && <Chip>Bán hàng</Chip>}
                </div>

                <div className="text-right text-[13px] font-medium text-ink tabular-nums">{user.articlesWritten}</div>
                <div className="text-right text-[13px] font-medium text-ink tabular-nums">{user.docsViewed.toLocaleString('vi-VN')}</div>
                <div className="pl-2 text-[13px] text-muted tabular-nums">{formatDate(user.joinedAt)}</div>
                <div><StatusDot tone={user.status === 'active' ? 'green' : 'red'}>{status.label}</StatusDot></div>

                <div className="flex justify-end items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                  <RowAction label="Xem chi tiết" onClick={() => onView(user)}><Eye className="w-4 h-4" /></RowAction>
                  <RowAction label="Chỉnh sửa" onClick={() => onEdit(user)}><PenLine className="w-4 h-4" /></RowAction>
                  <RowAction label={user.status === 'active' ? 'Khoá tài khoản' : 'Mở khoá'} danger={user.status === 'active'} onClick={() => onToggleStatus(user.id)}>
                    {user.status === 'active' ? <Lock className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
                  </RowAction>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
