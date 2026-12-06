'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Maximize, Minus, Plus, Route, Search, X } from 'lucide-react';
import type Graph from 'graphology';
import type Sigma from 'sigma';
import type FA2Layout from 'graphology-layout-forceatlas2/worker';
import { routeBetween, type GraphLink, type GraphNode, type GraphNodeType } from '../lib/graph';
import { ALERT_COLORS, Details, NODE_TYPES, Overview, RouteView, summary, type Edge } from './BrainMapPanel';
import { INTRO_MS, introScale, startMotion } from './brainMotion';

/*
 * The brain map.
 *  - graphology holds the graph in the browser.
 *  - ForceAtlas2 places it in a web worker: linked nodes attract, every node repels, so clusters form
 *    around the record kinds and log sources that projects share. A short synchronous pass first, so the
 *    first frame already looks settled; the worker then refines it for a moment and stops.
 *  - sigma (v3) draws it with WebGL, so tens of thousands of nodes stay smooth, and handles zoom, hover, click.
 *  - React draws the toolbar (level, types, search) and the detail panel.
 * Highlighting and filters go through sigma's node/edge reducers, which read the `look` ref.
 * Motion (nodes growing in, signals along edges, halos) lives in brainMotion.ts.
 * Path mode: "Tìm đường tới…" on the selected node, then a click on another one, lights the fewest-hops route.
 */

type Level = 1 | 2 | 3;
const LEVELS: { value: Level; label: string; hint: string }[] = [
  { value: 1, label: 'Dự án', hint: 'Chỉ dự án' },
  { value: 2, label: 'Liên kết', hint: 'Dự án, loại bản ghi, nguồn log, memory' },
  { value: 3, label: 'Chi tiết', hint: 'Thêm phiên chat và file' },
];
const LEVEL_OF: Record<GraphNodeType, Level> = { project: 1, kind: 2, source: 2, memory: 2, session: 3, file: 3 };

type NodeAttrs = { x: number; y: number; size: number; color: string; label: string; kind: GraphNodeType; borderColor: string; borderSize: number };
type EdgeAttrs = { size: number; color: string; strong: string; weight: number };
/** What the component uses of the sigma instance; the full type carries the program's generics. */
type MapSigma = Pick<Sigma, 'getNodeDisplayData' | 'getCamera' | 'refresh' | 'kill'>;

function nodeSize(n: GraphNode) {
  if (n.type === 'project') return Math.min(26, 13 + Math.sqrt(n.weight) * 1.6);
  if (n.type === 'session') return Math.min(9, 6 + Math.sqrt(n.weight) * 0.6);
  if (n.type === 'memory') return n.pinned ? 8 : 6.5;
  if (n.type === 'file') return Math.min(7, 4.5 + Math.log10(1 + (n.size ?? 0) / 1024) * 0.6);
  return Math.min(12, 8 + Math.sqrt(n.weight) * 0.5);
}

/** A stable pseudo-random number in [-0.5, 0.5) from a string: the same data starts from the same layout. */
function jitter(s: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
}

function rgba(hex: string, a: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const isDark = () => document.documentElement.classList.contains('dark');

export default function BrainMap({ nodes, links }: { nodes: GraphNode[]; links: GraphLink[] }) {
  const router = useRouter();
  const [level, setLevel] = useState<Level>(3);
  const [hiddenTypes, setHiddenTypes] = useState<Set<GraphNodeType>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null);
  const [layoutRunning, setLayoutRunning] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  /** Path mode: picking the target, then the target chosen (the route runs from `selected`). */
  const [picking, setPicking] = useState(false);
  const [routeTo, setRouteTo] = useState<string | null>(null);
  const pickingRef = useRef(false);
  useEffect(() => { pickingRef.current = picking; }, [picking]);

  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<MapSigma | null>(null);
  const graphRef = useRef<Graph<NodeAttrs, EdgeAttrs> | null>(null);
  const layoutRef = useRef<FA2Layout | null>(null);
  const routerRef = useRef(router);
  useEffect(() => { routerRef.current = router; }, [router]);

  const byId = useMemo(() => new Map(nodes.map(n => [n.id, n])), [nodes]);
  const edges = useMemo(() => {
    const m = new Map<string, Edge[]>();
    for (const l of links) {
      const a = byId.get(l.source), b = byId.get(l.target);
      if (!a || !b) continue;
      if (!m.has(a.id)) m.set(a.id, []);
      if (!m.has(b.id)) m.set(b.id, []);
      m.get(a.id)!.push({ node: b, weight: l.weight, relation: l.relation, condition: l.condition, out: true });
      m.get(b.id)!.push({ node: a, weight: l.weight, relation: l.relation, condition: l.condition, out: false });
    }
    return m;
  }, [links, byId]);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => (q ? nodes.filter(n => n.label.toLowerCase().includes(q)) : []), [q, nodes]);
  const visible = useCallback((n: GraphNode) => LEVEL_OF[n.type] <= level && !hiddenTypes.has(n.type), [level, hiddenTypes]);
  const route = useMemo(() => (selected && routeTo ? routeBetween(links, selected, routeTo) : null), [links, selected, routeTo]);

  /* ── Build graph + sigma once ── */

  // What the reducers read on every frame; updated by the effect below, then sigma.refresh().
  const look = useRef<{ shown: Set<string>; lit: Set<string> | null; focus: string | null; route: Set<string> | null; dark: boolean; introStart: number }>({ shown: new Set(), lit: null, focus: null, route: null, dark: false, introStart: -Infinity });
  const stopMotion = useRef<(() => void) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;
    look.current.dark = isDark();

    (async () => {
      const [{ default: GraphCtor }, { default: SigmaCtor }, { createNodeBorderProgram }, { default: EdgeCurveProgram }, fa2, { default: FA2Worker }] = await Promise.all([
        import('graphology'), import('sigma'), import('@sigma/node-border'), import('@sigma/edge-curve'),
        import('graphology-layout-forceatlas2'), import('graphology-layout-forceatlas2/worker'),
      ]);
      if (cancelled) return;

      const primary = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || NODE_TYPES.project.color;
      const color = (t: GraphNodeType) => (t === 'project' ? primary : NODE_TYPES[t].color);
      const surface = () => (look.current.dark ? '#18181b' : '#ffffff');

      const graph = new GraphCtor<NodeAttrs, EdgeAttrs>({ type: 'undirected', multi: false });
      const projects = nodes.filter(n => n.type === 'project');
      const ring = 10 + projects.length;
      nodes.forEach(n => {
        let x: number, y: number;
        if (n.type === 'project') {
          const t = (projects.indexOf(n) / Math.max(1, projects.length)) * Math.PI * 2;
          x = Math.cos(t) * ring; y = Math.sin(t) * ring;
        } else {
          x = jitter(n.id, 1) * ring * 2; y = jitter(n.id, 2) * ring * 2;
        }
        const alert = n.alerts?.error ? ALERT_COLORS.error : n.alerts?.warn ? ALERT_COLORS.warn : null;
        const hub = n.type === 'kind' || n.type === 'source';
        graph.addNode(n.id, {
          x, y, size: nodeSize(n), label: n.label, kind: n.type,
          // Hubs are rings (surface fill, coloured border); projects carry a red/amber ring when their logs have problems.
          color: hub ? surface() : color(n.type),
          borderColor: hub ? color(n.type) : alert ?? surface(),
          borderSize: hub ? 0.32 : alert ? 0.24 : 0.14,
        });
      });
      for (const l of links) {
        if (!graph.hasNode(l.source) || !graph.hasNode(l.target) || graph.hasEdge(l.source, l.target)) continue;
        const target = byId.get(l.target)!;
        // Sessions and files start next to their parent, so the layout does not have to pull them across the map.
        const between = !!l.relation; // memory → memory: a reason, a consequence, a replacement, a branch
        const leaf = !between && (target.type === 'session' || target.type === 'file' || target.type === 'memory');
        if (leaf) {
          const p = graph.getNodeAttributes(l.source);
          graph.mergeNodeAttributes(l.target, { x: p.x + jitter(l.target, 3) * 3, y: p.y + jitter(l.target, 4) * 3 });
        }
        const c = target.type === 'project' ? NODE_TYPES.project.color : NODE_TYPES[target.type].color;
        graph.addEdge(l.source, l.target, {
          weight: between ? 2 : leaf ? 1 : 1 + Math.log2(1 + l.weight),
          size: between ? 1.6 : leaf ? 0.8 : Math.min(3, 0.8 + Math.log2(1 + l.weight) * 0.4),
          color: rgba(c, between ? 0.55 : 0.3), strong: rgba(c, 0.85),
        });
      }

      const settings = {
        ...fa2.inferSettings(graph), gravity: 1, scalingRatio: 6, slowDown: 4,
        edgeWeightInfluence: 0.7, barnesHutOptimize: graph.order > 400, adjustSizes: false,
      };
      fa2.default.assign(graph, { iterations: 150, settings, getEdgeWeight: 'weight' });

      const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Intro: projects grow in one after another, then hubs, then sessions.
      const projectOrder = new Map(projects.map((p, i) => [p.id, i]));
      const scale = (id: string) => {
        const start = look.current.introStart, now = performance.now();
        if (now - start >= INTRO_MS) return 1;
        return introScale(start, now, byId.get(id)!.type, projectOrder.get(id) ?? 0, jitter(id, 5) + 0.5);
      };
      if (!reduced) look.current.introStart = performance.now();
      const faint = () => (look.current.dark ? 'rgba(63,63,70,0.55)' : 'rgba(212,212,216,0.6)');

      const sigma = new SigmaCtor<NodeAttrs, EdgeAttrs>(graph, container, {
        nodeProgramClasses: {
          border: createNodeBorderProgram({
            borders: [
              { size: { attribute: 'borderSize', defaultValue: 0.12 }, color: { attribute: 'borderColor' } },
              { size: { fill: true }, color: { attribute: 'color' } },
            ],
            drawLabel: undefined, drawHover: undefined,
          }),
        },
        edgeProgramClasses: { curve: EdgeCurveProgram },
        defaultNodeType: 'border', defaultEdgeType: 'curve',
        labelFont: font, labelSize: 12, labelWeight: '500',
        labelColor: { attribute: 'labelColor', color: '#27272a' },
        labelRenderedSizeThreshold: 6, labelDensity: 0.9, labelGridCellSize: 90,
        stagePadding: 84, zIndex: true, minCameraRatio: 0.08, maxCameraRatio: 4,
        itemSizesReference: 'screen', zoomToSizeRatioFunction: (r: number) => Math.sqrt(r),
        defaultDrawNodeHover: (ctx, data, s) => {
          // A rounded card behind the hovered node's label, in the page's surface colour.
          const size = s.labelSize, label = data.label ?? '';
          ctx.font = `600 ${size}px ${font}`;
          const w = ctx.measureText(label).width, h = size + 12, x = data.x - data.size - 6, y = data.y - h / 2;
          ctx.fillStyle = surface();
          ctx.shadowColor = 'rgba(15,23,42,0.18)'; ctx.shadowBlur = 14;
          ctx.beginPath(); ctx.roundRect(x, y, data.size * 2 + 18 + w, h, h / 2); ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = look.current.dark ? '#fafafa' : '#18181b';
          ctx.fillText(label, data.x + data.size + 5, data.y + size / 3);
        },
        nodeReducer: (node, data) => {
          const { shown, lit, dark } = look.current;
          if (!shown.has(node)) return { ...data, hidden: true };
          const grow = scale(node);
          if (grow <= 0) return { ...data, hidden: true };
          const on = !lit || lit.has(node);
          return {
            ...data,
            color: on ? data.color : faint(),
            borderColor: on ? data.borderColor : faint(),
            labelColor: on ? (dark ? '#e4e4e7' : '#27272a') : (dark ? '#52525b' : '#d4d4d8'),
            size: data.size * grow,
            forceLabel: on && grow >= 1 && (!!lit || data.kind === 'project'),
            zIndex: lit && on ? 2 : data.kind === 'project' ? 1 : 0,
          } as typeof data;
        },
        edgeReducer: (edge, data) => {
          const { shown, lit, focus, route } = look.current;
          const [s, t] = graph.extremities(edge);
          if (!shown.has(s) || !shown.has(t) || scale(s) < 0.6 || scale(t) < 0.6) return { ...data, hidden: true };
          if (route) {
            const on = route.has(`${s}|${t}`) || route.has(`${t}|${s}`);
            return { ...data, color: on ? '#7c3aed' : 'rgba(150,150,160,0.05)', size: on ? Math.max(2.5, data.size * 1.6) : data.size, zIndex: on ? 2 : 0 };
          }
          if (!lit) return data;
          const on = focus ? s === focus || t === focus : lit.has(s) && lit.has(t);
          return { ...data, color: on ? data.strong : 'rgba(150,150,160,0.06)', zIndex: on ? 1 : 0 };
        },
      });
      sigmaRef.current = sigma as unknown as MapSigma;
      if (!reduced) {
        const alerts = new Map(projects.flatMap(p => (p.alerts?.error ? [[p.id, ALERT_COLORS.error]] : p.alerts?.warn ? [[p.id, ALERT_COLORS.warn]] : []) as [string, string][]));
        stopMotion.current = startMotion({
          sigma, graph, alerts, introStart: look.current.introStart,
          state: () => look.current,
          onIntroFrame: () => sigma.refresh(),
        });
      }
      graphRef.current = graph;
      setReady(true);

      // Drag a node (and stop the layout, so it stays where it is put).
      let dragged: string | null = null, moved = false;
      sigma.on('downNode', ({ node }) => {
        dragged = node; moved = false;
        layoutRef.current?.stop(); setLayoutRunning(false);
        if (!sigma.getCustomBBox()) sigma.setCustomBBox(sigma.getBBox());
      });
      sigma.getMouseCaptor().on('mousemovebody', e => {
        if (!dragged) return;
        moved = true;
        const p = sigma.viewportToGraph(e);
        graph.mergeNodeAttributes(dragged, { x: p.x, y: p.y });
        e.preventSigmaDefault(); e.original.preventDefault(); e.original.stopPropagation();
      });
      sigma.getMouseCaptor().on('mouseup', () => { dragged = null; });

      sigma.on('enterNode', ({ node }) => {
        setHover(node);
        const a = graph.getNodeAttributes(node), p = sigma.graphToViewport({ x: a.x, y: a.y });
        setTip({ id: node, x: p.x, y: p.y - a.size - 10 });
      });
      sigma.on('leaveNode', () => { setHover(null); setTip(null); });
      sigma.on('clickNode', ({ node }) => {
        if (moved) return;
        if (pickingRef.current) { setRouteTo(node); setPicking(false); } else { setSelected(node); setRouteTo(null); }
      });
      sigma.on('doubleClickNode', e => {
        e.preventSigmaDefault();
        const href = byId.get(e.node)?.href;
        if (href) routerRef.current.push(href);
      });
      sigma.on('clickStage', () => { if (!pickingRef.current) { setSelected(null); setRouteTo(null); } });
      sigma.getCamera().on('updated', () => setTip(null));

      // Refine in a worker for a moment, then stop: the map stays still while people read it.
      if (!reduced) {
        const layout = new FA2Worker(graph, { settings: { ...settings, slowDown: 8 }, getEdgeWeight: 'weight' });
        layoutRef.current = layout;
        layout.start();
        setLayoutRunning(true);
        window.setTimeout(() => { layout.stop(); if (!cancelled) setLayoutRunning(false); }, Math.min(4000, 1200 + graph.order * 6));
      }
    })().catch(err => {
      console.error('Brain map failed to start', err);
      if (!cancelled) setFailed(true);
    });

    // Theme switches restyle without rebuilding.
    const themeWatch = new MutationObserver(() => {
      const g = graphRef.current;
      look.current.dark = isDark();
      if (!g) return;
      const surface = look.current.dark ? '#18181b' : '#ffffff';
      g.forEachNode(id => {
        const n = byId.get(id)!;
        const hub = n.type === 'kind' || n.type === 'source', alert = n.alerts?.error || n.alerts?.warn;
        if (hub) g.setNodeAttribute(id, 'color', surface);
        else if (!alert) g.setNodeAttribute(id, 'borderColor', surface);
      });
      // Label colours come from the reducer, so every node has to be redrawn, not only the ones changed above.
      sigmaRef.current?.refresh();
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      cancelled = true;
      themeWatch.disconnect();
      layoutRef.current?.kill();
      stopMotion.current?.();
      stopMotion.current = null;
      sigmaRef.current?.kill();
      sigmaRef.current = null;
      graphRef.current = null;
      setReady(false);
    };
  }, [nodes, links, byId]);

  /* ── Filters and highlight → what the reducers read ── */

  useEffect(() => {
    const focus = hover ?? selected;
    // A route shows its nodes whatever the level and type filters say.
    look.current.shown = new Set([...nodes.filter(visible).map(n => n.id), ...(route ?? [])]);
    look.current.route = route && !q ? new Set(route.slice(1).map((id, i) => `${route[i]}|${id}`)) : null;
    look.current.focus = q || route ? null : focus;
    look.current.lit = q ? new Set(matches.map(n => n.id)) : route ? new Set(route) : focus ? new Set([focus, ...(edges.get(focus) ?? []).map(e => e.node.id)]) : null;
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [nodes, visible, hover, selected, q, matches, edges, ready, route]);

  /* ── Camera ── */

  /** Move the camera to a node, without selecting it. */
  const peek = useCallback((id: string) => {
    const sigma = sigmaRef.current;
    const d = sigma?.getNodeDisplayData(id);
    if (!sigma || !d) return;
    const cam = sigma.getCamera();
    cam.animate({ x: d.x, y: d.y, ratio: Math.min(cam.getState().ratio, 0.6) }, { duration: 450 });
  }, []);

  const focusNode = useCallback((id: string) => {
    if (pickingRef.current) { setRouteTo(id); setPicking(false); return; }
    setSelected(id);
    setRouteTo(null);
    const sigma = sigmaRef.current;
    const n = byId.get(id);
    if (n && !visible(n)) setLevel(LEVEL_OF[n.type]);
    if (!sigma) return;
    const d = sigma.getNodeDisplayData(id);
    if (!d) return;
    const cam = sigma.getCamera();
    cam.animate({ x: d.x, y: d.y, ratio: Math.min(cam.getState().ratio, 0.6) }, { duration: 450 });
  }, [byId, visible]);

  const zoom = (dir: 'in' | 'out' | 'fit') => {
    const cam = sigmaRef.current?.getCamera();
    if (!cam) return;
    if (dir === 'in') cam.animatedZoom({ duration: 220 });
    else if (dir === 'out') cam.animatedUnzoom({ duration: 220 });
    else cam.animatedReset({ duration: 350 });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pickingRef.current) { setPicking(false); return; }
      setSelected(null); setQuery(''); setRouteTo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ── Render ── */

  const sel = selected ? byId.get(selected) ?? null : null;
  const tipNode = tip ? byId.get(tip.id) : null;
  const glass = 'border border-line bg-white/85 shadow-sm backdrop-blur dark:bg-zinc-900/85';

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="ui-panel relative overflow-hidden p-0">
        {/* Toolbar: level, types, search */}
        <div className="absolute inset-x-3 top-3 z-20 flex flex-wrap items-start gap-2">
          <div role="radiogroup" aria-label="Cấp hiển thị" className={`flex rounded-full p-1 ${glass}`}>
            {LEVELS.map(l => (
              <button key={l.value} type="button" role="radio" aria-checked={level === l.value} title={l.hint} onClick={() => { setLevel(l.value); sigmaRef.current?.getCamera().animatedReset({ duration: 350 }); }}
                className={`h-8 rounded-full px-3.5 text-sm font-medium transition ${level === l.value ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900' : 'text-zinc-600 hover:text-zinc-900 dark:text-slate-300 dark:hover:text-white'}`}>
                {l.label}
              </button>
            ))}
          </div>

          <div className={`flex rounded-full p-1 ${glass}`} aria-label="Loại nút">
            {(['kind', 'source', 'memory', 'session', 'file'] as const).map(t => {
              const on = !hiddenTypes.has(t), allowed = LEVEL_OF[t] <= level;
              return (
                <button key={t} type="button" aria-pressed={on} disabled={!allowed}
                  onClick={() => setHiddenTypes(s => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; })}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition disabled:cursor-not-allowed disabled:opacity-35 ${on ? 'text-zinc-800 dark:text-slate-100' : 'text-zinc-400'} enabled:hover:bg-zinc-500/10`}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? NODE_TYPES[t].color : 'transparent', boxShadow: `inset 0 0 0 1.5px ${NODE_TYPES[t].color}` }} />
                  {NODE_TYPES[t].label}
                </button>
              );
            })}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-[300px]">
            <label className={`flex h-10 items-center gap-2 rounded-full px-3.5 ${glass}`}>
              <Search className="h-4 w-4 shrink-0 text-zinc-400" />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm trong bộ não…" aria-label="Tìm trong bộ não"
                onKeyDown={e => { if (e.key === 'Enter' && matches[0]) { focusNode(matches[0].id); setQuery(''); } }}
                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-zinc-400 sm:text-sm" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Xoá tìm kiếm" className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white"><X className="h-4 w-4" /></button>}
            </label>
            {q && (
              <ul className="absolute inset-x-0 mt-2 overflow-hidden rounded-2xl border border-line bg-white/95 py-1 text-sm shadow-lg backdrop-blur dark:bg-zinc-900/95">
                {matches.length === 0 && <li className="px-4 py-2.5 text-zinc-500">Không tìm thấy</li>}
                {matches.slice(0, 7).map(n => (
                  <li key={n.id}>
                    <button type="button" onClick={() => { focusNode(n.id); setQuery(''); }} className="flex w-full items-center gap-2.5 px-4 py-2 text-left hover:bg-zinc-500/10">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NODE_TYPES[n.type].color }} />
                      <span className="min-w-0 flex-1 truncate text-zinc-800 dark:text-slate-100">{n.label}</span>
                      <span className="shrink-0 text-xs text-zinc-400">{NODE_TYPES[n.type].label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {picking && sel && (
          <div className="absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-sm text-white shadow-lg">
            <Route className="h-4 w-4" /> Chọn nút đích trên bản đồ, hoặc tìm ở ô tìm kiếm
            <button type="button" onClick={() => setPicking(false)} className="ml-1 rounded-full p-0.5 hover:bg-white/20" aria-label="Huỷ tìm đường"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}

        {/* Status + legend */}
        <div className={`absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl px-3.5 py-2 text-xs text-zinc-500 ${glass}`}>
          {layoutRunning ? (
            <span className="inline-flex items-center gap-1.5 text-zinc-700 dark:text-slate-200"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Đang sắp xếp…</span>
          ) : (
            <span>{nodes.filter(visible).length} nút</span>
          )}
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: ALERT_COLORS.error }} />Có lỗi</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: ALERT_COLORS.warn }} />Cảnh báo</span>
        </div>

        {/* Zoom */}
        <div className={`absolute bottom-3 right-3 z-10 flex flex-col overflow-hidden rounded-2xl ${glass}`}>
          {([['in', 'Phóng to', Plus], ['out', 'Thu nhỏ', Minus], ['fit', 'Vừa khung', Maximize]] as const).map(([d, label, Icon]) => (
            <button key={d} type="button" onClick={() => zoom(d)} title={label} aria-label={label}
              className="grid h-10 w-10 place-items-center text-zinc-600 hover:bg-zinc-500/10 hover:text-zinc-900 dark:text-slate-300 dark:hover:text-white">
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>

        {tipNode && tip && (
          <div className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl bg-zinc-900/95 px-3 py-2 text-xs text-white shadow-xl dark:bg-white/95 dark:text-zinc-900"
            style={{ left: tip.x, top: tip.y }}>
            <p className="max-w-[320px] truncate font-semibold">{tipNode.label}</p>
            <p className="mt-0.5 opacity-70">{summary(tipNode)}</p>
          </div>
        )}

        {failed && (
          <p className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-sm text-zinc-500">
            Trình duyệt này không vẽ được bản đồ (cần WebGL2). Danh sách dự án vẫn có ở bảng bên cạnh.
          </p>
        )}

        <div ref={containerRef} role="img" aria-label="Bản đồ các dự án, phiên chat, loại bản ghi và nguồn log"
          className="h-[max(480px,calc(100dvh-124px))] w-full lg:h-[calc(100dvh-24px)] [background-image:radial-gradient(circle,rgb(113_113_122/0.16)_1px,transparent_1.2px)] [background-size:24px_24px] dark:[background-image:radial-gradient(circle,rgb(148_163_184/0.12)_1px,transparent_1.2px)]" />
      </div>

      <aside className="ui-panel flex flex-col p-4 text-sm lg:max-h-[calc(100dvh-24px)] lg:overflow-y-auto">
        {sel && routeTo
          ? <RouteView route={route ? route.map(id => byId.get(id)!) : null} target={byId.get(routeTo) ?? null} edges={edges} onPeek={peek} onClose={() => setRouteTo(null)} />
          : sel
            ? <Details node={sel} edges={edges.get(sel.id) ?? []} onFocus={focusNode} onClose={() => { setSelected(null); setPicking(false); }} onFindPath={() => setPicking(true)} picking={picking} />
            : <Overview nodes={nodes} edges={edges} onFocus={focusNode} />}
      </aside>
    </div>
  );
}
