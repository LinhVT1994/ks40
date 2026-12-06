'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUpRight, Download, FileText, GitBranch, Link2, MessagesSquare, Route, ScrollText, X } from 'lucide-react';
import type { GraphNode, GraphNodeType } from '../lib/graph';
import { kindLabel, plainText } from '../lib/ui';
import { RELATION_LABEL, type Relation } from '../lib/memoryGraph';

/* The side panel of the brain map: an overview when nothing is selected, else the selected node. */

export const NODE_TYPES: Record<GraphNodeType, { color: string; label: string }> = {
  project: { color: '#0071e3', label: 'Dự án' },
  session: { color: '#8b5cf6', label: 'Phiên chat' },
  kind: { color: '#f59e0b', label: 'Loại bản ghi' },
  source: { color: '#10b981', label: 'Nguồn log' },
  file: { color: '#64748b', label: 'File' },
  memory: { color: '#ec4899', label: 'Memory' },
};
/** Labels that fit the small count tiles; the full label is the tile's tooltip. */
const SHORT: Record<GraphNodeType, string> = { project: 'Dự án', session: 'Phiên', kind: 'Loại', source: 'Nguồn', file: 'File', memory: 'Memory' };
export const ALERT_COLORS = { error: '#ef4444', warn: '#f59e0b' };

/** `relation` on a link between two memories; `out`: the link runs from this node to `node`. */
export type Edge = { node: GraphNode; weight: number; relation?: string; condition?: string | null; out?: boolean };

const relationPhrase = (e: Edge) => {
  const l = RELATION_LABEL[e.relation as Relation];
  return l ? (e.out ? l.out : l.in) + (e.condition ? ` khi ${e.condition}` : '') : '';
};

export function fmtSize(b: number) {
  if (b < 1024) return `${b} B`;
  const u = ['KB', 'MB', 'GB'];
  let v = b / 1024, i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

export function initials(name: string) {
  const words = name.split(/[\s\-_–—/.]+/).filter(w => /[\p{L}\p{N}]/u.test(w));
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '·';
}

export function alertText(n: GraphNode) {
  const e = n.alerts?.error ?? 0, w = n.alerts?.warn ?? 0;
  return [e && `${e} lỗi`, w && `${w} cảnh báo`].filter(Boolean).join(' · ');
}

export function summary(n: GraphNode) {
  if (n.type === 'project') return [n.status, `${n.sessions ?? 0} phiên`, `${n.records ?? 0} bản ghi`, n.active].filter(Boolean).join(' · ');
  if (n.type === 'session') return `${n.records ?? 0} bản ghi · ${n.active ?? ''}`;
  if (n.type === 'file') return `${fmtSize(n.size ?? 0)} · ${n.active ?? ''}`;
  if (n.type === 'memory') return `${n.pinned ? 'Đã ghim · ' : ''}${kindLabel(n.memoryKind ?? 'note')} · ${n.active ?? ''}`;
  return `${n.weight} ${n.type === 'kind' ? 'bản ghi' : 'dòng log'} · ${n.projects ?? 0} dự án`;
}

export function Dot({ type }: { type: GraphNodeType }) {
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NODE_TYPES[type].color }} />;
}

function Avatar({ label, small }: { label: string; small?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-full bg-primary font-bold text-white ${small ? 'h-7 w-7 text-[10px]' : 'h-8 w-8 text-[11px]'}`}>
      {initials(label)}
    </span>
  );
}

const sectionTitle = 'mb-2 mt-6 text-xs font-medium text-zinc-500';
const row = 'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-zinc-500/10';

export function Overview({ nodes, edges, onFocus }: { nodes: GraphNode[]; edges: Map<string, Edge[]>; onFocus: (id: string) => void }) {
  const [allAlerts, setAllAlerts] = useState(false);
  const projects = nodes.filter(n => n.type === 'project');
  const alerts = projects
    .filter(p => (p.alerts?.error ?? 0) + (p.alerts?.warn ?? 0) > 0)
    .sort((a, b) => (b.alerts?.error ?? 0) - (a.alerts?.error ?? 0) || (b.alerts?.warn ?? 0) - (a.alerts?.warn ?? 0));
  const shownAlerts = allAlerts ? alerts : alerts.slice(0, 5);
  const compactRow = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zinc-500/10';
  return (
    <>
      <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">Tổng quan</h2>
      <dl className="mt-3 grid grid-cols-3 overflow-hidden rounded-xl border border-line">
        {(Object.keys(NODE_TYPES) as GraphNodeType[]).map(t => (
          // dt before dd for valid markup; flex-col-reverse shows the number on top.
          <div key={t} className="flex min-w-0 flex-col-reverse border-line px-1 py-2 text-center [&:not(:nth-child(3n))]:border-r [&:nth-child(n+4)]:border-t" title={NODE_TYPES[t].label}>
            <dt className="mt-0.5 truncate text-[11px] text-zinc-500">{SHORT[t]}</dt>
            <dd className="flex items-center justify-center gap-1 text-base font-semibold tabular-nums text-zinc-900 dark:text-white"><Dot type={t} />{nodes.filter(n => n.type === t).length}</dd>
          </div>
        ))}
      </dl>

      {alerts.length > 0 && (
        <>
          <h3 className="mb-1 mt-5 flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5" /> {alerts.length} dự án cần chú ý
          </h3>
          <ul className="-mx-2">
            {shownAlerts.map(p => (
              <li key={p.id}>
                <button type="button" onClick={() => onFocus(p.id)} className={compactRow}>
                  <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{p.label}</span>
                  {(p.alerts?.error ?? 0) > 0 && <span className="shrink-0 rounded-md bg-red-500/10 px-1.5 text-[11px] font-semibold tabular-nums text-red-600 dark:text-red-400" title="Lỗi">{p.alerts!.error}</span>}
                  {(p.alerts?.warn ?? 0) > 0 && <span className="shrink-0 rounded-md bg-amber-500/10 px-1.5 text-[11px] font-semibold tabular-nums text-amber-700 dark:text-amber-400" title="Cảnh báo">{p.alerts!.warn}</span>}
                </button>
              </li>
            ))}
          </ul>
          {alerts.length > 5 && (
            <button type="button" onClick={() => setAllAlerts(v => !v)} className="mt-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white">
              {allAlerts ? 'Thu gọn' : `+${alerts.length - 5} dự án khác`}
            </button>
          )}
        </>
      )}

      <h3 className="mb-1 mt-5 text-xs font-medium text-zinc-500">Dự án gần đây</h3>
      <ul className="-mx-2">
        {projects.slice(0, 8).map(p => (
          <li key={p.id}>
            <button type="button" onClick={() => onFocus(p.id)} className={compactRow} title={`${(edges.get(p.id) ?? []).length} kết nối`}>
              <Dot type="project" />
              <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{p.label}</span>
              <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">{p.active}</span>
            </button>
          </li>
        ))}
      </ul>

      <p className="mt-auto pt-4 text-[11px] leading-relaxed text-zinc-400">
        Bấm để chọn · nhấp đúp để mở · kéo để dời · Esc để bỏ chọn. <span className="text-red-500">Đỏ</span> = lỗi, <span className="text-amber-500">vàng</span> = cảnh báo.
      </p>
    </>
  );
}

export function Details({ node, edges, onFocus, onClose, onFindPath, picking }: {
  node: GraphNode; edges: Edge[]; onFocus: (id: string) => void; onClose: () => void; onFindPath?: () => void; picking?: boolean;
}) {
  const of = (t: GraphNodeType) => edges.filter(e => e.node.type === t).sort((a, b) => b.weight - a.weight);
  const err = node.alerts?.error ?? 0, warn = node.alerts?.warn ?? 0;

  const chips = (t: GraphNodeType, title: string) => {
    const list = of(t);
    if (list.length === 0) return null;
    return (
      <>
        <h3 className={sectionTitle}>{title}</h3>
        <div className="flex flex-wrap gap-1.5">
          {list.map(e => (
            <button key={e.node.id} type="button" onClick={() => onFocus(e.node.id)}
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-2.5 text-xs text-zinc-700 hover:bg-zinc-500/10 dark:text-slate-200">
              <Dot type={t} />{e.node.label}<span className="tabular-nums text-zinc-400">{e.weight}</span>
            </button>
          ))}
        </div>
      </>
    );
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-medium text-zinc-500"><Dot type={node.type} />{NODE_TYPES[node.type].label}</p>
        <button type="button" onClick={onClose} aria-label="Bỏ chọn" className="ui-icon-button h-8 w-8"><X className="h-4 w-4" /></button>
      </div>
      <h2 className="mt-2 break-words text-xl font-semibold leading-snug text-zinc-900 dark:text-white">{node.label}</h2>

      {node.type === 'project' && (
        <>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-zinc-500">
            {node.status && <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{node.status}</span>}
            Hoạt động {node.active}
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-2">
            {([[MessagesSquare, 'Phiên', node.sessions], [FileText, 'Bản ghi', node.records], [ScrollText, 'Log', node.logs]] as const).map(([Icon, k, v]) => (
              <div key={k} className="rounded-xl border border-line px-3 py-2.5">
                <dt className="flex items-center gap-1 text-xs text-zinc-500"><Icon className="h-3.5 w-3.5" />{k}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-zinc-900 dark:text-white">{v ?? 0}</dd>
              </div>
            ))}
          </dl>
          {(err > 0 || warn > 0) && node.href && (
            <Link href={`${node.href}?tab=logs`}
              className={`mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 font-medium ${err > 0 ? 'border-red-500/25 bg-red-500/5 text-red-600 dark:text-red-400' : 'border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400'}`}>
              <AlertTriangle className="h-4 w-4 shrink-0" /> {alertText(node)} trong nhật ký <ArrowUpRight className="ml-auto h-4 w-4" />
            </Link>
          )}
        </>
      )}
      {node.type === 'session' && <p className="mt-1.5 text-zinc-500">{node.records ?? 0} bản ghi · hoạt động {node.active}</p>}
      {node.type === 'memory' && (
        <>
          <p className="mt-1.5 text-zinc-500">{node.pinned && <span className="mr-1.5 font-medium text-primary">Đã ghim ·</span>}{kindLabel(node.memoryKind ?? 'note')} · cập nhật {node.active}</p>
          {node.excerpt && <p className="mt-3 line-clamp-6 rounded-xl border border-line bg-zinc-500/[0.04] px-3 py-2.5 text-[13px] leading-relaxed text-zinc-700 dark:text-slate-200">{plainText(node.excerpt)}</p>}
        </>
      )}
      {node.type === 'file' && <p className="mt-1.5 text-zinc-500">{fmtSize(node.size ?? 0)}{node.mime && ` · ${node.mime}`} · tải lên {node.active}</p>}
      {node.type === 'file' && node.download && (
        <a href={node.download} className="ui-pill ui-pill-primary mt-5 inline-flex h-10 w-full items-center justify-center gap-1.5">
          <Download className="h-4 w-4" /> Tải về
        </a>
      )}
      {(node.type === 'kind' || node.type === 'source') && (
        <p className="mt-1.5 text-zinc-500">{node.weight} {node.type === 'kind' ? 'bản ghi' : 'dòng log'} trong {node.projects ?? 0} dự án</p>
      )}

      {node.href && (
        <Link href={node.href} className={`ui-pill mt-5 inline-flex h-10 w-full items-center justify-center gap-1.5 ${node.type === 'file' ? 'ui-pill-glass !mt-2' : 'ui-pill-primary'}`}>
          {node.type === 'project' ? 'Mở dự án' : node.type === 'file' ? 'Xem trong dự án' : node.type === 'memory' ? 'Mở memory' : 'Mở phiên chat'} <ArrowUpRight className="h-4 w-4" />
        </Link>
      )}

      {onFindPath && (
        <button type="button" onClick={onFindPath} aria-pressed={picking}
          className={`ui-pill mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 ${picking ? 'bg-violet-600 text-white' : 'ui-pill-glass'}`}>
          <Route className="h-4 w-4" /> {picking ? 'Đang chờ chọn nút đích…' : 'Tìm đường tới…'}
        </button>
      )}

      {node.type === 'memory' && edges.some(e => e.relation) && (
        <>
          <h3 className={sectionTitle}>Liên kết</h3>
          <ul className="-mx-2 space-y-0.5">
            {edges.filter(e => e.relation).map(e => (
              <li key={e.node.id}>
                <button type="button" onClick={() => onFocus(e.node.id)} className={row}>
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] text-zinc-500">{relationPhrase(e)}</span>
                    <span className="block truncate text-zinc-800 dark:text-slate-100">{e.node.label}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {node.type === 'project' && node.href && (
        <Link href={`${node.href}?tab=graph`} className="ui-pill ui-pill-glass mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5">
          <GitBranch className="h-4 w-4" /> Bản đồ phiên
        </Link>
      )}

      {node.type === 'project' && of('session').length > 0 && (
        <>
          <h3 className={sectionTitle}>Phiên gần đây</h3>
          <ul className="-mx-2 space-y-0.5">
            {of('session').map(e => (
              <li key={e.node.id} className="group flex items-center gap-1 rounded-xl hover:bg-zinc-500/10">
                <button type="button" onClick={() => onFocus(e.node.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left">
                  <Dot type="session" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-zinc-800 dark:text-slate-100">{e.node.label}</span>
                    <span className="block text-xs text-zinc-500">{e.node.records ?? 0} bản ghi · {e.node.active}</span>
                  </span>
                </button>
                {e.node.href && (
                  <Link href={e.node.href} aria-label={`Mở phiên ${e.node.label}`}
                    className="mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 opacity-0 transition hover:text-zinc-900 focus:opacity-100 group-hover:opacity-100 dark:hover:text-white">
                    <ArrowUpRight className="h-4 w-4" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {node.type === 'project' && chips('kind', 'Loại bản ghi')}
      {node.type === 'project' && chips('source', 'Nguồn log')}
      {node.type === 'project' && of('memory').length > 0 && (
        <>
          <h3 className={sectionTitle}>Memory</h3>
          <ul className="-mx-2 space-y-0.5">
            {of('memory').map(e => (
              <li key={e.node.id}>
                <button type="button" onClick={() => onFocus(e.node.id)} className={row}>
                  <Dot type="memory" />
                  <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{e.node.label}</span>
                  {e.node.pinned && <span className="shrink-0 text-[11px] text-primary">ghim</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {(node.type === 'project' || node.type === 'session') && of('file').length > 0 && (
        <>
          <h3 className={sectionTitle}>File gần đây</h3>
          <ul className="-mx-2 space-y-0.5">
            {of('file').map(e => (
              <li key={e.node.id}>
                <button type="button" onClick={() => onFocus(e.node.id)} className={row}>
                  <Dot type="file" />
                  <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{e.node.label}</span>
                  <span className="shrink-0 text-xs tabular-nums text-zinc-400">{fmtSize(e.node.size ?? 0)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {node.type === 'file' && of('session').length > 0 && (
        <>
          <h3 className={sectionTitle}>Đính kèm phiên</h3>
          <ul className="-mx-2 space-y-0.5">
            {of('session').map(e => (
              <li key={e.node.id}>
                <button type="button" onClick={() => onFocus(e.node.id)} className={row}>
                  <Dot type="session" />
                  <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{e.node.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {node.type !== 'project' && of('project').length > 0 && (
        <>
          <h3 className={sectionTitle}>{node.type === 'session' || node.type === 'file' || node.type === 'memory' ? 'Thuộc dự án' : 'Dùng trong'}</h3>
          <ul className="-mx-2 space-y-0.5">
            {of('project').map(e => (
              <li key={e.node.id}>
                <button type="button" onClick={() => onFocus(e.node.id)} className={row}>
                  <Avatar label={e.node.label} small />
                  <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{e.node.label}</span>
                  {node.type !== 'session' && node.type !== 'file' && node.type !== 'memory' && <span className="shrink-0 text-xs tabular-nums text-zinc-400">{e.weight}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** The route lit on the map: each node, and between two of them what joins them. */
export function RouteView({ route, target, edges, onPeek, onClose }: {
  route: GraphNode[] | null; target: GraphNode | null; edges: Map<string, Edge[]>; onPeek: (id: string) => void; onClose: () => void;
}) {
  const join = (a: GraphNode, b: GraphNode) => {
    const e = (edges.get(a.id) ?? []).find(x => x.node.id === b.id);
    return e?.relation ? relationPhrase(e) : b.type === 'project' || a.type === 'project' ? (a.type === 'project' ? 'chứa' : 'thuộc') : 'nối với';
  };
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-medium text-violet-600 dark:text-violet-400"><Route className="h-3.5 w-3.5" /> Đường đi</p>
        <button type="button" onClick={onClose} aria-label="Thoát tìm đường" className="ui-icon-button h-8 w-8"><X className="h-4 w-4" /></button>
      </div>
      {!route ? (
        <p className="mt-3 text-zinc-500">Không có đường nào tới <span className="font-medium text-zinc-800 dark:text-slate-100">{target?.label}</span>.</p>
      ) : (
        <>
          <h2 className="mt-2 text-lg font-semibold leading-snug text-zinc-900 dark:text-white">{route.length - 1} bước</h2>
          <ol className="mt-3">
            {route.map((n, i) => (
              <li key={n.id}>
                {i > 0 && <p className="flex items-center gap-1.5 py-1 pl-3 text-[11px] text-zinc-500"><ArrowDown className="h-3 w-3" />{join(route[i - 1], n)}</p>}
                <div className={`flex items-center rounded-xl border hover:bg-zinc-500/10 ${i === 0 || i === route.length - 1 ? 'border-violet-500/40' : 'border-line'}`}>
                  <button type="button" onClick={() => onPeek(n.id)} className="flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2 text-left">
                    <Dot type={n.type} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-zinc-800 dark:text-slate-100">{n.label}</span>
                      <span className="block text-[11px] text-zinc-400">{NODE_TYPES[n.type].label}</span>
                    </span>
                  </button>
                  {n.href && <Link href={n.href} aria-label={`Mở ${n.label}`} className="mr-2 text-zinc-400 hover:text-zinc-900 dark:hover:text-white"><ArrowUpRight className="h-4 w-4" /></Link>}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}
