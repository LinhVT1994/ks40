'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowDown, Copy, CornerDownRight, Hash, Folder, Link2, RotateCcw, Route, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { addMemoryLinkAction, deleteMemoryLinkAction, findMemoryPathAction } from '../actions';
import { checkTree, findInTree, fold, RELATION_LABEL, walkTree, type PathVia, type Relation, type TreeWalkResult } from '../lib/memoryGraph';
import { kindLabel, plainText } from '../lib/ui';
import { layoutTree, pathKey, treeOutline } from '../lib/treeLayout';

/*
 * The memory detail page's interactive parts: the links editor, a walk through a decision tree, and a path finder.
 * Links read as sentences ("dẫn tới", "vì", "thay thế"), so the page says why one memory points to another.
 */

export type MemoryOption = { id: string; title: string; kind: string; project: string | null };
type Brief = { id: string; title: string; kind: string; pinned?: boolean };
export type LinkItem = { id: string; relation: Relation; condition: string | null; memory: Brief };

const field = 'w-full rounded-xl border border-line bg-white/80 px-3 text-sm outline-none transition focus:border-primary/50 focus:ring-4 focus:ring-primary/10 dark:bg-white/5';
const memoryHref = (prefix: string, id: string) => `${prefix}/memory/${id}`;

/** What a link says, read from the memory on the page. */
export const linkPhrase = (relation: Relation, out: boolean) => RELATION_LABEL[relation][out ? 'out' : 'in'];

/** A search box that picks one memory. */
function MemoryPicker({ options, value, onChange, exclude, placeholder }: {
  options: MemoryOption[]; value: string; onChange: (id: string) => void; exclude?: string; placeholder: string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const chosen = options.find(o => o.id === value);
  const matches = useMemo(() => {
    const f = fold(q.trim());
    return options.filter(o => o.id !== exclude && (!f || fold(o.title).includes(f) || (o.project && fold(o.project).includes(f)))).slice(0, 8);
  }, [q, options, exclude]);

  if (chosen) {
    return (
      <div className={cn(field, 'flex h-9 items-center gap-2')}>
        <span className="min-w-0 flex-1 truncate">{chosen.title}</span>
        <span className="shrink-0 text-[11px] text-zinc-400">{chosen.project ?? 'Dùng chung'}</span>
        <button type="button" onClick={() => { onChange(''); setQ(''); }} className="text-zinc-400 hover:text-zinc-800 dark:hover:text-white" aria-label="Bỏ chọn"><X className="h-3.5 w-3.5" /></button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
      <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder} className={cn(field, 'h-9 pl-8')} aria-label={placeholder} />
      {open && matches.length > 0 && (
        <ul className="absolute inset-x-0 top-10 z-30 max-h-72 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-xl dark:bg-zinc-900">
          {matches.map(o => (
            <li key={o.id}>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { onChange(o.id); setOpen(false); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-zinc-500/10">
                <span className="min-w-0 flex-1 truncate">{o.title}</span>
                <span className="shrink-0 text-[11px] text-zinc-400">{kindLabel(o.kind)} · {o.project ?? 'Dùng chung'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The link kinds as the user reads them, from the memory on the page. */
const LINK_CHOICES: { value: string; relation: Relation; direction: 'out' | 'in'; label: string }[] = [
  { value: 'causes-in', relation: 'causes', direction: 'in', label: 'Có vì (nguyên nhân)' },
  { value: 'causes-out', relation: 'causes', direction: 'out', label: 'Dẫn tới (hệ quả)' },
  { value: 'supersedes-out', relation: 'supersedes', direction: 'out', label: 'Thay thế memory cũ' },
  { value: 'supersedes-in', relation: 'supersedes', direction: 'in', label: 'Bị thay bởi memory mới' },
  { value: 'branch-out', relation: 'branch', direction: 'out', label: 'Có nhánh (khi …)' },
  { value: 'branch-in', relation: 'branch', direction: 'in', label: 'Là nhánh của (khi …)' },
  { value: 'related-out', relation: 'related', direction: 'out', label: 'Liên quan tới' },
];

export function LinkEditor({ id, options }: { id: string; options: MemoryOption[] }) {
  const [choice, setChoice] = useState('causes-in');
  const [other, setOther] = useState('');
  const [condition, setCondition] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();
  const c = LINK_CHOICES.find(x => x.value === choice)!;

  return (
    <form className="grid gap-2 sm:grid-cols-[13rem_minmax(0,1fr)]"
      onSubmit={e => {
        e.preventDefault();
        if (!other) { toast.error('Chọn memory cần liên kết'); return; }
        start(async () => {
          const r = await addMemoryLinkAction(id, { other, relation: c.relation, direction: c.direction, condition: c.relation === 'branch' ? condition : '' });
          if (!r.success) { toast.error(r.error); return; }
          toast.success('Đã liên kết');
          setOther(''); setCondition('');
          router.refresh();
        });
      }}>
      <select value={choice} onChange={e => setChoice(e.target.value)} className={cn(field, 'h-9')} aria-label="Kiểu liên kết">
        {LINK_CHOICES.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
      </select>
      <MemoryPicker options={options} value={other} onChange={setOther} exclude={id} placeholder="Tìm memory…" />
      {c.relation === 'branch' && (
        <input value={condition} onChange={e => setCondition(e.target.value)} maxLength={200} placeholder="Điều kiện của nhánh, ví dụ: nhịp > 9 m"
          className={cn(field, 'h-9 sm:col-span-2')} aria-label="Điều kiện" />
      )}
      <div className="sm:col-span-2 flex justify-end">
        <button type="submit" disabled={pending} className="ui-pill ui-pill-primary h-9 px-5 text-sm disabled:opacity-60">
          <Link2 className="h-4 w-4" /> {pending ? 'Đang lưu…' : 'Thêm liên kết'}
        </button>
      </div>
    </form>
  );
}

/** A memory's links, grouped by what they say. */
export function LinkGroups({ id, out, inn, prefix }: { id: string; out: LinkItem[]; inn: LinkItem[]; prefix: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const groups = [
    { title: 'Có vì', items: inn.filter(l => l.relation === 'causes'), out: false },
    { title: 'Dẫn tới', items: out.filter(l => l.relation === 'causes'), out: true },
    { title: 'Là nhánh của', items: inn.filter(l => l.relation === 'branch'), out: false },
    { title: 'Các nhánh', items: out.filter(l => l.relation === 'branch'), out: true },
    { title: 'Thay thế', items: out.filter(l => l.relation === 'supersedes'), out: true },
    { title: 'Bị thay bởi', items: inn.filter(l => l.relation === 'supersedes'), out: false },
    { title: 'Liên quan', items: [...out, ...inn].filter(l => l.relation === 'related'), out: true },
  ].filter(g => g.items.length);
  if (!groups.length) return <p className="text-sm text-zinc-500">Chưa có liên kết. Nối memory này với lý do của nó, hệ quả, hoặc bản cũ mà nó thay thế.</p>;

  const remove = (linkId: string) => start(async () => {
    const r = await deleteMemoryLinkAction(id, linkId);
    if (!r.success) toast.error(r.error); else { toast.success('Đã bỏ liên kết'); router.refresh(); }
  });

  return (
    <div className="space-y-4">
      {groups.map(g => (
        <div key={g.title}>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{g.title}</p>
          <ul className="space-y-1">
            {g.items.map(l => (
              <li key={l.id} className="group flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                {l.condition && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">khi {l.condition}</span>}
                <Link href={memoryHref(prefix, l.memory.id)} className="min-w-0 flex-1 truncate font-medium text-zinc-800 hover:text-primary dark:text-slate-100">{l.memory.title}</Link>
                <span className="shrink-0 text-[11px] text-zinc-400">{kindLabel(l.memory.kind)}</span>
                <button type="button" disabled={pending} onClick={() => remove(l.id)} title="Bỏ liên kết" aria-label="Bỏ liên kết"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-zinc-400 opacity-0 transition hover:bg-rose-500/10 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ── Decision tree ───────────────────────────────────────────── */

export type TreeData = { memory: Brief & { excerpt: string }; branches: { condition: string | null; node: TreeData }[]; cycle?: boolean };

const BOX = { width: 212, height: 76, gapX: 28, gapY: 68 };

/**
 * Where a branch's condition sits: on its curve, 62% of the way down, where sibling branches have already moved
 * apart (at the middle, the labels of two neighbouring branches would touch).
 */
function labelAt(e: { x1: number; y1: number; x2: number; y2: number }) {
  const t = 0.62, u = 1 - t, my = (e.y1 + e.y2) / 2;
  const x = (u ** 3 + 3 * u * u * t) * e.x1 + (3 * u * t * t + t ** 3) * e.x2;
  const y = u ** 3 * e.y1 + 3 * u * u * t * my + 3 * u * t * t * my + t ** 3 * e.y2;
  return { left: x, top: y };
}

/**
 * A decision tree drawn as a diagram: boxes for memories, curves for branches with their condition on them.
 * Click a box (or a condition below) to walk there; the walked path is lit. Wide trees scroll sideways.
 */
export function TreeWalk({ tree, prefix }: { tree: TreeData; prefix: string }) {
  const [trail, setTrail] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [walk, setWalk] = useState<TreeWalkResult | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => layoutTree(tree, BOX), [tree]);
  const matches = useMemo(() => findInTree(tree, query), [tree, query]);
  // Conditions that may send a case down the wrong branch: overlapping, missing cases, the same twice…
  const issues = useMemo(() => checkTree(tree), [tree]);
  // Keyword mode (the text decides no branch): boxes whose words match are marked.
  const found = useMemo(() => new Set(walk && !walk.steps.length ? matches.map(m => pathKey(m.path)) : []), [walk, matches]);

  /**
   * As you type: a case ("nhịp 9.6 m, có tải tập trung") walks the tree; text that decides no branch is a keyword
   * search, which goes to the best matching box.
   */
  const search = (q: string) => {
    setQuery(q);
    if (!q.trim()) { setWalk(null); return; }
    const w = walkTree(tree, q);
    setWalk(w);
    if (w.steps.length) setTrail(w.steps.map(s => s.branch));
    else {
      const best = findInTree(tree, q)[0];
      if (best) setTrail(best.path);
    }
  };
  const pick = (path: number[]) => { setTrail(path); setWalk(null); };
  // The tree as short text, to paste into a prompt or a message.
  const copyOutline = () => navigator.clipboard.writeText(treeOutline(tree))
    .then(() => toast.success('Đã chép cây dạng văn bản'), () => toast.error('Không chép được'));

  const nodes = [tree];
  for (const i of trail) nodes.push(nodes.at(-1)!.branches[i].node);
  const at = nodes.at(-1)!;
  const done = !at.branches.length;
  const onTrail = (path: number[]) => path.length <= trail.length && path.every((v, i) => trail[i] === v);
  const current = pathKey(trail);

  // Keep the current box in view when the tree is wider than the frame.
  useEffect(() => {
    frame.current?.querySelector(`[data-key="${current}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [current]);

  const BY = { number: 'theo số', words: 'theo từ khoá', otherwise: 'nhánh còn lại' } as const;

  return (
    <div className="space-y-4">
      {issues.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-200">
          <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-3.5 w-3.5" /> Cây này có chỗ có thể chọn sai nhánh. Sửa điều kiện ở các nhánh sau:</p>
          <ul className="mt-1.5 space-y-1">
            {issues.map((i, k) => (
              <li key={k}>
                <button type="button" onClick={() => pick(i.path)} className="text-left hover:underline">
                  <span className="font-medium">Ở “{i.at}”:</span> {i.message}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <label className="flex h-11 items-center gap-2.5 rounded-2xl border border-line bg-white/80 px-4 focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10 dark:bg-white/5">
          <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          <input value={query} onChange={e => search(e.target.value)} maxLength={500} aria-label="Tìm trên cây"
            placeholder="Mô tả trường hợp để Brain tự đi cây, ví dụ: nhịp 9.6 m, có tải tập trung lớn. Hoặc gõ từ khoá để tìm nút."
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400" />
          {query && <button type="button" onClick={() => { search(''); setTrail([]); }} aria-label="Xoá" className="text-zinc-400 hover:text-zinc-800 dark:hover:text-white"><X className="h-4 w-4" /></button>}
          <span className="h-5 w-px bg-line" aria-hidden />
          <button type="button" onClick={copyOutline} title="Chép cây dạng văn bản, để dán vào prompt hay tin nhắn"
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-zinc-500 transition hover:text-zinc-900 dark:hover:text-white">
            <Copy className="h-3.5 w-3.5" /> Chép dạng văn bản
          </button>
        </label>
        {walk && !walk.steps.length && (
          <p className="mt-2 px-1 text-xs text-zinc-500">
            {found.size ? `${found.size} nút khớp từ khoá (viền vàng). Đang mở nút khớp nhất.` : 'Không có nút nào khớp. Mô tả trường hợp bằng số và điều kiện, ví dụ “nhịp 8 m, có dầm phụ”.'}
          </p>
        )}
        {walk && walk.steps.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 px-1 text-xs text-zinc-500">
            <span>Brain đi:</span>
            {walk.steps.map((st, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                {i > 0 && <span className="text-zinc-300">→</span>}
                <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-medium text-primary">{st.condition ?? '…'}</span>
                <span className="text-[11px] text-zinc-400">({BY[st.by]})</span>
              </span>
            ))}
            {walk.done
              ? <span className="font-medium text-emerald-600 dark:text-emerald-400">· tới kết luận</span>
              : walk.options.length > 0 && <span className="text-amber-700 dark:text-amber-300">· dừng lại: trường hợp chưa nói tới {walk.options.map(o => `“${o}”`).join(' hay ')}</span>}
          </p>
        )}
      </div>

      <div ref={frame}
        className="overflow-x-auto rounded-2xl border border-line p-5 [background-image:radial-gradient(circle,rgb(113_113_122/0.14)_1px,transparent_1.2px)] [background-size:20px_20px]">
        <div className="relative mx-auto" style={{ width: layout.width, height: layout.height }}>
          <svg className="absolute inset-0 overflow-visible" width={layout.width} height={layout.height} aria-hidden>
            {layout.edges.map(e => {
              const lit = onTrail(e.to.split('.').map(Number));
              const my = (e.y1 + e.y2) / 2;
              return (
                <g key={e.to}>
                  <path d={`M ${e.x1} ${e.y1} C ${e.x1} ${my}, ${e.x2} ${my}, ${e.x2} ${e.y2}`} fill="none"
                    className={lit ? 'stroke-primary' : 'stroke-zinc-300 dark:stroke-zinc-600'} strokeWidth={lit ? 2.5 : 1.5} />
                  <circle cx={e.x2} cy={e.y2} r={3} className={lit ? 'fill-primary' : 'fill-zinc-300 dark:fill-zinc-600'} />
                </g>
              );
            })}
          </svg>

          {layout.edges.map(e => {
            const path = e.to.split('.').map(Number);
            const lit = onTrail(path);
            return (
              <button key={`c-${e.to}`} type="button" onClick={() => pick(path)}
                style={labelAt(e)}
                className={cn('absolute z-10 max-w-[180px] -translate-x-1/2 -translate-y-1/2 truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium shadow-sm transition',
                  lit ? 'border-primary bg-primary text-white' : 'border-line bg-white text-zinc-600 hover:border-primary/50 hover:text-primary dark:bg-zinc-900 dark:text-slate-300')}
                title={e.condition ?? undefined}>
                {e.condition ?? '…'}
              </button>
            );
          })}

          {layout.nodes.map(p => {
            const on = onTrail(p.path), here = p.key === current, leaf = !p.node.branches.length;
            return (
              <button key={p.key} data-key={p.key} type="button" onClick={() => pick(p.path)}
                style={{ left: p.x, top: p.y, width: BOX.width, height: BOX.height }}
                className={cn('absolute flex flex-col justify-center rounded-xl border px-3 text-left shadow-sm transition',
                  here ? 'border-primary bg-white ring-4 ring-primary/15 dark:bg-zinc-900'
                    : on ? 'border-primary/50 bg-white dark:bg-zinc-900'
                      : 'border-line bg-white/90 hover:border-primary/40 dark:bg-zinc-900/90',
                  trail.length > 0 && !on && 'opacity-55 hover:opacity-100',
                  p.node.cycle && 'border-dashed',
                  found.has(p.key) && 'outline outline-2 outline-offset-2 outline-amber-400')}>
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                  {kindLabel(p.node.memory.kind)}
                  {leaf && !p.node.cycle && p.depth > 0 && <span className="normal-case tracking-normal text-emerald-600 dark:text-emerald-400">· kết luận</span>}
                  {p.node.cycle && <span className="normal-case tracking-normal text-amber-600">· quay lại ↺</span>}
                </span>
                <span className={cn('mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug', on ? 'text-zinc-900 dark:text-white' : 'text-zinc-700 dark:text-slate-200')}>
                  {p.node.memory.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* The current step: what it says, and where to go next. */}
      <div className="rounded-2xl border border-primary/30 bg-primary/[0.03] px-4 py-3.5">
        <div className="flex items-center gap-2 text-[11px] text-zinc-500">
          <span className="font-medium">Bước {trail.length + 1}</span>
          {trail.length > 0 && (
            <span className="min-w-0 truncate">· {trail.map((b, i) => nodes[i].branches[b].condition ?? '…').join(' → ')}</span>
          )}
          {done && trail.length > 0 && <span className="font-medium text-emerald-600 dark:text-emerald-400">· Kết luận</span>}
        </div>
        <Link href={memoryHref(prefix, at.memory.id)} className="mt-1 block text-[15px] font-semibold text-zinc-900 hover:text-primary dark:text-white">{at.memory.title}</Link>
        <p className="mt-1 line-clamp-3 text-[13px] text-zinc-600 dark:text-slate-300">{plainText(at.memory.excerpt)}</p>
        {at.cycle && <p className="mt-2 text-xs text-amber-600">Nhánh này quay lại một bước đã đi qua.</p>}
        {!done && !at.cycle && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-zinc-500">Trường hợp của bạn là:</span>
            {at.branches.map((b, i) => (
              <button key={i} type="button" onClick={() => pick([...trail, i])}
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-sm transition hover:border-primary/50 hover:text-primary dark:bg-white/5">
                <CornerDownRight className="h-3.5 w-3.5" /> {b.condition ?? b.node.memory.title}
              </button>
            ))}
          </div>
        )}
        {trail.length > 0 && (
          <div className="mt-3 flex gap-4 text-xs font-medium text-zinc-500">
            <button type="button" onClick={() => pick(trail.slice(0, -1))} className="hover:text-primary">← Lùi một bước</button>
            <button type="button" onClick={() => pick([])} className="inline-flex items-center gap-1 hover:text-primary"><RotateCcw className="h-3.5 w-3.5" /> Đi lại từ đầu</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Paths ───────────────────────────────────────────────────── */

export type PathStepData = {
  id: string; via: PathVia | null;
  node: { type: 'memory'; id: string; label: string; kind: string } | { type: 'tag'; label: string } | { type: 'project'; id: string; label: string };
};

export const viaPhrase = (v: PathVia) =>
  v.type === 'link' ? linkPhrase(v.relation, v.forward) + (v.condition ? ` (khi ${v.condition})` : '') : v.type === 'tag' ? 'cùng thẻ' : 'cùng dự án';

/** A path as a vertical chain: each memory, and between two of them what joins them. */
export function PathChain({ path, prefix, compact = false }: { path: PathStepData[]; prefix: string; compact?: boolean }) {
  return (
    <ol className={cn('space-y-1', compact && 'flex flex-wrap items-center gap-x-1.5 gap-y-1 space-y-0')}>
      {path.map((s, i) => (
        <li key={`${s.id}-${i}`} className={cn(compact && 'contents')}>
          {i > 0 && s.via && (compact
            ? <span className="text-[11px] text-zinc-400">{viaPhrase(s.via)} →</span>
            : <div className="flex items-center gap-1.5 py-0.5 pl-3 text-[11px] text-zinc-500"><ArrowDown className="h-3 w-3" /> {viaPhrase(s.via)}</div>)}
          {s.node.type === 'memory' ? (
            <Link href={memoryHref(prefix, s.node.id)}
              className={cn('font-medium hover:text-primary', compact ? 'text-[12px] text-zinc-700 dark:text-slate-200' : 'block rounded-xl border border-line px-3 py-2 text-sm text-zinc-800 dark:text-slate-100')}>
              {s.node.label}
            </Link>
          ) : (
            <span className={cn('inline-flex items-center gap-1 rounded-full bg-zinc-500/10 px-2 py-0.5 text-[11px] text-zinc-600 dark:text-slate-300', !compact && 'ml-3')}>
              {s.node.type === 'tag' ? <Hash className="h-3 w-3" /> : <Folder className="h-3 w-3" />}{s.node.type === 'tag' ? s.node.label.slice(1) : s.node.label}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** "How does this memory connect to …?": pick a target, get the chain. */
export function PathFinder({ id, options, prefix }: { id: string; options: MemoryOption[]; prefix: string }) {
  const [to, setTo] = useState('');
  const [path, setPath] = useState<PathStepData[] | null | undefined>(undefined);
  const [pending, start] = useTransition();

  const find = (target: string) => {
    setTo(target);
    if (!target) { setPath(undefined); return; }
    start(async () => {
      const r = await findMemoryPathAction(id, target);
      if (!r.success) { toast.error(r.error); return; }
      setPath(r.path as PathStepData[] | null);
    });
  };

  return (
    <div className="space-y-3">
      <MemoryPicker options={options} value={to} onChange={find} exclude={id} placeholder="Tìm đường tới memory…" />
      {pending && <p className="text-xs text-zinc-500">Đang tìm…</p>}
      {!pending && path === null && <p className="text-sm text-zinc-500">Hai memory này chưa nối với nhau (không qua liên kết, thẻ hay dự án nào).</p>}
      {!pending && path && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs text-zinc-500"><Route className="h-3.5 w-3.5" /> {path.filter(s => s.node.type === 'memory').length - 2 > 0 ? `Qua ${path.filter(s => s.node.type === 'memory').length - 2} memory trung gian` : 'Nối trực tiếp'}</p>
          <PathChain path={path} prefix={prefix} />
        </div>
      )}
    </div>
  );
}
