'use client';

import React, { useState } from 'react';
import { ArrowLeft, Copy } from 'lucide-react';
import { listReadersAction, listSentAction, type ReadFilter, type SentRow } from '@/features/admin/actions/notification-history';
import AdminPagination from './AdminPagination';
import { at, card, share, useLoad, Wait } from './HistoryBits';
import { TYPE_CFG, type NotificationDraft } from './NotificationSendForm';

const about = (c: SentRow) => [at(c.createdAt), TYPE_CFG[c.type]?.label, c.everyone ? 'Tất cả người dùng' : 'Người dùng cụ thể', c.sentBy].filter(Boolean).join(' · ');

const Numbers = ({ c }: { c: SentRow }) => (
  <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-zinc-600 dark:text-slate-300">
    <span>{c.total} đã gửi</span>
    <span className={c.read ? 'font-semibold text-primary' : ''}>{c.read} đã đọc ({share(c.read, c.total)})</span>
  </span>
);

/** The notifications sent from here, newest first. */
export function SentNotifications({ onOpen, action }: { onOpen: (c: SentRow) => void; action: React.ReactNode }) {
  const [page, setPage] = useState(1);
  const list = useLoad(String(page), () => listSentAction(page));
  return (
    <section aria-label="Thông báo đã gửi" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-zinc-800 dark:text-white">Thông báo đã gửi</h2>
        {action}
      </div>
      {!list ? <div className={card}><Wait failed={list === null} /></div>
        : !list.total ? <p className={`${card} px-6 py-10 text-center text-sm text-zinc-500`}>Chưa có thông báo nào. Bấm “Tạo thông báo” để viết thông báo đầu tiên.</p>
        : (
          <ul className={`${card} divide-y divide-zinc-200 overflow-hidden dark:divide-white/5`}>
            {list.rows.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c)} className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-white/5">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="block truncate text-sm font-semibold text-zinc-800 dark:text-white">{c.title}</span>
                    <span className="mt-0.5 block text-xs text-zinc-500">{about(c)}</span>
                  </span>
                  <Numbers c={c} />
                </button>
              </li>
            ))}
          </ul>
        )}
      {list && <AdminPagination currentPage={page} totalPages={list.pages} total={list.total} label="lần gửi" onPageChange={setPage} />}
    </section>
  );
}

/** One sent notification: what it said, and who has read it. */
export function SentNotification({ c, onBack, onReuse }: { c: SentRow; onBack: () => void; onReuse: (draft: NotificationDraft) => void }) {
  const [filter, setFilter] = useState<ReadFilter>('all');
  const [page, setPage] = useState(1);
  const list = useLoad(`${filter} ${page}`, () => listReadersAction(c.id, filter, page));
  const filters: [ReadFilter, string, number][] = [['all', 'Tất cả', c.total], ['read', 'Đã đọc', c.read], ['unread', 'Chưa đọc', c.total - c.read]];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="ui-btn ui-btn-ghost"><ArrowLeft className="h-4 w-4" /> Quay lại</button>
        <button type="button" onClick={() => onReuse({ type: c.type, title: c.title, message: c.message ?? '', link: c.link ?? '' })} className="ui-btn ui-btn-ghost"><Copy className="h-4 w-4" /> Soạn lại từ thông báo này</button>
      </div>
      <section className={`${card} p-5`}>
        <h2 className="text-lg font-bold text-zinc-800 dark:text-white">{c.title}</h2>
        <p className="mb-2 mt-0.5 text-sm text-zinc-500">{about(c)}</p>
        {c.message && <p className="mb-2 whitespace-pre-wrap text-sm text-zinc-700 dark:text-slate-300">{c.message}</p>}
        {c.link && <p className="mb-2 break-all text-sm text-zinc-500">Link: {c.link}</p>}
        <Numbers c={c} />
      </section>
      <section className={`${card} p-5`}>
        <h3 className="text-sm font-semibold text-zinc-800 dark:text-white">Người nhận</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {filters.map(([key, name, n]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }} className={`ui-chip ${filter === key ? 'is-active' : ''}`}>{name} ({n})</button>
          ))}
        </div>
        {!list ? <Wait failed={list === null} /> : !list.rows.length ? <p className="py-8 text-center text-sm text-zinc-500">Không có ai.</p> : (
          <ul className="mt-3 divide-y divide-zinc-200 dark:divide-white/5">
            {list.rows.map(r => (
              <li key={r.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-zinc-800 dark:text-white">{r.name}</p>
                  <p className="truncate text-xs text-zinc-500">{r.email}</p>
                </div>
                <span className={`shrink-0 text-xs ${r.read ? 'font-semibold text-primary' : 'text-zinc-500'}`}>{r.read ? 'Đã đọc' : 'Chưa đọc'}</span>
              </li>
            ))}
          </ul>
        )}
        {list && <AdminPagination currentPage={page} totalPages={list.pages} total={list.total} label="người" onPageChange={setPage} />}
      </section>
    </div>
  );
}
