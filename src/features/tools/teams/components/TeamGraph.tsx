'use client';

/*
 * The team drawn the way a swarm view draws its agents, on a dark panel.
 *
 * Two views. "Tổ ong" (hive): the user sits in the middle hexagon and the bots in hexagons around them, clockwise in
 * working order; a done bot's cell turns green, the working one glows, and lines show the hand-off just made and the
 * one waiting. "Sơ đồ" (graph): the user, the bots and the result as pills on a ring, joined by thin arrows, the one
 * being travelled lit with a moving dot.
 *
 * A replay bar steps or plays through the relay, and a "message" under the canvas says what the current bot hands
 * to the next. With `onAdd` the graph is a builder for the team form: no replay, a "+" adds a bot, and a click on a
 * bot opens it for editing.
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Hexagon, Pause, Play, Plus, RotateCcw, Share2, SkipBack } from 'lucide-react';
import { botHex } from '../lib/colors';
import type { GraphPt, TeamLayout, TeamLink } from '../lib/limits';

type Node = { name: string; role: string; handoff?: string | null; posX?: number | null; posY?: number | null };
/** A node of the graph: the user, a bot (its index), or the result. */
export type GraphKey = 'start' | 'end' | number;
/** What the builder can do on the graph. */
export type GraphEdit = {
  onMove: (key: GraphKey, p: GraphPt) => void;
  onLink: (from: number, to: number) => void;
  onUnlink: (from: number, to: number) => void;
  onReset: () => void;
};
type Pt = { x: number; y: number };
type View = 'hive' | 'graph';

const GREEN = '#7cb36a';

export default function TeamGraph({ members, outcome, layout, links = [], at, onPick, onAdd, edit }: {
  members: Node[]; outcome: string | null; layout?: TeamLayout | null; links?: TeamLink[]; at: number; onPick: (i: number) => void; onAdd?: () => void; edit?: GraphEdit;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [view, setView] = useState<View>(edit ? 'graph' : 'hive');
  const [playing, setPlaying] = useState(false);
  const [still] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => (at >= members.length - 1 ? setPlaying(false) : onPick(at + 1)), 2400);
    return () => clearTimeout(t);
  }, [playing, at, members.length, onPick]);

  const n = members.length;
  const go = (i: number) => { setPlaying(false); onPick(Math.max(0, Math.min(n - 1, i))); };
  const play = () => { if (at >= n - 1) onPick(0); setPlaying(p => !p); };
  const pick = (i: number) => { setPlaying(false); onPick(i); };
  const cur = members[at];

  return (
    <section className="overflow-hidden rounded-[28px] border border-white/10 bg-[#0c0c0e] text-white shadow-[0_30px_70px_-35px_rgb(0_0_0/0.6)]">
      {/* Title row, and the replay bar (not in the builder). */}
      <div className="border-b border-white/[0.07] px-5 pt-4 pb-3 md:px-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-semibold">{onAdd ? 'Sơ đồ đội' : 'Cách đội làm việc'}</p>
          <span className="flex items-center gap-1.5 text-xs text-white/60">
            <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${playing ? 'animate-pulse' : ''}`} />
            {onAdd ? `${n} bot` : playing ? 'Đang chạy' : 'Sẵn sàng'}
          </span>
        </div>
        {!onAdd && (
          <div className="mt-3 flex items-center gap-1">
            <Ctl label="Về đầu" onClick={() => go(0)} disabled={at === 0}><SkipBack size={14} /></Ctl>
            <Ctl label="Bot trước" onClick={() => go(at - 1)} disabled={at === 0}><ChevronLeft size={16} /></Ctl>
            <button type="button" onClick={play} aria-label={playing ? 'Dừng' : 'Phát'}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition hover:bg-white/20">
              {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="translate-x-px" />}
            </button>
            <Ctl label="Bot sau" onClick={() => go(at + 1)} disabled={at === n - 1}><ChevronRight size={16} /></Ctl>
            <input type="range" min={0} max={Math.max(0, n - 1)} value={at} onChange={e => go(Number(e.target.value))} aria-label="Bước"
              className="team-scrub mx-2 h-1 min-w-0 flex-1 cursor-pointer appearance-none rounded-full"
              style={{ background: `linear-gradient(to right, #fff ${(at / Math.max(1, n - 1)) * 100}%, rgb(255 255 255 / .15) 0)` }} />
          </div>
        )}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-white/50">
            {onAdd ? (view === 'graph' && edit ? 'Kéo bot để đổi chỗ. Kéo chấm @ của một bot thả vào bot khác để chúng trao đổi.' : 'Bấm một bot để sửa, bấm + để thêm.') : <><span className="font-medium text-white">Bước {at + 1}</span> trên {n} · {at} bot đã xong</>}
          </p>
          <div className="flex rounded-lg bg-white/[0.06] p-0.5 text-[13px]">
            {([['hive', 'Tổ ong', Hexagon], ['graph', 'Sơ đồ', Share2]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 transition ${view === v ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white/80'}`}>
                <Icon size={13} />{label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={box} className="relative">
        {w > 0 && (view === 'hive'
          ? <Hive w={w} members={members} links={links} at={onAdd ? -1 : at} sel={at} onPick={pick} onAdd={onAdd} />
          : <Ring w={w} members={members} outcome={outcome} layout={layout} links={links} at={onAdd ? -1 : at} sel={at} still={still} onPick={pick} onAdd={onAdd} edit={edit} />)}
      </div>

      {/* Legend. */}
      {!onAdd && <div className="flex flex-wrap gap-x-5 gap-y-1.5 px-5 pb-4 text-[12px] text-white/45 md:px-6">
        {view === 'hive' ? (
          <>
            <span className="flex items-center gap-2"><i className="h-px w-5 bg-[#7cb36a]" />Đã xong</span>
            <span className="flex items-center gap-2"><i className="h-px w-5 bg-sky-400" />Vừa giao</span>
            <span className="flex items-center gap-2"><i className="w-5 border-t border-dashed border-amber-300" />Đang chờ</span>
          </>
        ) : (
          <>
            <span className="flex items-center gap-2"><i className="h-px w-5 bg-white/50" />Giao kết quả</span>
            <span className="flex items-center gap-2"><i className="w-5 border-t border-dashed border-white/30" />Chưa tới</span>
            <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full bg-emerald-400" />Đang làm</span>
            {links.length > 0 && <span className="flex items-center gap-2"><i className="w-5 border-t border-dashed border-amber-400" />Trao đổi chéo</span>}
          </>
        )}
      </div>}
      {onAdd && <div className="h-3" />}

      {/* The current hand-off, as a message from one bot to the next. */}
      {!onAdd && cur && (
        <div key={at} className="team-fade mx-4 mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4 md:mx-6">
          <p className="flex flex-wrap items-center gap-x-2 text-[13px]">
            <span className="font-semibold">{cur.name}</span>
            <span className="text-white/40">→</span>
            <span className="text-sky-300">@{at < n - 1 ? members[at + 1].name : 'Bạn'}</span>
            <span className="ml-auto text-xs tabular-nums text-white/40">#{at + 1}</span>
          </p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-white/80">
            <span className="text-white/40">[xong]</span> {cur.handoff || (at < n - 1 ? 'Kết quả của bước này' : outcome || 'Kết quả cuối cùng')}
          </p>
          {links.filter(l => l.from === at).map(l => (
            <p key={l.to} className="mt-1 text-[13px] text-amber-300/90">⇄ Nhắn <span className="font-medium">@{members[l.to]?.name}</span> khi {l.when}</p>
          ))}
        </div>
      )}
    </section>
  );
}

function Ctl({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70 transition hover:bg-white/10 hover:text-white disabled:opacity-25 disabled:hover:bg-transparent">{children}</button>
  );
}

/* ---------- Hive ---------- */

// Flat-topped hexagons. Ring one is the six neighbours of the middle, clockwise from the top; ring two takes the rest.
const RING1: Pt[] = [{ x: 0, y: -1 }, { x: 0.75, y: -0.5 }, { x: 0.75, y: 0.5 }, { x: 0, y: 1 }, { x: -0.75, y: 0.5 }, { x: -0.75, y: -0.5 }];
const RING2: Pt[] = [{ x: 1.5, y: 0 }, { x: -1.5, y: 0 }, { x: 1.5, y: -1 }, { x: -1.5, y: -1 }];
const HEX = 'polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)';
// Which ring-one cells a team of n takes, clockwise from the upper left, spread round the middle.
const SPREAD: Record<number, number[]> = { 1: [5], 2: [5, 2], 3: [5, 1, 3], 4: [5, 1, 2, 4], 5: [5, 0, 1, 2, 4], 6: [5, 0, 1, 2, 3, 4] };

function Hive({ w, members, links, at, sel, onPick, onAdd }: {
  w: number; members: Node[]; links: TeamLink[]; at: number; sel: number; onPick: (i: number) => void; onAdd?: () => void;
}) {
  const slots = members.length + (onAdd ? 1 : 0);
  const W = Math.min(196, (w - 16) / (slots > 6 ? 3.9 : 2.55));
  const H = W * 0.866;
  const order = slots <= 6 ? SPREAD[slots] : [5, 0, 1, 2, 3, 4];
  const unit = (i: number) => (i < 6 ? RING1[order[i]] : RING2[i - 6]);
  // Only as tall as the cells in use.
  const ys = [0, ...Array.from({ length: slots }, (_, i) => unit(i).y)];
  const top = Math.min(...ys), h = (Math.max(...ys) - top + 1) * H + 32;
  const c = { x: w / 2, y: 16 + H / 2 - top * H };
  const pos = (i: number): Pt => ({ x: c.x + unit(i).x * W, y: c.y + unit(i).y * H });
  // Wires join the numbered badges, below the names.
  const port = (i: number): Pt => ({ x: pos(i).x, y: pos(i).y + H * 0.2 });

  return (
    <div className="relative" style={{ height: h }}>
      <svg width={w} height={h} className="pointer-events-none absolute inset-0 z-10 mix-blend-screen" aria-hidden>
        {at > 0 && <line x1={port(at - 1).x} y1={port(at - 1).y} x2={port(at).x} y2={port(at).y} stroke="#38bdf8" strokeWidth={1.5} />}
        {at > 0 && <circle cx={port(at).x} cy={port(at).y} r={3} fill="#38bdf8" />}
        {links.filter(l => l.from === sel || l.to === sel).map(l => (
          <line key={`${l.from}-${l.to}`} x1={port(l.from).x} y1={port(l.from).y - H * 0.08} x2={port(l.to).x} y2={port(l.to).y - H * 0.08} stroke="#fbbf24" strokeOpacity={0.75} strokeWidth={1.25} strokeDasharray="3 4" />
        ))}
        {at >= 0 && at < members.length - 1 && (
          <line x1={port(at).x} y1={port(at).y} x2={port(at + 1).x} y2={port(at + 1).y} stroke="#fcd34d" strokeWidth={1.5} strokeDasharray="5 5" className="team-dash" />
        )}
      </svg>

      {/* The user, in the middle. */}
      <Cell at={c} W={W} H={H} ring="rgb(255 255 255 / .14)" fill="rgb(255 255 255 / .03)">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-lg">🙂</span>
        <span className="mt-1.5 text-[13px] font-semibold">Bạn</span>
        <span className="text-[11px] text-white/45">{onAdd ? `${members.length} bot` : `${Math.max(0, at)} trên ${members.length} xong`}</span>
      </Cell>

      {members.map((m, i) => {
        const isDone = at >= 0 && i < at, live = i === at, picked = i === sel;
        return (
          <Cell key={i} at={pos(i)} W={W} H={H} onClick={() => onPick(i)} pressed={picked}
            ring={isDone ? GREEN : live || picked ? botHex(i) : 'rgb(255 255 255 / .1)'}
            fill={isDone ? 'rgb(124 179 106 / .09)' : live ? `${botHex(i)}1f` : 'rgb(255 255 255 / .025)'}>
            <span className="line-clamp-2 font-semibold leading-tight" style={{ paddingInline: W * 0.17, fontSize: W < 150 ? 11.5 : 13 }}>{m.name}</span>
            <span className="mt-0.5 text-[11px] tabular-nums text-white/45">Bước {i + 1} · {isDone ? '1/1' : '0/1'}{links.some(l => l.from === i || l.to === i) && <span className="text-amber-300"> · ⇄ {links.filter(l => l.from === i || l.to === i).length}</span>}</span>
            <span className="relative mt-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: botHex(i), boxShadow: live ? `0 0 18px ${botHex(i)}` : undefined }}>{i + 1}</span>
              <span className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ring-2 ring-[#0c0c0e] ${isDone ? 'bg-emerald-400' : live ? 'animate-pulse bg-amber-300' : 'bg-white/25'}`} />
            </span>
          </Cell>
        );
      })}

      {onAdd && (
        <Cell at={pos(members.length)} W={W} H={H} onClick={onAdd} ring="rgb(96 165 250 / .45)" fill="rgb(96 165 250 / .06)">
          <Plus size={22} className="text-sky-300" />
          <span className="mt-1 text-[12.5px] font-medium text-sky-300">Thêm bot</span>
        </Cell>
      )}
    </div>
  );
}

function Cell({ at, W, H, ring, fill, onClick, pressed, children }: {
  at: Pt; W: number; H: number; ring: string; fill: string; onClick?: () => void; pressed?: boolean; children: React.ReactNode;
}) {
  const Tag = onClick ? 'button' : 'div';
  // The border is a hexagon behind a slightly smaller one: clip-path has no stroke.
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick ? pressed : undefined}
      className={`absolute -translate-x-1/2 -translate-y-1/2 transition ${onClick ? 'hover:brightness-125' : ''}`}
      style={{ left: at.x, top: at.y, width: W - 4, height: H - 4, clipPath: HEX, background: ring }}>
      <span className="absolute flex flex-col items-center justify-center text-center" style={{ inset: 2, clipPath: HEX, background: `linear-gradient(${fill}, ${fill}), #0c0c0e` }}>
        {children}
      </span>
    </Tag>
  );
}

/* ---------- Graph ---------- */

const AMBER = '#fbbf24';

function Ring({ w, members, outcome, layout, links, at, sel, still, onPick, onAdd, edit }: {
  w: number; members: Node[]; outcome: string | null; layout?: TeamLayout | null; links: TeamLink[]; at: number; sel: number; still: boolean;
  onPick: (i: number) => void; onAdd?: () => void; edit?: GraphEdit;
}) {
  // Nodes: the user, the bots, maybe "+", the result. Arranged by themselves in a zigzag, in working order: left to
  // right on wide screens, top to bottom on phones. Neighbours sit on different lines, so a straight arrow never runs
  // through a node between its ends. A node the author moved keeps its place.
  const n = members.length;
  const count = n + (onAdd ? 3 : 2);
  const narrow = w < 560;
  const step = narrow ? 72 : (w - 48) / count;
  const h = narrow ? count * step + 40 : 300;
  const pillW = narrow ? Math.min(150, w * 0.5) : Math.min(210, step * 2 - 14), half = { x: pillW / 2 + 4, y: 19 };
  const auto = (k: number): Pt => (narrow
    ? { x: k % 2 ? w * 0.68 : w * 0.32, y: 40 + k * step }
    : { x: 24 + step * (k + 0.5), y: k % 2 ? 196 : 96 });
  const addAt = onAdd ? count - 2 : -1;
  const keyOf = (k: number): GraphKey | null => (k === 0 ? 'start' : k === count - 1 ? 'end' : k <= n ? k - 1 : null);
  const clamp = (p: Pt): Pt => ({
    x: Math.min(w - Math.min(pillW / 2, w / 4) - 6, Math.max(Math.min(pillW / 2, w / 4) + 6, p.x)),
    y: Math.min(h - 24, Math.max(24, p.y)),
  });
  const stored = (k: number): Pt | null => {
    const key = keyOf(k);
    const f = key === 'start' ? layout?.start : key === 'end' ? layout?.end
      : typeof key === 'number' && members[key].posX != null && members[key].posY != null ? { x: members[key].posX!, y: members[key].posY! } : null;
    return f ? clamp({ x: f.x * w, y: f.y * h }) : null;
  };

  const [drag, setDrag] = useState<{ k: number; p: Pt } | null>(null);
  const [link, setLink] = useState<{ from: number; p: Pt } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const press = useRef<{ k: number; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  const suppress = useRef(false);
  const canvas = useRef<HTMLDivElement>(null);

  const pts: Pt[] = Array.from({ length: count }, (_, k) => {
    if (drag?.k === k) return drag.p;
    return stored(k) ?? auto(k);
  });
  const node = at < 0 ? -1 : at + 1;

  useEffect(() => { if (!hint) return; const t = setTimeout(() => setHint(null), 2600); return () => clearTimeout(t); }, [hint]);

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const startMove = (k: number) => (e: RPointerEvent) => {
    if (!edit || keyOf(k) === null || e.button !== 0) return;
    const p = local(e);
    press.current = { k, x: p.x, y: p.y, dx: pts[k].x - p.x, dy: pts[k].y - p.y, moved: false };
    canvas.current!.setPointerCapture(e.pointerId);
  };
  const startLink = (i: number) => (e: RPointerEvent) => {
    if (!edit) return;
    e.stopPropagation(); e.preventDefault();
    setLink({ from: i, p: local(e) });
    canvas.current!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent) => {
    const p = local(e);
    if (link) { setLink({ ...link, p }); return; }
    const s = press.current; if (!s) return;
    if (!s.moved && Math.hypot(p.x - s.x, p.y - s.y) < 4) return;
    s.moved = true;
    setDrag({ k: s.k, p: clamp({ x: p.x + s.dx, y: p.y + s.dy }) });
  };
  const onUp = (e: RPointerEvent) => {
    if (link && edit) {
      const p = local(e);
      // The bot under the pointer, if any.
      let to = -1, best = 56;
      members.forEach((_, j) => { const d = Math.hypot(pts[j + 1].x - p.x, pts[j + 1].y - p.y); if (d < best) { best = d; to = j; } });
      if (to >= 0 && to !== link.from) {
        if (links.some(l => l.from === link.from && l.to === to)) setHint('Hai bot này đã có đường trao đổi theo chiều đó.');
        else edit.onLink(link.from, to);
      }
      setLink(null);
      return;
    }
    const s = press.current; press.current = null;
    if (s?.moved && drag && edit) {
      const key = keyOf(s.k);
      if (key !== null) edit.onMove(key, { x: +(drag.p.x / w).toFixed(4), y: +(drag.p.y / h).toFixed(4) });
      suppress.current = true;
      setTimeout(() => { suppress.current = false; }, 0);
    }
    setDrag(null);
  };
  const click = (fn: () => void) => () => { if (!suppress.current) fn(); };

  // A straight wire between two pills, cut at their edges. `shift` moves it sideways, so a loop between two
  // neighbours runs beside the relay arrow instead of on top of it.
  const edge = (a: Pt, b: Pt, shift = 0) => {
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * shift, ny = (dx / len) * shift;
    const t = Math.min(half.x / Math.abs(dx || 1e-6), half.y / Math.abs(dy || 1e-6), 0.45);
    const p = { x: a.x + dx * t + nx, y: a.y + dy * t + ny }, q = { x: b.x - dx * t + nx, y: b.y - dy * t + ny };
    return { d: `M${p.x},${p.y} L${q.x},${q.y}`, mid: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } };
  };
  const moved = !!(layout?.start || layout?.end || members.some(m => m.posX != null));

  return (
    <div ref={canvas} className={`relative select-none ${edit ? 'touch-none' : ''}`} style={{ height: h }}
      onPointerMove={edit ? onMove : undefined} onPointerUp={edit ? onUp : undefined} onPointerCancel={() => { press.current = null; setDrag(null); setLink(null); }}>
      <svg width={w} height={h} className="absolute inset-0" aria-hidden>
        <defs>
          {(['rgb(255 255 255 / .55)', '#ffffff', 'rgb(255 255 255 / .25)', AMBER] as const).map((fill, k) => (
            <marker key={k} id={`tg-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,1 L10,5 L0,9 z" fill={fill} />
            </marker>
          ))}
        </defs>
        {pts.slice(1).map((b, i) => {
          const { d, mid } = edge(pts[i], b);
          const state = onAdd ? (i < n ? 0 : 2) : i < node ? 0 : i === node ? 1 : 2;
          return (
            <g key={i}>
              <path d={d} fill="none" markerEnd={`url(#tg-${state})`}
                stroke={['rgb(255 255 255 / .45)', '#fff', 'rgb(255 255 255 / .18)'][state]}
                strokeWidth={state === 1 ? 2.25 : 1.5} strokeDasharray={state === 2 ? '4 5' : undefined} />
              {state === 1 && !still && <circle key={node} r={3.5} fill="#fff"><animateMotion dur="1.5s" repeatCount="indefinite" path={d} /></circle>}
              <text x={mid.x} y={mid.y} dy={-7} textAnchor="middle" fill="rgb(255 255 255 / .4)" fontSize={11}>{i + 1}</text>
            </g>
          );
        })}
        {/* Cross-talk: a bot messaging another, either way. Drawn beside the straight line between them, so the two
            directions and the relay arrow each keep their own lane. In the builder a click takes one away. */}
        {links.map(l => {
          if (!members[l.from] || !members[l.to]) return null;
          const { d, mid } = edge(pts[l.from + 1], pts[l.to + 1], 8);
          const live = !onAdd && (at === l.from || at === l.to);
          return (
            <g key={`${l.from}-${l.to}`} className={edit ? 'cursor-pointer' : ''} style={{ pointerEvents: edit ? 'auto' : 'none' }}
              onClick={edit ? () => edit.onUnlink(l.from, l.to) : undefined}>
              {edit && <path d={d} fill="none" stroke="transparent" strokeWidth={14}><title>{`${members[l.from].name} → ${members[l.to].name}: ${l.when}. Bấm để bỏ.`}</title></path>}
              <path d={d} fill="none" stroke={AMBER} strokeOpacity={live ? 1 : 0.6} strokeWidth={live ? 1.9 : 1.4} strokeDasharray="6 5" markerEnd="url(#tg-3)" className={live ? 'team-dash' : ''} />
              <circle cx={mid.x} cy={mid.y} r={7} fill="#0c0c0e" stroke={AMBER} strokeOpacity={0.6} />
              <text x={mid.x} y={mid.y} dy={3.5} textAnchor="middle" fill={AMBER} fontSize={9.5}>@</text>
            </g>
          );
        })}
        {link && (() => {
          const a = pts[link.from + 1];
          return <path d={`M${a.x},${a.y} L${link.p.x},${link.p.y}`} stroke={AMBER} strokeWidth={1.75} strokeDasharray="6 5" markerEnd="url(#tg-3)" fill="none" />;
        })()}
      </svg>

      <Pill at={pts[0]} width={pillW} dot="ring" label="Bạn" icon={<span className="text-sm">🙂</span>} grab={!!edit} onPointerDown={startMove(0)} dragging={drag?.k === 0} />
      {members.map((m, i) => (
        <Pill key={i} at={pts[i + 1]} width={pillW} label={m.name} onClick={click(() => onPick(i))} active={i === sel} tint={botHex(i)}
          grab={!!edit} onPointerDown={startMove(i + 1)} dragging={drag?.k === i + 1}
          target={!!link && i !== link.from}
          dot={at >= 0 && i < at ? 'done' : i === at ? 'live' : 'ring'}
          icon={<span className="flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold text-white" style={{ background: botHex(i) }}>{i + 1}</span>}
          handle={edit ? <span role="button" aria-label={`Kéo để ${m.name} nhắn một bot khác`} title="Kéo thả vào bot khác để hai bot trao đổi"
            onPointerDown={startLink(i)}
            className="absolute -bottom-2.5 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-crosshair items-center justify-center rounded-full border border-amber-400/70 bg-[#1a1608] text-[10px] text-amber-300 opacity-70 transition hover:scale-110 hover:opacity-100">@</span> : undefined} />
      ))}
      {onAdd && <Pill at={pts[addAt]} width={pillW} label="Thêm bot" onClick={click(onAdd)} dashed icon={<Plus size={15} />} />}
      <Pill at={pts[count - 1]} width={pillW} label={outcome || 'Kết quả'} dot="ring" icon={<span className="text-sm">🏁</span>} grab={!!edit} onPointerDown={startMove(count - 1)} dragging={drag?.k === count - 1} />

      {edit && moved && (
        <button type="button" onClick={edit.onReset} className="absolute right-3 top-3 flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 py-1 text-xs text-white/60 transition hover:bg-white/10 hover:text-white">
          <RotateCcw size={12} />Tự sắp xếp
        </button>
      )}
      {hint && <p className="team-fade absolute inset-x-3 bottom-3 rounded-xl bg-amber-400/15 px-3 py-2 text-center text-xs text-amber-200">{hint}</p>}
    </div>
  );
}

function Pill({ at, width, label, icon, dot, onClick, active, tint, dashed, grab, dragging, handle, target, onPointerDown }: {
  at: Pt; width: number; label: string; icon: React.ReactNode; dot?: 'ring' | 'done' | 'live'; onClick?: () => void; active?: boolean; tint?: string; dashed?: boolean;
  grab?: boolean; dragging?: boolean; handle?: React.ReactNode; target?: boolean; onPointerDown?: (e: RPointerEvent) => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} aria-pressed={onClick && !dashed ? active : undefined} title={label} onPointerDown={onPointerDown}
      className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full border bg-[#121214] px-3 py-1.5 text-[13px] ${dragging ? 'z-20 scale-105 cursor-grabbing shadow-2xl' : 'transition'} ${grab && !dashed ? 'cursor-grab' : ''} ${target ? 'outline outline-2 outline-offset-2 outline-amber-400/60' : ''} ${
        dashed ? 'border-dashed border-sky-400/50 text-sky-300 hover:border-sky-300' : active ? 'border-white/70 text-white' : 'border-white/15 text-white/85 hover:border-white/40'}`}
      style={{ left: at.x, top: at.y, maxWidth: width, boxShadow: active && tint ? `0 0 0 3px ${tint}40, 0 0 22px ${tint}55` : undefined }}>
      <span className="relative shrink-0">
        {icon}
        {dot && <span className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ${dot === 'done' ? 'bg-emerald-400' : dot === 'live' ? 'animate-pulse bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'border border-white/40 bg-[#121214]'}`} />}
      </span>
      <span className="truncate">{label}</span>
      {handle}
    </Tag>
  );
}
