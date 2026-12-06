'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, ChevronRight, Gauge, Maximize, Minus, Pause, Play, Plus, Radio, RotateCcw, Search, Settings2, Sparkles, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import { ATLAS_TYPES, EDGE, FLAG, T, type Atlas, type AtlasType } from '../../lib/brainAtlas';
import { communities } from '../../lib/communities';
import { DEFAULT_FORCES, type ForceParams } from '../../lib/forceSim';
import { AtlasModel, type Added } from '../../lib/atlasModel';
import { createMotion, type Motion } from '../../lib/atlasMotion';
import type { BrainLiveEvent } from '@/features/brain/server/live';
import { fmtAgo } from '@/features/brain/components/format';

/*
 * The admin's brain atlas, in the manner of Obsidian's graph view: a dark canvas, small round nodes sized by
 * their links, thin lines, names that fade in as you zoom, a live force simulation you can tug at, and a
 * settings panel (filters, groups, display, forces).
 *
 * Built for tens of thousands of nodes:
 *  - the physics (lib/forceSim.ts: d3-style forces, Barnes–Hut repulsion) runs in a web worker and starts from the
 *    precomputed layout (lib/brainAtlas.ts), so the first frame is already the map and it only has to settle;
 *  - the worker sends one frame at a time and waits for the page to draw it; it sleeps once the graph is still;
 *  - sigma draws with WebGL (plain circles and lines); edge events are off, the reducers bail out early;
 *  - graph keys are indexes into the atlas arrays.
 */

/** Type colours per theme: pastel on the dark canvas (as Obsidian's), deeper on the light one so they still read. */
const COLORS: Record<'dark' | 'light', Record<AtlasType, string>> = {
  dark: { user: '#5eead4', project: '#93c5fd', session: '#a1a1aa', memory: '#f9a8d4', tag: '#86efac', kind: '#fcd34d', source: '#fdba74' },
  light: { user: '#0d9488', project: '#2563eb', session: '#71717a', memory: '#db2777', tag: '#16a34a', kind: '#ca8a04', source: '#ea580c' },
};
const LABEL: Record<AtlasType, string> = { user: 'Người dùng', project: 'Dự án', session: 'Phiên chat', memory: 'Memory', tag: 'Thẻ', kind: 'Loại bản ghi', source: 'Nguồn log' };
/** sigma's WebGL programs read hex and rgb, not hsl. */
function hslHex(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
type Theme = 'dark' | 'light';
/** Everything the canvas draws that depends on the theme. */
const PALETTE = {
  dark: {
    type: COLORS.dark, error: '#f87171', accent: '#a78bfa', dim: '#3a3a3d', dimEdge: '#2a2a2d', edge: ['#3f3f46', '#9d4f7c', '#34403a'],
    text: '#d4d4d8', hoverText: '#fafafa', dot: '#ffffff', grey: '#71717a', groupL: 0.72,
    fx: { records: '#67e8f9', logs: '#86efac', warn: '#fbbf24', error: '#f87171', files: '#c4b5fd', memory: '#f9a8d4', project: '#93c5fd', link: '#f472b6', remove: '#a1a1aa' },
  },
  light: {
    type: COLORS.light, error: '#dc2626', accent: '#7c3aed', dim: '#e4e4e7', dimEdge: '#ececef', edge: ['#d4d4d8', '#e7a3c5', '#bfd8c6'],
    text: '#3f3f46', hoverText: '#09090b', dot: '#18181b', grey: '#a1a1aa', groupL: 0.45,
    fx: { records: '#0891b2', logs: '#16a34a', warn: '#d97706', error: '#dc2626', files: '#7c3aed', memory: '#db2777', project: '#2563eb', link: '#db2777', remove: '#71717a' },
  },
} as const;
type Palette = (typeof PALETTE)[Theme];
/** Colour of community k: hues spread by the golden angle. Tiny groups stay grey. */
const groupColor = (pal: Palette, k: number, size: number) => (size < 3 ? pal.grey : hslHex((k * 137.508 + 160) % 360, 0.7, pal.groupL));
/** Positions from brainAtlas are in "leaf spacing" units; the physics works in d3's pixels. */
const SCALE = 14;

type NodeAttrs = { x: number; y: number; size: number; color: string; label: string; t: number };
type EdgeAttrs = { size: number; color: string; k: number };
type Display = { fade: number; nodeSize: number; linkWidth: number };
const DEFAULT_DISPLAY: Display = { fade: 5, nodeSize: 1, linkWidth: 1 };

type SectionKey = 'filters' | 'display' | 'forces';
const DEFAULT_SECTIONS: Record<SectionKey, boolean> = { filters: true, display: false, forces: false };
/** The map's settings, kept in this browser between visits (per host: lenote.dev and brain.lenote.dev each keep theirs). */
type Saved = { hidden: boolean[]; colorBy: 'type' | 'group'; forces: ForceParams; display: Display; panel: boolean; motion: boolean; sections: Record<SectionKey, boolean> };
const STORE_KEY = 'lenote:brain-atlas:v1';
const num = (v: unknown, min: number, max: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : dflt);
const bool = (v: unknown, dflt: boolean) => (typeof v === 'boolean' ? v : dflt);
/** Read what was saved, keeping only values that make sense (a stale or hand-edited entry falls back to defaults). */
function loadSettings(): Partial<Saved> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return {};
    const f = (raw.forces ?? {}) as Record<string, unknown>, d = (raw.display ?? {}) as Record<string, unknown>, sec = (raw.sections ?? {}) as Record<string, unknown>;
    const out: Partial<Saved> = {
      colorBy: raw.colorBy === 'type' ? 'type' : 'group',
      forces: { center: num(f.center, 0, 0.2, DEFAULT_FORCES.center), repel: num(f.repel, 0, 300, DEFAULT_FORCES.repel), link: num(f.link, 0, 2, DEFAULT_FORCES.link), distance: num(f.distance, 5, 200, DEFAULT_FORCES.distance) },
      display: { fade: num(d.fade, 0, 20, DEFAULT_DISPLAY.fade), nodeSize: num(d.nodeSize, 0.3, 3, DEFAULT_DISPLAY.nodeSize), linkWidth: num(d.linkWidth, 0.2, 4, DEFAULT_DISPLAY.linkWidth) },
      panel: bool(raw.panel, true), motion: bool(raw.motion, true),
      sections: { filters: bool(sec.filters, true), display: bool(sec.display, false), forces: bool(sec.forces, false) },
    };
    if (Array.isArray(raw.hidden) && raw.hidden.length === ATLAS_TYPES.length && raw.hidden.every(x => typeof x === 'boolean')) out.hidden = raw.hidden as boolean[];
    return out;
  } catch { return {}; }
}
function saveSettings(v: Saved) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(v)); } catch { /* private mode or full: settings just are not kept */ }
}

type FeedItem = { id: number; at: number; text: string; color: string; node: number };
type LiveState = 'connecting' | 'live' | 'offline' | 'paused';
const baseSize = (t: number, degree: number) => (t === T.user ? 9 : t === T.project ? 6 : 3.2) + Math.sqrt(degree) * 0.9;
/** Intro order: users, then projects, then everything else, each with a little scatter. */
const introDelay = (t: number, i: number) => (t === T.user ? 0 : t === T.project ? 220 : 480) + ((i * 2654435761) >>> 0) % 380;

const noop = () => () => {};

type AtlasProps = {
  atlas: Atlas;
  scopeUser: string | null;
  /** Origin of the Studio pages nodes link to: '' on the main site, the main site's origin on brain.lenote.dev. */
  studio?: string;
  /** Where "only this user's map" goes: this, then the user's id. */
  scopeBase?: string;
  /** Shown at the top of the side column, above the live feed (the page's own totals); replaces the built-in ones. */
  aside?: React.ReactNode;
  /**
   * Height of the map and the side column (Tailwind classes); the default fits Studio's page header.
   * `root` sizes the whole block, e.g. to fill a flex column ('min-h-0 flex-1' with map 'h-full').
   */
  height?: { map: string; side: string; root?: string };
  /** Look of the frame: Studio's plain canvas, or the Brain app's glass panel with a dot grid (as on /brain/map). */
  surface?: 'studio' | 'brain';
};

const SURFACE = {
  studio: {
    frame: 'relative overflow-hidden rounded-[1.25rem] bg-[#f4f4f5] ring-1 ring-black/5 transition-colors duration-300 dark:bg-[#1e1e1e] dark:ring-white/5',
    canvas: '',
    side: 'ui-admin-card',
  },
  brain: {
    frame: 'ui-panel relative overflow-hidden p-0',
    canvas: '[background-image:radial-gradient(circle,rgb(113_113_122/0.16)_1px,transparent_1.2px)] [background-size:24px_24px] dark:[background-image:radial-gradient(circle,rgb(148_163_184/0.12)_1px,transparent_1.2px)]',
    side: 'ui-panel',
  },
} as const;

export default function BrainAtlas({ atlas, scopeUser, studio = '', scopeBase = '/admin/brain/map?user=', aside, height = { map: 'h-[max(520px,calc(100dvh-270px))]', side: 'lg:max-h-[calc(100dvh-270px)]' }, surface = 'studio' }: AtlasProps) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  // The server cannot know the theme: render as it does (dark) until hydrated, then switch.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const theme: Theme = hydrated && resolvedTheme === 'light' ? 'light' : 'dark';
  const pal = PALETTE[theme];
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma<NodeAttrs, EdgeAttrs> | null>(null);
  const graphRef = useRef<Graph<NodeAttrs, EdgeAttrs> | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const motionRef = useRef<Motion | null>(null);
  const fitRef = useRef<(() => void) | null>(null);
  const autoFit = useRef<(() => void) | null>(null);
  const panelOpen = useRef(true);
  /** The atlas as live events change it; `version` tells React it changed. */
  const modelRef = useRef<AtlasModel | null>(null);
  if (modelRef.current === null) modelRef.current = new AtlasModel(atlas);
  const model = modelRef.current;
  const [version, setVersion] = useState(0);
  const [hidden, setHidden] = useState<boolean[]>(() => ATLAS_TYPES.map(() => false));
  const [colorBy, setColorBy] = useState<'type' | 'group'>('group');
  const [hover, setHover] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [forces, setForces] = useState<ForceParams>(DEFAULT_FORCES);
  const [display, setDisplay] = useState<Display>(DEFAULT_DISPLAY);
  const [panel, setPanel] = useState(true);
  const [stats, setStats] = useState<{ build: number; frame: number; tps: number; awake: boolean }>({ build: 0, frame: 0, tps: 0, awake: false });
  const [motionOn, setMotionOn] = useState(true);
  const [paused, setPaused] = useState(false);
  const [live, setLive] = useState<LiveState>('connecting');
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [sections, setSections] = useState(DEFAULT_SECTIONS);
  /** Settings are read from storage once the map starts (not during render: the server has no storage); saved after that. */
  const [restored, setRestored] = useState(false);

  const n = model.size;
  const adj = model.adj;
  /** Groups found from the links at load (memory relations count double, shared hubs a third). New nodes take their parent's colour. */
  const groups = useMemo(() => communities(atlas.id.length, atlas.edges, { weight: k => (k === EDGE.relation ? 2 : k === EDGE.hub ? 0.35 : 1) }), [atlas]);
  const colors = useMemo(() => {
    const byType = Array.from({ length: atlas.id.length }, (_, i) => (atlas.flags[i] & FLAG.error ? pal.error : pal.type[ATLAS_TYPES[atlas.type[i]]]));
    const byGroup = Array.from({ length: atlas.id.length }, (_, i) => groupColor(pal, groups.group[i], groups.sizes[groups.group[i]]));
    return { type: byType, group: byGroup };
  }, [atlas, groups, pal]);
  /** The largest groups, named after their most linked node. */
  const topGroups = useMemo(() => {
    const best = new Map<number, number>();
    for (let i = 0; i < atlas.id.length; i++) {
      const g = groups.group[i], cur = best.get(g);
      if (cur === undefined || model.adj[i].length > model.adj[cur].length) best.set(g, i);
    }
    return groups.sizes.slice(0, 10).map((size, g) => ({ g, size, name: model.label[best.get(g)!], node: best.get(g)! })).filter(x => x.size >= 3);
  }, [groups, atlas, model]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` stands for the model's contents
  const lowerLabels = useMemo(() => model.label.map(l => l.toLowerCase()), [model, version]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (q.length < 2) return [];
    const found: number[] = [];
    for (let i = 0; i < lowerLabels.length && found.length < 500; i++) if (!model.gone.has(i) && lowerLabels[i].includes(q)) found.push(i);
    return found.sort((a, b) => model.type[a] - model.type[b]);
  }, [q, lowerLabels, model]);

  /** What the reducers and label drawing read; a ref so changes never rebuild sigma. */
  const look = useRef<{ hidden: boolean[]; lit: Set<number> | null; focus: number | null; display: Display; colors: string[]; colorBy: 'type' | 'group'; pal: Palette }>({ hidden, lit: null, focus: null, display: DEFAULT_DISPLAY, colors: [], colorBy: 'group', pal });
  /** A node added live takes the group colour of the loaded node it hangs from. */
  const inherit = useRef(new Map<number, number>());

  /** Which nodes the physics moves: shown types, not removed. */
  const activeMask = useCallback(() => Uint8Array.from(model.type, (t, i) => (look.current.hidden[t] || model.gone.has(i) ? 0 : 1)), [model]);

  /* ── Build once per atlas ── */
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container || atlas.id.length === 0) return;
    let raf = 0;
    (async () => {
      const [{ default: GraphCtor }, { default: SigmaCtor }] = await Promise.all([import('graphology'), import('sigma')]);
      if (cancelled) return;
      const t0 = performance.now();
      // Saved settings first, so the first frame and the physics already use them.
      const saved = loadSettings();
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (saved.hidden) { look.current.hidden = saved.hidden; setHidden(saved.hidden); }
      if (saved.colorBy) { look.current.colorBy = saved.colorBy; setColorBy(saved.colorBy); }
      if (saved.display) { look.current.display = saved.display; setDisplay(saved.display); }
      if (saved.forces) setForces(saved.forces);
      if (saved.panel !== undefined) { panelOpen.current = saved.panel; setPanel(saved.panel); }
      if (saved.sections) setSections(saved.sections);
      const motion = !reduced && saved.motion !== false;
      setMotionOn(motion);
      setRestored(true);
      const n0 = atlas.id.length;

      // Obsidian sizes a node by how many links it has.
      const graph = new GraphCtor<NodeAttrs, EdgeAttrs>({ type: 'undirected', multi: false, allowSelfLoops: false });
      for (let i = 0; i < n0; i++) {
        const t = atlas.type[i];
        graph.addNode(String(i), {
          x: atlas.x[i] * SCALE, y: atlas.y[i] * SCALE, t, label: atlas.label[i],
          size: baseSize(t, model.adj[i].length),
          color: '',
        });
      }
      const pairs: number[] = [];
      for (let e = 0; e < atlas.edges.length; e += 3) {
        const a = atlas.edges[e], b = atlas.edges[e + 1], k = atlas.edges[e + 2];
        const sa = String(a), sb = String(b);
        if (a === b || graph.hasEdge(sa, sb)) continue;
        graph.addEdge(sa, sb, { k, size: k === EDGE.relation ? 1.4 : 0.8, color: '' });
        pairs.push(a, b);
      }

      const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
      const scaleOf = (i: number) => motionRef.current?.scale(i) ?? 1;
      const sigma = new SigmaCtor<NodeAttrs, EdgeAttrs>(graph, container, {
        enableEdgeEvents: false, renderEdgeLabels: false, zIndex: true,
        hideEdgesOnMove: n0 > 15_000, hideLabelsOnMove: n0 > 15_000,
        // Sizes live in graph units, so zooming scales nodes like Obsidian does (and keeps far views uncluttered).
        itemSizesReference: 'positions', zoomToSizeRatioFunction: (r: number) => r,
        minCameraRatio: 0.01, maxCameraRatio: 3, stagePadding: 30,
        labelFont: font, labelSize: 12, labelWeight: '400', labelColor: { color: look.current.pal.text },
        labelRenderedSizeThreshold: 3, labelDensity: 1, labelGridCellSize: 70,
        defaultEdgeColor: look.current.pal.edge[0],
        // Names under the node, fading in as the node grows on screen ("Text fade threshold").
        defaultDrawNodeLabel: (c, data, s) => {
          if (!data.label) return;
          const fade = look.current.display.fade;
          const a = Math.min(1, Math.max(0, (data.size - fade) / (fade * 0.6 + 1)));
          if (a <= 0.02) return;
          c.globalAlpha = a;
          c.font = `${s.labelWeight} ${s.labelSize}px ${s.labelFont}`;
          c.fillStyle = look.current.pal.text; c.textAlign = 'center';
          c.fillText(data.label.length > 40 ? `${data.label.slice(0, 39)}…` : data.label, data.x, data.y + data.size + s.labelSize + 3);
          c.globalAlpha = 1; c.textAlign = 'left';
        },
        defaultDrawNodeHover: (c, data, s) => {
          c.font = `600 ${s.labelSize + 1}px ${s.labelFont}`;
          c.fillStyle = look.current.pal.hoverText; c.textAlign = 'center';
          c.fillText(data.label ?? '', data.x, data.y + data.size + s.labelSize + 4);
          c.textAlign = 'left';
        },
        nodeReducer: (key, data) => {
          const L = look.current;
          if (L.hidden[data.t]) return { ...data, hidden: true };
          const i = Number(key);
          const grow = scaleOf(i);
          if (grow <= 0.01) return { ...data, hidden: true };
          const size = data.size * L.display.nodeSize * grow;
          const typeColor = model.flags[i] & FLAG.error ? L.pal.error : L.pal.type[ATLAS_TYPES[data.t]];
          const src = i < L.colors.length ? i : inherit.current.get(i);
          const color = L.colorBy === 'type' ? typeColor : src !== undefined ? L.colors[src] : typeColor;
          if (!L.lit) return { ...data, size, color };
          if (!L.lit.has(i)) return { ...data, size, color: L.pal.dim, label: '', zIndex: 0 };
          return { ...data, size, color: i === L.focus ? L.pal.accent : color, zIndex: 1, forceLabel: L.lit.size < 40 };
        },
        edgeReducer: (key, data) => {
          const L = look.current;
          const [s, t] = graph.extremities(key);
          const si = Number(s), ti = Number(t);
          if (L.hidden[model.type[si]] || L.hidden[model.type[ti]]) return { ...data, hidden: true };
          if (scaleOf(si) < 0.5 || scaleOf(ti) < 0.5) return { ...data, hidden: true };
          const size = data.size * L.display.linkWidth, color = L.pal.edge[data.k];
          if (!L.lit) return { ...data, size, color };
          const on = L.focus !== null ? si === L.focus || ti === L.focus : L.lit.has(si) && L.lit.has(ti);
          return on ? { ...data, size: size * 1.5, color: L.pal.accent, zIndex: 1 } : { ...data, size, color: L.pal.dimEdge, zIndex: 0 };
        },
      });
      // A fixed frame, so the camera stays put while the physics moves the nodes. It is centred on (0, 0),
      // where the centre force pulls the graph, so the brain settles in the middle of the canvas.
      let reach = 1;
      graph.forEachNode((_, a) => { reach = Math.max(reach, Math.abs(a.x), Math.abs(a.y)); });
      sigma.setCustomBBox({ x: [-reach, reach], y: [-reach, reach] });

      /** Centre the camera on the nodes as they are now, zoomed to fit them. */
      let userMoved = false;
      const fit = (duration = 600) => {
        // The nodes' extent in graph units, then on screen, gives the zoom; the camera works in "framed" units.
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        // Sizes are in graph units (itemSizesReference: 'positions'), so a node reaches r around its centre.
        const scale = look.current.display.nodeSize;
        graph.forEachNode((k, a) => {
          if (look.current.hidden[a.t] || model.gone.has(Number(k))) return;
          const r = a.size * scale;
          x0 = Math.min(x0, a.x - r); x1 = Math.max(x1, a.x + r); y0 = Math.min(y0, a.y - r); y1 = Math.max(y1, a.y + r);
        });
        if (!Number.isFinite(x0)) return;
        const cam = sigma.getCamera();
        const { width: w, height: h } = sigma.getDimensions();
        // The settings panel covers the right edge: centre in what is left visible.
        const covered = panelOpen.current && w > 700 ? 290 : 0, free = w - covered;
        const p0 = sigma.graphToViewport({ x: x0, y: y0 }), p1 = sigma.graphToViewport({ x: x1, y: y1 });
        const span = Math.max(Math.abs(p1.x - p0.x) / Math.max(1, free - 80), Math.abs(p1.y - p0.y) / Math.max(1, h - 120));
        const cur = cam.getState().ratio, ratio = Math.min(3, Math.max(0.01, cur * span * 1.08));
        const midVp = sigma.graphToViewport({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
        // Put the middle at free/2 rather than w/2: shift the camera right by half the covered width, in framed units at the new zoom.
        const perPx = (sigma.viewportToFramedGraph({ x: 100, y: 0 }).x - sigma.viewportToFramedGraph({ x: 0, y: 0 }).x) / 100 * (ratio / cur);
        const mid = sigma.viewportToFramedGraph(midVp);
        cam.animate({ x: mid.x + (covered / 2) * perPx, y: mid.y, ratio, angle: 0 }, { duration });
      };
      fitRef.current = () => { userMoved = false; fit(400); };
      autoFit.current = () => { if (!userMoved) fit(400); };
      // Once the user pans or zooms, the view is theirs: no more automatic centring.
      const mine = () => { userMoved = true; };
      sigma.getMouseCaptor().on('wheel', mine);
      sigma.getMouseCaptor().on('mousedown', mine);
      sigma.getTouchCaptor().on('touchdown', mine);

      motionRef.current = createMotion({ sigma, graph, introDelay: reduced ? null : i => introDelay(model.type[i], i), introMs: 900, dot: () => look.current.pal.dot });
      motionRef.current.setEnabled(motion);

      const build = performance.now() - t0;
      let frameStart = 0, worst = 0, lastReport = 0, tps = 0, awake = true;
      const report = (force = false) => {
        const now = performance.now();
        if (!force && now - lastReport < 500) return;
        lastReport = now;
        setStats({ build, frame: worst, tps, awake });
        worst = 0;
      };
      sigma.on('beforeRender', () => { frameStart = performance.now(); });
      sigma.on('afterRender', () => { worst = Math.max(worst, performance.now() - frameStart); report(); });

      /* Physics in a worker. */
      const worker = new Worker(new URL('../../lib/atlasForce.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      const xs = new Float32Array(n0), ys = new Float32Array(n0);
      graph.forEachNode((k, a) => { xs[Number(k)] = a.x; ys[Number(k)] = a.y; });
      let latest: Float32Array | null = null;
      /** The worker says "settled" right after its last frame, which is drawn on the next animation frame: centre after that. */
      let fitAfterApply = false;
      const apply = () => {
        raf = 0;
        const pos = latest;
        if (!pos) return;
        latest = null;
        const m = pos.length / 2;
        graph.updateEachNodeAttributes((k, a) => { const i = Number(k); if (i < m) { a.x = pos[2 * i]; a.y = pos[2 * i + 1]; } return a; }, { attributes: ['x', 'y'] });
        worker.postMessage({ type: 'ack' });
        if (fitAfterApply) { fitAfterApply = false; if (!userMoved) fit(); }
      };
      worker.onmessage = (e: MessageEvent<{ type: 'tick'; pos: Float32Array; tps: number } | { type: 'sleep' }>) => {
        if (e.data.type === 'sleep') {
          awake = false; tps = 0; report(true);
          if (latest) fitAfterApply = true; else if (!userMoved) fit();
          return;
        }
        latest = e.data.pos; tps = e.data.tps; awake = true;
        if (!raf) raf = requestAnimationFrame(apply);
      };
      worker.postMessage({ type: 'init', x: xs, y: ys, edges: new Int32Array(pairs), params: saved.forces ?? DEFAULT_FORCES }, [xs.buffer, ys.buffer]);
      worker.postMessage({ type: 'active', active: activeMask() });

      /* Drag a node: it follows the pointer, the simulation warms up and the rest of the graph follows. */
      let dragged: number | null = null, moved = false;
      sigma.on('downNode', ({ node }) => { dragged = Number(node); moved = false; });
      sigma.getMouseCaptor().on('mousemovebody', e => {
        if (dragged === null) return;
        moved = true;
        const p = sigma.viewportToGraph(e);
        graph.mergeNodeAttributes(String(dragged), { x: p.x, y: p.y });
        worker.postMessage({ type: 'drag', i: dragged, x: p.x, y: p.y });
        e.preventSigmaDefault(); e.original.preventDefault(); e.original.stopPropagation();
      });
      const drop = () => { if (dragged !== null) { worker.postMessage({ type: 'release' }); dragged = null; } };
      sigma.getMouseCaptor().on('mouseup', drop);
      sigma.getMouseCaptor().on('mouseleave', drop);

      sigma.on('enterNode', ({ node }) => { setHover(Number(node)); container.style.cursor = 'grab'; });
      sigma.on('leaveNode', () => { setHover(null); container.style.cursor = ''; });
      sigma.on('clickNode', ({ node }) => { if (!moved) setSelected(Number(node)); });
      sigma.on('clickStage', () => setSelected(null));
      sigma.on('doubleClickNode', e => {
        e.preventSigmaDefault();
        const href = model.href[Number(e.node)];
        if (!href) return;
        if (studio) window.location.assign(studio + href); else router.push(href);
      });

      sigmaRef.current = sigma;
      requestAnimationFrame(() => { if (!cancelled && !userMoved) fit(0); });
      graphRef.current = graph;
      setStats({ build, frame: 0, tps: 0, awake: true });
      setReady(true);
    })().catch(err => {
      console.error('Brain atlas failed to start', err);
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      motionRef.current?.kill(); motionRef.current = null; fitRef.current = null; autoFit.current = null;
      workerRef.current?.terminate(); workerRef.current = null;
      sigmaRef.current?.kill(); sigmaRef.current = null;
      graphRef.current = null;
      setReady(false);
    };
  }, [atlas, model, router, activeMask, studio]);

  /* ── Live: Brain activity from the server, as it happens ── */
  useEffect(() => {
    if (!ready) return;
    if (paused) { setLive('paused'); return; }
    let feedId = 0;
    const es = new EventSource(`/api/admin/brain/stream${scopeUser ? `?user=${encodeURIComponent(scopeUser)}` : ''}`);
    setLive('connecting');
    es.addEventListener('ready', () => setLive('live'));
    es.onerror = () => setLive(es.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
    es.addEventListener('brain', ev => {
      const graph = graphRef.current, worker = workerRef.current, fx = motionRef.current;
      const FX = look.current.pal.fx, TYPE = look.current.pal.type;
      if (!graph || !worker) return;
      const events = JSON.parse((ev as MessageEvent<string>).data) as (BrainLiveEvent & { user: { name: string | null; email: string | null } })[];
      const out: Added = { nodes: [], edges: [] };
      const effects: (() => void)[] = [];
      const items: FeedItem[] = [];
      const touched = new Set<number>();
      const note = (text: string, color: string, node: number) => items.push({ id: Date.now() * 1000 + feedId++, at: Date.now(), text, color, node });
      /** Signal from a node up to its project and user, ripple where it happened, halo on the project. */
      const fire = (from: number, project: number, color: string) => {
        const user = model.owner[project];
        effects.push(() => {
          if (!fx) return;
          fx.ripple(from, color); fx.glow(project, color);
          if (from !== project) { fx.signal(from, project, color); fx.signal(project, user, color, 450); } else if (user !== project) fx.signal(project, user, color);
        });
      };
      const hubSignal = (project: number, hubId: string, color: string) => {
        const h = model.find(hubId);
        if (h !== undefined) effects.push(() => fx?.signal(project, h, color, 250));
      };

      for (const e of events) {
        const who = e.user.name || e.user.email || 'Người dùng';
        if (e.type === 'project') {
          const p = model.project(e.userId, who, e.project, out);
          touched.add(p);
          effects.push(() => { fx?.ripple(p, FX.project); fx?.glow(p, FX.project); });
          note(`${who} tạo dự án “${e.project.name}”`, FX.project, p);
        } else if (e.type === 'records' || e.type === 'logs' || e.type === 'files') {
          const p = model.find(e.projectId) ?? model.project(e.userId, who, { id: e.projectId, name: 'Dự án' }, out);
          const s = e.session ? model.session(e.userId, p, e.projectId, e.session, out) : p;
          const where = `${who} · ${model.label[p]}`;
          if (e.type === 'records') {
            fire(s, p, FX.records);
            for (const k of e.kinds) hubSignal(p, `kind:${k}`, TYPE.kind);
            note(`${where}: +${e.count} bản ghi${e.kinds.length ? ` (${e.kinds.slice(0, 3).join(', ')})` : ''}`, FX.records, s);
          } else if (e.type === 'logs') {
            const color = e.errors ? FX.error : e.warns ? FX.warn : FX.logs;
            if (e.errors) { model.flags[p] |= FLAG.error; touched.add(p); }
            fire(s, p, color);
            for (const k of e.sources) hubSignal(p, `source:${k}`, TYPE.source);
            note(`${where}: +${e.count} dòng log${e.errors ? ` · ${e.errors} lỗi` : e.warns ? ` · ${e.warns} cảnh báo` : ''}`, color, s);
          } else {
            fire(s, p, FX.files);
            note(`${where}: +${e.count} file`, FX.files, s);
          }
        } else if (e.type === 'memory') {
          const i = model.memory(e.userId, who, e.memory, out);
          if (i === undefined) continue;
          touched.add(i);
          const parent = e.memory.projectId ? model.find(e.memory.projectId) : model.find(e.userId);
          effects.push(() => {
            fx?.ripple(i, FX.memory); fx?.glow(i, FX.memory);
            if (parent !== undefined) fx?.signal(i, parent, FX.memory);
            for (const j of model.adj[i]) if (model.type[j] === T.tag) fx?.signal(i, j, TYPE.tag, 200);
          });
          note(`${who} ${e.created ? 'ghi' : 'sửa'} memory “${e.memory.title}”`, FX.memory, i);
        } else if (e.type === 'link') {
          const a = model.find(e.from), b = model.find(e.to);
          if (a === undefined || b === undefined) continue;
          model.link(a, b, EDGE.relation, out);
          model.stats.links++;
          effects.push(() => { fx?.signal(a, b, FX.link); fx?.ripple(b, FX.link, 500); });
          note(`${who} nối “${model.label[a]}” → “${model.label[b]}”`, FX.link, a);
        } else if (e.type === 'remove') {
          const id = e.what === 'session' ? `${e.projectId}:${e.id}` : e.id;
          const label = model.find(id) !== undefined ? model.label[model.find(id)!] : e.what;
          const removed = model.remove(id);
          for (const j of removed) effects.push(() => {
            fx?.ripple(j, FX.remove);
            const drop = () => { if (graph.hasNode(String(j))) graph.dropNode(String(j)); };
            if (fx) fx.die(j, drop); else drop();
          });
          if (removed.length) note(`${who} xoá ${e.what === 'project' ? 'dự án' : e.what === 'session' ? 'phiên' : 'memory'} “${label}”`, FX.remove, removed[0]);
        }
      }

      // New nodes join next to their parent, new links join the graph and the physics.
      if (out.nodes.length || out.edges.length) {
        const xs: number[] = [], ys: number[] = [];
        for (const { i, parent } of out.nodes) {
          let x: number, y: number;
          if (parent >= 0 && graph.hasNode(String(parent))) {
            const p = graph.getNodeAttributes(String(parent)), a = Math.random() * Math.PI * 2;
            x = p.x + Math.cos(a) * 18; y = p.y + Math.sin(a) * 18;
          } else {
            const a = Math.random() * Math.PI * 2, r = 400 + Math.random() * 200;
            x = Math.cos(a) * r; y = Math.sin(a) * r;
          }
          const root = parent < 0 ? undefined : parent < atlas.id.length ? parent : inherit.current.get(parent);
          if (root !== undefined) inherit.current.set(i, root);
          graph.addNode(String(i), { x, y, t: model.type[i], label: model.label[i], size: baseSize(model.type[i], model.adj[i].length), color: '' });
          xs.push(x); ys.push(y);
          motionRef.current?.born(i);
        }
        const pairs: number[] = [];
        for (const [a, b, k] of out.edges) {
          const sa = String(a), sb = String(b);
          if (!graph.hasNode(sa) || !graph.hasNode(sb) || graph.hasEdge(sa, sb)) continue;
          graph.addEdge(sa, sb, { k, size: k === EDGE.relation ? 1.4 : 0.8, color: '' });
          pairs.push(a, b);
          for (const j of [a, b]) if (graph.hasNode(String(j))) graph.setNodeAttribute(String(j), 'size', baseSize(model.type[j], model.adj[j].length));
        }
        worker.postMessage({ type: 'add', x: Float32Array.from(xs), y: Float32Array.from(ys), edges: Int32Array.from(pairs) });
      }
      for (const i of touched) if (graph.hasNode(String(i))) graph.setNodeAttribute(String(i), 'label', model.label[i]);
      worker.postMessage({ type: 'active', active: activeMask(), heat: 0.12 });
      for (const run of effects) run();
      if (items.length) setFeed(f => [...items.reverse(), ...f].slice(0, 60));
      setVersion(v => v + 1);
    });
    return () => es.close();
  }, [ready, paused, scopeUser, model, activeMask, atlas]);

  // "2 giây trước" stays right.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);

  /* ── Highlight, filters and display → reducers ── */
  useEffect(() => {
    const focus = hover ?? selected;
    look.current.hidden = hidden;
    look.current.display = display;
    look.current.colors = colors[colorBy];
    look.current.colorBy = colorBy;
    look.current.pal = pal;
    sigmaRef.current?.setSetting('labelColor', { color: pal.text });
    look.current.focus = q ? null : focus;
    look.current.lit = q.length >= 2 ? new Set(matches) : focus !== null ? new Set([focus, ...adj[focus]]) : null;
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [hidden, display, colors, colorBy, pal, hover, selected, q, matches, adj, ready, version]);

  // Hidden groups leave the simulation too, so the rest re-forms without them (as Obsidian's filters do).
  useEffect(() => {
    look.current.hidden = hidden;
    if (ready) workerRef.current?.postMessage({ type: 'active', active: activeMask() });
  }, [hidden, ready, activeMask]);
  useEffect(() => { if (ready) workerRef.current?.postMessage({ type: 'params', params: forces }); }, [forces, ready]);
  useEffect(() => { motionRef.current?.setEnabled(motionOn); }, [motionOn, ready]);
  useEffect(() => {
    if (restored) saveSettings({ hidden, colorBy, forces, display, panel, motion: motionOn, sections });
  }, [restored, hidden, colorBy, forces, display, panel, motionOn, sections]);
  // Opening or closing the settings changes what is visible: re-centre, unless the user has moved the view.
  useEffect(() => { panelOpen.current = panel; autoFit.current?.(); }, [panel]);

  const focusNode = useCallback((i: number) => {
    setSelected(i); setQuery('');
    setHidden(h => (h[model.type[i]] ? h.map((v, t) => (t === model.type[i] ? false : v)) : h));
    const sigma = sigmaRef.current, d = sigma?.getNodeDisplayData(String(i));
    if (!sigma || !d) return;
    const cam = sigma.getCamera();
    cam.animate({ x: d.x, y: d.y, ratio: Math.min(cam.getState().ratio, model.type[i] === T.user ? 0.3 : 0.1) }, { duration: 500 });
  }, [model]);

  const zoom = (dir: 'in' | 'out' | 'fit') => {
    const cam = sigmaRef.current?.getCamera();
    if (!cam) return;
    if (dir === 'in') cam.animatedZoom({ duration: 200 });
    else if (dir === 'out') cam.animatedUnzoom({ duration: 200 });
    else fitRef.current?.();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSelected(null); setQuery(''); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` stands for the model's contents
  const counts = useMemo(() => ATLAS_TYPES.map((_, t) => model.type.reduce((s, x, i) => s + (x === t && !model.gone.has(i) ? 1 : 0), 0)), [model, version]);
  const shown = counts.reduce((s, c, t) => s + (hidden[t] ? 0 : c), 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` stands for the model's contents
  const topUsers = useMemo(() => model.type.flatMap((t, i) => (t === T.user && !model.gone.has(i) ? [i] : [])).slice(0, 12), [model, version]);
  const edgeCount = useMemo(() => adj.reduce((s, a) => s + a.length, 0) / 2, [adj, version]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Floating controls on the canvas, light or dark with the page. */
  const chrome = 'border border-black/10 bg-white/90 text-zinc-700 shadow-lg backdrop-blur dark:border-white/10 dark:bg-[#262626]/95 dark:text-zinc-200';
  const hoverBg = 'hover:bg-black/5 dark:hover:bg-white/5';
  const hoverText = 'hover:text-zinc-900 dark:hover:text-zinc-200';
  const LIVE_TEXT: Record<LiveState, string> = { connecting: 'Đang kết nối…', live: 'Trực tiếp', offline: 'Mất kết nối', paused: 'Đã tạm dừng' };

  return (
    <div className={`grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] ${height.root ?? ''}`}>
      <div className={SURFACE[surface].frame}>
        {/* Search, top left */}
        <div className="absolute left-3 top-3 z-20 w-[min(320px,calc(100%-24px))]">
          <label className={`flex h-9 items-center gap-2 rounded-lg px-3 ${chrome}`}>
            <Search className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm người dùng, dự án, memory…" aria-label="Tìm trên bản đồ"
              onKeyDown={e => { if (e.key === 'Enter' && matches[0] !== undefined) focusNode(matches[0]); }}
              className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-500 dark:text-zinc-100" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Xoá tìm kiếm" className={`text-zinc-500 ${hoverText}`}><X className="h-4 w-4" /></button>}
          </label>
          {q.length >= 2 && (
            <ul className={`mt-1.5 overflow-hidden rounded-lg py-1 text-sm ${chrome}`}>
              {matches.length === 0 && <li className="px-3 py-2 text-zinc-500">Không tìm thấy</li>}
              {matches.slice(0, 8).map(i => (
                <li key={i}>
                  <button type="button" onClick={() => focusNode(i)} className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left ${hoverBg}`}>
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: pal.type[ATLAS_TYPES[model.type[i]]] }} />
                    <span className="min-w-0 flex-1 truncate">{model.label[i]}</span>
                    <span className="shrink-0 text-xs text-zinc-500">{model.owner[i] >= 0 && model.owner[i] !== i ? model.label[model.owner[i]] : LABEL[ATLAS_TYPES[model.type[i]]]}</span>
                  </button>
                </li>
              ))}
              {matches.length > 8 && <li className="px-3 py-1 text-xs text-zinc-500">và {matches.length - 8} nút khác đang sáng trên bản đồ</li>}
            </ul>
          )}
        </div>

        {/* Settings, top right: like Obsidian's graph settings */}
        <div className="absolute right-3 top-3 z-20 w-[260px] max-w-[calc(100%-24px)]">
          {!panel ? (
            <button type="button" onClick={() => setPanel(true)} aria-label="Mở cài đặt bản đồ" className={`ml-auto grid h-9 w-9 place-items-center rounded-lg ${chrome}`}>
              <Settings2 className="h-4 w-4" />
            </button>
          ) : (
            <div className={`max-h-[calc(100dvh-330px)] overflow-y-auto rounded-xl text-[13px] ${chrome}`}>
              <div className="flex items-center justify-between px-3 pb-1 pt-2.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Cài đặt</span>
                <span className="flex gap-1">
                  <button type="button" title="Đặt lại" aria-label="Đặt lại cài đặt" onClick={() => { setForces(DEFAULT_FORCES); setDisplay(DEFAULT_DISPLAY); setHidden(ATLAS_TYPES.map(() => false)); setColorBy('group'); }}
                    className={`rounded p-1 text-zinc-500 ${hoverBg} ${hoverText}`}><RotateCcw className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label="Đóng cài đặt" onClick={() => setPanel(false)} className={`rounded p-1 text-zinc-500 ${hoverBg} ${hoverText}`}><X className="h-3.5 w-3.5" /></button>
                </span>
              </div>
              <Section title="Bộ lọc & nhóm" open={sections.filters} onToggle={o => setSections(x => ({ ...x, filters: o }))}>
                <div role="radiogroup" aria-label="Tô màu" className="mb-2 flex rounded-md bg-black/[0.06] p-0.5 dark:bg-black/30">
                  {([['group', 'Theo cụm'], ['type', 'Theo loại']] as const).map(([v, l]) => (
                    <button key={v} type="button" role="radio" aria-checked={colorBy === v} onClick={() => setColorBy(v)}
                      className={`flex-1 rounded py-1 text-xs font-medium ${colorBy === v ? 'bg-violet-500/90 text-white' : `text-zinc-500 dark:text-zinc-400 ${hoverText}`}`}>{l}</button>
                  ))}
                </div>
                {ATLAS_TYPES.map((type, t) => (
                  <label key={type} className="flex cursor-pointer items-center gap-2 py-1">
                    <input type="checkbox" checked={!hidden[t]} onChange={() => setHidden(h => h.map((v, k) => (k === t ? !v : v)))} className="accent-violet-500" />
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorBy === 'type' ? pal.type[type] : 'transparent', boxShadow: `inset 0 0 0 1.5px ${pal.type[type]}` }} />
                    <span className="flex-1">{LABEL[type]}</span>
                    <span className="text-xs tabular-nums text-zinc-500">{counts[t].toLocaleString('vi-VN')}</span>
                  </label>
                ))}
                {colorBy === 'type' ? (
                  <p className="flex items-center gap-2 py-1 text-zinc-500 dark:text-zinc-400"><span className="h-2.5 w-2.5 rounded-full" style={{ background: pal.error }} />Dự án có lỗi 24 giờ</p>
                ) : (
                  <div className="mt-1 border-t border-black/5 pt-1.5 dark:border-white/5">
                    <p className="pb-1 text-xs text-zinc-500">{groups.count.toLocaleString('vi-VN')} cụm tìm từ liên kết · lớn nhất:</p>
                    {topGroups.map(t => (
                      <button key={t.g} type="button" onClick={() => focusNode(t.node)} className={`flex w-full items-center gap-2 rounded py-0.5 text-left ${hoverBg}`}>
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: groupColor(pal, t.g, t.size) }} />
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        <span className="text-xs tabular-nums text-zinc-500">{t.size.toLocaleString('vi-VN')}</span>
                      </button>
                    ))}
                  </div>
                )}
              </Section>
              <Section title="Hiển thị" open={sections.display} onToggle={o => setSections(x => ({ ...x, display: o }))}>
                <Slider label="Ngưỡng hiện chữ" min={0} max={20} step={0.5} value={display.fade} onChange={v => setDisplay(d => ({ ...d, fade: v }))} />
                <Slider label="Cỡ nút" min={0.3} max={3} step={0.1} value={display.nodeSize} onChange={v => setDisplay(d => ({ ...d, nodeSize: v }))} />
                <Slider label="Độ dày đường" min={0.2} max={4} step={0.1} value={display.linkWidth} onChange={v => setDisplay(d => ({ ...d, linkWidth: v }))} />
                <label className="flex cursor-pointer items-center gap-2 py-1.5">
                  <input type="checkbox" checked={motionOn} onChange={e => setMotionOn(e.target.checked)} className="accent-violet-500" />
                  <span className="flex-1">Hiệu ứng (sóng, tín hiệu, quầng sáng)</span>
                </label>
                <div className="mt-1 flex gap-1.5">
                  <button type="button" onClick={() => workerRef.current?.postMessage({ type: 'reheat' })}
                    className="flex-1 rounded-md bg-violet-500/90 py-1.5 font-medium text-white hover:bg-violet-500">Rung lại</button>
                  <button type="button" onClick={() => motionRef.current?.replayIntro()}
                    className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-black/10 py-1.5 font-medium dark:border-white/10 ${hoverBg}`}><Sparkles className="h-3.5 w-3.5" />Phát lại</button>
                </div>
              </Section>
              <Section title="Lực" open={sections.forces} onToggle={o => setSections(x => ({ ...x, forces: o }))}>
                <Slider label="Lực hút tâm" min={0} max={0.2} step={0.005} value={forces.center} onChange={v => setForces(f => ({ ...f, center: v }))} />
                <Slider label="Lực đẩy" min={0} max={300} step={5} value={forces.repel} onChange={v => setForces(f => ({ ...f, repel: v }))} />
                <Slider label="Lực liên kết" min={0} max={2} step={0.05} value={forces.link} onChange={v => setForces(f => ({ ...f, link: v }))} />
                <Slider label="Độ dài liên kết" min={5} max={200} step={5} value={forces.distance} onChange={v => setForces(f => ({ ...f, distance: v }))} />
              </Section>
            </div>
          )}
        </div>

        {/* Live, bottom centre */}
        <div className={`absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full py-1 pl-3 pr-1 text-xs ${chrome}`} role="status" aria-live="polite">
          <span className="relative flex h-2 w-2">
            {live === 'live' && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${live === 'live' ? 'bg-emerald-500' : live === 'connecting' ? 'bg-amber-400' : live === 'offline' ? 'bg-red-500' : 'bg-zinc-400'}`} />
          </span>
          <span className="font-medium">{LIVE_TEXT[live]}</span>
          <button type="button" onClick={() => setPaused(p => !p)} title={paused ? 'Tiếp tục nhận hoạt động' : 'Tạm dừng nhận hoạt động'} aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
            className={`grid h-6 w-6 place-items-center rounded-full text-zinc-500 ${hoverBg} ${hoverText}`}>
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Status, bottom left */}
        <div className="absolute bottom-3 left-3 z-10 hidden flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-white/70 px-3 py-1.5 text-[11px] tabular-nums text-zinc-500 backdrop-blur xl:flex dark:bg-black/30 dark:text-zinc-400">
          <span>{shown.toLocaleString('vi-VN')} nút · {edgeCount.toLocaleString('vi-VN')} cạnh</span>
          <span className="inline-flex items-center gap-1" title="Dựng đồ thị · thời gian vẽ khung chậm nhất (WebGL) · bước mô phỏng mỗi giây (web worker)">
            <Gauge className="h-3 w-3" aria-hidden="true" /> dựng {Math.round(stats.build)} ms · khung {stats.frame.toFixed(1)} ms · {stats.awake ? `mô phỏng ${stats.tps} bước/s` : 'đã ổn định'}
          </span>
        </div>

        <div className="absolute bottom-3 right-3 z-10 flex overflow-hidden rounded-lg bg-white/70 backdrop-blur dark:bg-black/30">
          {([['in', 'Phóng to', Plus], ['out', 'Thu nhỏ', Minus], ['fit', 'Vừa khung', Maximize]] as const).map(([d, label, Icon]) => (
            <button key={d} type="button" onClick={() => zoom(d)} title={label} aria-label={label} className="grid h-8 w-8 place-items-center text-zinc-500 hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100">
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>

        {failed && <p className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-sm text-zinc-500">Trình duyệt này không vẽ được bản đồ (cần WebGL và Web Worker).</p>}
        {n === 0 && <p className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-sm text-zinc-500">Chưa có dữ liệu Brain nào để vẽ.</p>}

        <div ref={containerRef} role="img" aria-label="Bản đồ Brain: người dùng, dự án, phiên chat và memory" className={`${height.map} w-full ${SURFACE[surface].canvas}`} />
      </div>

      <aside className={`${SURFACE[surface].side} flex flex-col gap-4 p-4 text-sm lg:overflow-y-auto ${height.side}`}>
        {selected !== null && !model.gone.has(selected) ? (
          <NodePanel m={model} pal={pal} studio={studio} scopeBase={scopeBase} i={selected} adj={adj[selected]} onFocus={focusNode} onClose={() => setSelected(null)} scoped={!!scopeUser} />
        ) : (
          <>
            {aside}
            <LiveFeed feed={feed} now={now} live={live} onFocus={i => { if (!model.gone.has(i)) focusNode(i); }} />
            <Overview m={model} pal={pal} compact={!!aside} scoped={!!scopeUser} topUsers={topUsers} adj={adj} onFocus={focusNode} />
          </>
        )}
      </aside>
    </div>
  );
}

function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: (open: boolean) => void; children: React.ReactNode }) {
  return (
    <details open={open} onToggle={e => { if (e.currentTarget.open !== open) onToggle(e.currentTarget.open); }} className="group border-t border-black/5 px-3 py-2 dark:border-white/5">
      <summary className="flex cursor-pointer list-none items-center gap-1 py-0.5 font-medium text-zinc-700 dark:text-zinc-300">
        <ChevronRight className="h-3.5 w-3.5 text-zinc-500 transition group-open:rotate-90" aria-hidden="true" />{title}
      </summary>
      <div className="pt-1.5">{children}</div>
    </details>
  );
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="block py-1">
      <span className="flex justify-between text-zinc-500 dark:text-zinc-400"><span>{label}</span><span className="tabular-nums text-zinc-500">{value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="mt-1 w-full accent-violet-500" />
    </label>
  );
}

function LiveFeed({ feed, now, live, onFocus }: { feed: FeedItem[]; now: number; live: LiveState; onFocus: (i: number) => void }) {
  return (
    <div>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted"><Radio className="h-3.5 w-3.5" aria-hidden="true" />Hoạt động trực tiếp</p>
      {feed.length === 0 ? (
        <p className="rounded-xl bg-ink/[0.04] px-3 py-2 text-xs text-muted">
          {live === 'paused' ? 'Đang tạm dừng.' : 'Chưa có gì mới. Khi người dùng ghi bản ghi, log, file hay memory, bản đồ sẽ sáng lên ở đúng chỗ đó.'}
        </p>
      ) : (
        <ul className="max-h-56 overflow-y-auto">
          {feed.map(f => (
            <li key={f.id} className="animate-[atlas-in_.35s_ease-out] motion-reduce:animate-none">
              <button type="button" onClick={() => onFocus(f.node)} className="flex w-full items-start gap-2 rounded-lg px-2 py-1 text-left hover:bg-ink/[0.05]">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: f.color }} />
                <span className="min-w-0 flex-1 text-xs text-ink">{f.text}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-muted">{fmtAgo(new Date(f.at), now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <style>{'@keyframes atlas-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}'}</style>
    </div>
  );
}

function Overview({ m, pal, compact, scoped, topUsers, adj, onFocus }: { m: AtlasModel; pal: Palette; compact: boolean; scoped: boolean; topUsers: number[]; adj: number[][]; onFocus: (i: number) => void }) {
  return (
    <>
      <div>
        {!compact && <p className="text-xs font-medium text-muted">{scoped ? 'Bản đồ của một người dùng' : 'Toàn hệ thống'}</p>}
        {!compact && <dl className="mt-2 grid grid-cols-2 gap-2">
          {([['Người dùng', m.stats.users], ['Dự án', m.stats.projects], ['Phiên chat', m.stats.sessions], ['Memory', m.stats.memories], ['Liên kết memory', m.stats.links], ['Thẻ · loại · nguồn', m.stats.hubs.tag + m.stats.hubs.kind + m.stats.hubs.source]] as const).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-ink/[0.04] px-3 py-2">
              <dt className="text-[11px] text-muted">{k}</dt>
              <dd className="text-base font-semibold tabular-nums text-ink">{v.toLocaleString('vi-VN')}</dd>
            </div>
          ))}
        </dl>}
        {(m.stats.dropped.sessions > 0 || m.stats.dropped.memories > 0) && (
          <p className="mt-2 text-xs text-muted">
            Để bản đồ nhẹ, đã bỏ bớt {m.stats.dropped.sessions.toLocaleString('vi-VN')} phiên cũ và {m.stats.dropped.memories.toLocaleString('vi-VN')} memory.
            {!scoped && ' Mở bản đồ của từng người để xem nhiều hơn.'}
          </p>
        )}
      </div>
      {!compact && topUsers.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted">Người dùng nhiều dữ liệu nhất</p>
          <ul>
            {topUsers.map(i => (
              <li key={i}>
                <button type="button" onClick={() => onFocus(i)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-ink/[0.05]">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: pal.type.user }} />
                  <span className="min-w-0 flex-1 truncate text-ink">{m.label[i]}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">{adj[i].length} nhánh</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs leading-relaxed text-muted">
        Rê chuột để làm sáng các nút nối với nhau. Kéo một nút để cả mạng chuyển động theo. Bấm để xem chi tiết, bấm đúp để mở trang trong Studio. Phóng to để tên hiện dần.
      </p>
    </>
  );
}

function NodePanel({ m, pal, studio, scopeBase, i, adj, onFocus, onClose, scoped }: { m: AtlasModel; pal: Palette; studio: string; scopeBase: string; i: number; adj: number[]; onFocus: (i: number) => void; onClose: () => void; scoped: boolean }) {
  const type = ATLAS_TYPES[m.type[i]];
  const owner = m.owner[i];
  const live = adj.filter(j => !m.gone.has(j));
  const byType = ATLAS_TYPES.map((_, t) => live.filter(j => m.type[j] === t));
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: m.flags[i] & FLAG.error ? pal.error : pal.type[type] }} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">{LABEL[type]}{m.flags[i] & FLAG.pinned ? ' · đã ghim' : ''}</p>
          <h2 className="break-words text-base font-semibold text-ink">{m.label[i]}</h2>
          {m.info[i] && <p className="mt-0.5 text-xs text-muted">{m.info[i]}</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-full p-1 text-muted hover:bg-ink/[0.06] hover:text-ink"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex flex-wrap gap-2">
        {m.href[i] && (
          <Link href={studio + m.href[i]} className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-white">
            Mở trong Studio <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        )}
        {type === 'user' && !scoped && (
          <Link href={scopeBase + m.id[i]} className="rounded-full border border-card-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-ink/[0.05]">Chỉ bản đồ người này</Link>
        )}
      </div>
      {owner >= 0 && owner !== i && (
        <p className="text-xs text-muted">Của <button type="button" className="font-medium text-primary hover:underline" onClick={() => onFocus(owner)}>{m.label[owner]}</button></p>
      )}
      {ATLAS_TYPES.map((t, k) => byType[k].length > 0 && (
        <div key={t}>
          <p className="mb-1 text-xs font-medium text-muted">{LABEL[t]} · {byType[k].length.toLocaleString('vi-VN')}</p>
          <ul>
            {byType[k].slice(0, 30).map(j => (
              <li key={j}>
                <button type="button" onClick={() => onFocus(j)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-ink/[0.05]">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: m.flags[j] & FLAG.error ? pal.error : pal.type[t] }} />
                  <span className="min-w-0 flex-1 truncate text-ink">{m.label[j]}</span>
                </button>
              </li>
            ))}
            {byType[k].length > 30 && <li className="px-2 text-xs text-muted">và {byType[k].length - 30} nút khác</li>}
          </ul>
        </div>
      ))}
    </div>
  );
}
