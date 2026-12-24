'use client';

import React, { useState } from 'react';
import { ArrowLeft, Copy, MousePointerClick } from 'lucide-react';
import { previewBroadcastAction } from '@/features/admin/actions/email-broadcast';
import {
  getCampaignAction, listCampaignsAction, listRecipientsAction,
  type CampaignDetail, type CampaignRow, type RecipientFilter, type RecipientRow,
} from '@/features/admin/actions/email-history';
import AdminPagination from './AdminPagination';
import { at, card, share, useLoad, Wait } from './HistoryBits';

export type Draft = { subject: string; content: string; ctaLabel: string; ctaUrl: string };

/** "/shop/x" for a page of this site, "youtube.com/@x" for another. */
const short = (url: string) => { const u = new URL(url); return (/(^|\.)lenote\.dev$|^localhost$/.test(u.hostname) ? '' : u.hostname.replace(/^www\./, '')) + u.pathname + u.search; };

/** The emails sent to members, newest first. `version` changes when one more has gone out. */
export function SentEmails({ version, onOpen, action }: { version: number; onOpen: (id: string) => void; action: React.ReactNode }) {
  const [page, setPage] = useState(1);
  const list = useLoad(`${version} ${page}`, () => listCampaignsAction(page));
  return (
    <section aria-label="Email đã gửi" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-zinc-800 dark:text-white">Email đã gửi</h2>
        {action}
      </div>
      {!list ? <div className={card}><Wait failed={list === null} /></div>
        : !list.total ? <p className={`${card} px-6 py-10 text-center text-sm text-zinc-500`}>Chưa có email nào. Bấm “Tạo email” để viết email đầu tiên.</p>
        : (
          <ul className={`${card} divide-y divide-zinc-200 overflow-hidden dark:divide-white/5`}>
            {list.rows.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpen(c.id)} className="flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-white/5">
                  <span className="min-w-0 flex-1 basis-64">
                    <span className="block truncate text-sm font-semibold text-zinc-800 dark:text-white">{c.subject}</span>
                    <span className="mt-0.5 block text-xs text-zinc-500">{at(c.createdAt)} · {c.everyone ? 'Tất cả thành viên' : 'Chọn người'}{c.sentBy && ` · ${c.sentBy}`}</span>
                  </span>
                  <Numbers c={c} />
                </button>
              </li>
            ))}
          </ul>
        )}
      {list && <AdminPagination currentPage={page} totalPages={list.pages} total={list.total} label="email" onPageChange={setPage} />}
    </section>
  );
}

const Numbers = ({ c }: { c: CampaignRow }) => (
  <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-zinc-600 dark:text-slate-300">
    <span>{c.sent} đã gửi</span>
    <span className={c.clicked ? 'font-semibold text-primary' : ''}>{c.clicked} đã bấm ({share(c.clicked, c.sent)})</span>
    {c.failed > 0 && <span className="text-rose-700 dark:text-rose-300">{c.failed} lỗi</span>}
    {c.pending > 0 && <span className="text-amber-700 dark:text-amber-400">{c.pending} chưa gửi xong</span>}
  </span>
);

/** One sent email: who got it, and who opened a link in it. */
export function SentEmail({ id, onBack, onReuse }: { id: string; onBack: () => void; onReuse: (draft: Draft) => void }) {
  const c = useLoad(id, () => getCampaignAction(id));
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="ui-btn ui-btn-ghost"><ArrowLeft className="h-4 w-4" /> Quay lại</button>
      {c ? <Detail c={c} onReuse={onReuse} /> : <div className={card}><Wait failed={c === null} /></div>}
    </div>
  );
}

function Detail({ c, onReuse }: { c: CampaignDetail; onReuse: (draft: Draft) => void }) {
  const draft: Draft = { subject: c.subject, content: c.content, ctaLabel: c.ctaLabel ?? '', ctaUrl: c.ctaUrl ?? '' };
  const preview = useLoad(c.id, () => previewBroadcastAction(draft));
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-zinc-800 dark:text-white">{c.subject}</h2>
          <p className="mb-2 mt-0.5 text-sm text-zinc-500">{at(c.createdAt)} · {c.everyone ? 'Tất cả thành viên' : 'Chọn người'}{c.sentBy && ` · ${c.sentBy}`}</p>
          <Numbers c={c} />
        </div>
        <button type="button" onClick={() => onReuse(draft)} className="ui-btn ui-btn-ghost"><Copy className="h-4 w-4" /> Soạn lại từ email này</button>
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <section className={`${card} p-5`}>
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-white">Link được bấm</h3>
            {c.links.length ? (
              <ul className="mt-3 space-y-2 text-sm">
                {c.links.map(l => (
                  <li key={l.url} className="flex items-baseline justify-between gap-4">
                    <a href={l.url} target="_blank" rel="noopener noreferrer" title={l.url} className="min-w-0 truncate text-primary hover:underline">{short(l.url)}</a>
                    <span className="shrink-0 tabular-nums text-zinc-500">{l.people} người · {l.clicks} lần</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-zinc-500">Chưa có ai bấm link nào.</p>}
          </section>
          <Recipients c={c} />
        </div>
        <section aria-label="Nội dung đã gửi" className={`${card} overflow-hidden xl:sticky xl:top-6`}>
          {preview ? <iframe title="Nội dung đã gửi" srcDoc={preview} sandbox="" className="block h-[680px] w-full bg-[#f5f5f7]" /> : <Wait failed={preview !== undefined} />}
        </section>
      </div>
    </>
  );
}

const STATUS: Record<RecipientRow['status'], string> = { SENT: 'Chưa bấm', FAILED: 'Không gửi được', PENDING: 'Chưa gửi xong' };

function Recipients({ c }: { c: CampaignDetail }) {
  const [filter, setFilter] = useState<RecipientFilter>('all');
  const [page, setPage] = useState(1);
  const list = useLoad(`${c.id} ${filter} ${page}`, () => listRecipientsAction(c.id, filter, page));
  const lost = c.failed + c.pending;
  const filters: [RecipientFilter, string, number][] = [
    ['all', 'Tất cả', c.sent + lost], ['clicked', 'Đã bấm', c.clicked], ['unclicked', 'Chưa bấm', Math.max(0, c.sent - c.clicked)],
    ...(lost ? [['failed', 'Chưa gửi được', lost] as [RecipientFilter, string, number]] : []),
  ];
  return (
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
            <li key={r.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-zinc-800 dark:text-white">{r.name}</p>
                <p className="truncate text-xs text-zinc-500">{r.email}{r.unsubscribed && ' · đã hủy nhận email'}</p>
                {r.urls.length > 0 && <p className="mt-1 truncate text-xs text-zinc-500" title={r.urls.join('\n')}>{r.urls.map(short).join(', ')}</p>}
              </div>
              <div className="shrink-0 text-right text-xs text-zinc-500">
                {r.clicks > 0
                  ? <><p className="inline-flex items-center gap-1 font-semibold text-primary"><MousePointerClick className="h-3.5 w-3.5" /> Bấm {r.clicks} lần</p><p className="mt-0.5">{r.lastClickAt && at(r.lastClickAt)}</p></>
                  : <p className={r.status === 'SENT' ? '' : 'font-semibold text-rose-700 dark:text-rose-300'}>{STATUS[r.status]}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {list && <AdminPagination currentPage={page} totalPages={list.pages} total={list.total} label="người" onPageChange={setPage} />}
    </section>
  );
}
