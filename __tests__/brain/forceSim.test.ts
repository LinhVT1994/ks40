import { describe, expect, it } from 'vitest';
import { DEFAULT_FORCES, ForceSim } from '@/features/admin/lib/forceSim';

/** A star (hub 0, n - 1 leaves) and a separate pair, all starting on a tiny jittered grid. */
function graph(n: number) {
  const x = new Float32Array(n), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { x[i] = (i % 10) * 0.5; y[i] = Math.floor(i / 10) * 0.5; }
  const edges: number[] = [];
  for (let i = 1; i < n - 2; i++) edges.push(0, i);
  edges.push(n - 2, n - 1);
  return { x, y, edges: new Int32Array(edges) };
}

const run = (s: ForceSim, max = 2000) => { let k = 0; while (k < max && s.tick()) k++; return k; };

describe('ForceSim', () => {
  it('spreads nodes apart, keeps links near their rest length, and goes to sleep', () => {
    const { x, y, edges } = graph(40);
    const s = new ForceSim(x, y, edges, DEFAULT_FORCES);
    const steps = run(s);
    expect(s.asleep).toBe(true);
    expect(steps).toBeLessThan(2000);
    expect([...s.x, ...s.y].every(Number.isFinite)).toBe(true);
    // Leaves of the star sit roughly one link length from the hub.
    const d = Math.hypot(s.x[5] - s.x[0], s.y[5] - s.y[0]);
    expect(d).toBeGreaterThan(DEFAULT_FORCES.distance * 0.5);
    expect(d).toBeLessThan(DEFAULT_FORCES.distance * 3);
    // No two nodes on top of each other.
    let closest = Infinity;
    for (let i = 0; i < 40; i++) for (let j = i + 1; j < 40; j++) closest = Math.min(closest, Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j]));
    expect(closest).toBeGreaterThan(1);
  });

  it('holds a dragged node where the pointer is and pulls its neighbours along', () => {
    const { x, y, edges } = graph(20);
    const s = new ForceSim(x, y, edges);
    run(s);
    const before = s.x[3];
    s.drag(0, 500, 0);
    for (let k = 0; k < 300; k++) s.tick();
    expect(s.x[0]).toBe(500);
    expect(s.x[3]).toBeGreaterThan(before + 200);
    s.release();
    run(s, 5000);
    expect(s.asleep).toBe(true);
  });

  it('leaves inactive nodes where they are', () => {
    const { x, y, edges } = graph(20);
    const s = new ForceSim(x, y, edges);
    const active = new Uint8Array(20).fill(1); active[7] = 0;
    s.setActive(active);
    const [x7, y7] = [s.x[7], s.y[7]];
    run(s);
    expect([s.x[7], s.y[7]]).toEqual([x7, y7]);
  });

  it('copes with every node on the same spot', () => {
    const n = 50;
    const s = new ForceSim(new Float32Array(n), new Float32Array(n), new Int32Array([0, 1, 1, 2]));
    run(s);
    expect([...s.x, ...s.y].every(Number.isFinite)).toBe(true);
    expect(Math.max(...s.x) - Math.min(...s.x)).toBeGreaterThan(10);
  });

  it('steps 30 000 nodes fast enough to animate', () => {
    const n = 30_000, x = new Float32Array(n), y = new Float32Array(n), e: number[] = [];
    for (let i = 0; i < n; i++) { const a = i * 2.39996, r = 12 * Math.sqrt(i); x[i] = Math.cos(a) * r; y[i] = Math.sin(a) * r; if (i) e.push(Math.floor(i / 8), i); }
    const s = new ForceSim(x, y, new Int32Array(e));
    s.tick();
    const t = performance.now();
    for (let k = 0; k < 5; k++) s.tick();
    const per = (performance.now() - t) / 5;
    expect(per).toBeLessThan(120);
    console.log(`30k nodes: ${per.toFixed(1)} ms per tick`);
  });
});
