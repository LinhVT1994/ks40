import type { ReactNode } from 'react';
import { Bot, User, Wrench, Settings2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import JsonView from './JsonView';
import { fmtDateTime, fmtTime } from './format';

export type RecordView = { id: string; kind: string | null; session: string | null; data: unknown; createdAt: Date | string };

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);

/** What the client called the message's author, read loosely (role / from / author). */
function chatRole(d: Obj): 'user' | 'assistant' | 'system' | null {
  const r = (str(d.role) ?? str(d.from) ?? str(d.author))?.toLowerCase();
  if (!r) return null;
  if (['user', 'human', 'người dùng'].includes(r)) return 'user';
  if (['assistant', 'ai', 'bot', 'model'].includes(r)) return 'assistant';
  if (['system', 'developer'].includes(r)) return 'system';
  return null;
}

/** The rest of the object, for the small JSON under a chat bubble. */
function extras(d: Obj, used: string[]) {
  const rest = Object.fromEntries(Object.entries(d).filter(([k]) => !used.includes(k)));
  return Object.keys(rest).length ? rest : null;
}

/**
 * One record. Chat-shaped ones ({ role, content }) read as a conversation, tool calls ({ kind: "tool", name })
 * as a compact card, anything else as JSON.
 */
export default function RecordItem({ record, showSession = false, fullDate = false, actions }: { record: RecordView; showSession?: boolean; fullDate?: boolean; actions?: ReactNode }) {
  const d = (record.data && typeof record.data === 'object' && !Array.isArray(record.data) ? record.data : {}) as Obj;
  const role = chatRole(d);
  const content = str(d.content) ?? str(d.text) ?? str(d.message);
  const meta = (
    <span className="text-[11px] text-zinc-500 tabular-nums">
      {fullDate ? fmtDateTime(record.createdAt) : fmtTime(record.createdAt)}
      {showSession && record.session && <> · phiên <span className="font-mono">{record.session}</span></>}
    </span>
  );

  if (role && content) {
    const mine = role === 'user';
    const model = str(d.model);
    const more = extras(d, ['kind', 'role', 'from', 'author', 'content', 'text', 'message', 'model']);
    const Icon = role === 'user' ? User : role === 'assistant' ? Bot : Settings2;
    return (
      <li className={cn('flex gap-3', mine && 'flex-row-reverse')}>
        <span className={cn('mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full',
          mine ? 'bg-primary/10 text-primary' : role === 'assistant' ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300' : 'bg-zinc-500/10 text-zinc-500')}>
          <Icon className="h-4 w-4" />
        </span>
        <div className={cn('min-w-0 max-w-[85%] space-y-1.5', mine && 'items-end text-right')}>
          <div className={cn('flex items-center gap-2', mine && 'justify-end')}>
            <span className="text-xs font-semibold text-zinc-700 dark:text-slate-200">{mine ? 'Người dùng' : role === 'assistant' ? 'AI' : 'Hệ thống'}</span>
            {model && <span className="rounded-md bg-zinc-100 dark:bg-white/5 px-1.5 py-0.5 text-[10px] font-mono text-zinc-500">{model}</span>}
            {meta}
            {actions}
          </div>
          <div className={cn('inline-block rounded-2xl px-4 py-2.5 text-left text-sm leading-relaxed whitespace-pre-wrap break-words',
            mine ? 'bg-primary text-white rounded-tr-md' : 'ui-panel rounded-tl-md text-zinc-800 dark:text-slate-100')}>
            {content}
          </div>
          {more && <div className="text-left"><JsonView value={more} /></div>}
        </div>
      </li>
    );
  }

  if (record.kind === 'tool' || str(d.tool)) {
    const name = str(d.name) ?? str(d.tool) ?? 'tool';
    return (
      <li className="ml-11 rounded-2xl border border-dashed border-line px-4 py-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Wrench className="h-3.5 w-3.5 text-amber-600" />
          <span className="font-mono text-xs font-semibold text-zinc-700 dark:text-slate-200">{name}</span>
          {meta}
          {actions}
        </div>
        <JsonView value={extras(d, ['kind', 'name', 'tool']) ?? {}} />
      </li>
    );
  }

  return (
    <li className="ui-panel p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {record.kind && <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{record.kind}</span>}
        {meta}
        {actions}
      </div>
      <JsonView value={record.data} />
    </li>
  );
}
