/*
 * A force simulation in the style of d3-force (and Obsidian's graph view), built for tens of thousands of nodes:
 * typed arrays only, no objects per node, many-body repulsion through a Barnes–Hut quadtree (O(n log n)),
 * springs on links, a pull towards the centre, velocity decay and an "alpha" that cools so the graph settles
 * and the simulation goes to sleep. Pure: the web worker (atlasForce.worker.ts) drives it; tests run it directly.
 */

export type ForceParams = {
  /** Many-body repulsion (d3 manyBody strength, as a positive number). */
  repel: number;
  /** Link spring strength, scaled per link by 1 / min(degree) as in d3. */
  link: number;
  /** Rest length of a link. */
  distance: number;
  /** Pull of every node towards (0, 0). */
  center: number;
};

export const DEFAULT_FORCES: ForceParams = { repel: 60, link: 1, distance: 30, center: 0.03 };

const THETA2 = 0.81; // Barnes–Hut θ = 0.9
const VELOCITY_DECAY = 0.4;
const ALPHA_MIN = 0.002;
const ALPHA_DECAY = 1 - Math.pow(ALPHA_MIN, 1 / 300);

export class ForceSim {
  readonly n: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  /** 1 where the node takes part (its type is shown). */
  active: Uint8Array;
  /** Pinned by a drag: index of the node, its position. */
  private fixed = -1;
  private fx = 0;
  private fy = 0;
  private readonly src: Int32Array;
  private readonly dst: Int32Array;
  private deg: Float32Array;
  params: ForceParams;
  alpha = 0.3;
  alphaTarget = 0;

  // Quadtree storage, reused every tick: 4 children per cell, the body of a leaf (-1 empty, -2 internal), mass, centre.
  private cap: number;
  private kids: Int32Array;
  private body: Int32Array;
  private mass: Float32Array;
  private cx: Float32Array;
  private cy: Float32Array;
  private cells = 0;
  private stack: Int32Array;
  private stackSize: Float32Array;

  constructor(x: Float32Array, y: Float32Array, edges: Int32Array, params: ForceParams = DEFAULT_FORCES) {
    this.n = x.length;
    this.x = x; this.y = y;
    this.vx = new Float32Array(this.n); this.vy = new Float32Array(this.n);
    this.active = new Uint8Array(this.n).fill(1);
    this.src = new Int32Array(edges.length / 2); this.dst = new Int32Array(edges.length / 2);
    for (let e = 0; e < this.src.length; e++) { this.src[e] = edges[2 * e]; this.dst[e] = edges[2 * e + 1]; }
    this.deg = new Float32Array(this.n);
    this.params = { ...params };
    this.cap = 4 * this.n + 16;
    this.kids = new Int32Array(this.cap * 4);
    this.body = new Int32Array(this.cap);
    this.mass = new Float32Array(this.cap);
    this.cx = new Float32Array(this.cap); this.cy = new Float32Array(this.cap);
    this.stack = new Int32Array(this.cap); this.stackSize = new Float32Array(this.cap);
    this.countDegrees();
  }

  setActive(active: Uint8Array) { this.active = active; this.countDegrees(); }

  private countDegrees() {
    this.deg.fill(0);
    for (let e = 0; e < this.src.length; e++) {
      const a = this.src[e], b = this.dst[e];
      if (this.active[a] && this.active[b]) { this.deg[a]++; this.deg[b]++; }
    }
  }

  /** Hold node i at (x, y) and keep the simulation warm, as while dragging. */
  drag(i: number, x: number, y: number) {
    this.fixed = i; this.fx = x; this.fy = y;
    this.alphaTarget = 0.3;
    if (this.alpha < 0.3) this.alpha = 0.3;
  }

  release() { this.fixed = -1; this.alphaTarget = 0; }

  reheat(alpha = 0.6) { this.alpha = Math.max(this.alpha, alpha); }

  get asleep() { return this.alpha < ALPHA_MIN && this.alphaTarget === 0; }

  /** One step. Returns false when the simulation has cooled down and nothing moved. */
  tick(): boolean {
    if (this.asleep) return false;
    this.alpha += (this.alphaTarget - this.alpha) * ALPHA_DECAY;
    const { x, y, vx, vy, active, alpha } = this;
    const { repel, link, distance, center } = this.params;

    // Springs.
    for (let e = 0; e < this.src.length; e++) {
      const a = this.src[e], b = this.dst[e];
      if (!active[a] || !active[b]) continue;
      let dx = x[b] + vx[b] - x[a] - vx[a], dy = y[b] + vy[b] - y[a] - vy[a];
      if (dx === 0 && dy === 0) { dx = (Math.random() - 0.5) * 1e-3; dy = (Math.random() - 0.5) * 1e-3; }
      const l = Math.sqrt(dx * dx + dy * dy);
      const k = ((l - distance) / l) * alpha * (link / Math.min(this.deg[a], this.deg[b]));
      dx *= k; dy *= k;
      const bias = this.deg[a] / (this.deg[a] + this.deg[b]);
      vx[b] -= dx * bias; vy[b] -= dy * bias;
      vx[a] += dx * (1 - bias); vy[a] += dy * (1 - bias);
    }

    // Repulsion.
    if (repel > 0) this.manyBody(-repel * alpha);

    // Centre, integrate, decay.
    for (let i = 0; i < this.n; i++) {
      if (!active[i]) continue;
      if (i === this.fixed) { x[i] = this.fx; y[i] = this.fy; vx[i] = 0; vy[i] = 0; continue; }
      vx[i] -= x[i] * center * alpha;
      vy[i] -= y[i] * center * alpha;
      vx[i] *= 1 - VELOCITY_DECAY; vy[i] *= 1 - VELOCITY_DECAY;
      x[i] += vx[i]; y[i] += vy[i];
    }
    return true;
  }

  private newCell() {
    const c = this.cells++;
    this.kids.fill(-1, c * 4, c * 4 + 4);
    this.body[c] = -1; this.mass[c] = 0; this.cx[c] = 0; this.cy[c] = 0;
    return c;
  }

  /** Build the quadtree of active nodes; returns the root's size, its corner in rootX/rootY. */
  private build() {
    const { x, y, active } = this;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < this.n; i++) {
      if (!active[i]) continue;
      if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i];
      if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i];
    }
    const size = Math.max(x1 - x0, y1 - y0, 1) * 1.0001;
    this.cells = 0;
    this.newCell();
    for (let i = 0; i < this.n; i++) if (active[i]) this.insert(i, x0, y0, size);
    // Mass and centre of mass, children before parents: a child always has a higher index than its parent.
    for (let c = this.cells - 1; c >= 0; c--) {
      const b = this.body[c];
      if (b >= 0) { this.mass[c] = 1; this.cx[c] = x[b]; this.cy[c] = y[b]; continue; }
      if (b === -1) continue;
      let m = 0, sx = 0, sy = 0;
      for (let q = 0; q < 4; q++) {
        const k = this.kids[c * 4 + q];
        if (k < 0 || this.mass[k] === 0) continue;
        m += this.mass[k]; sx += this.cx[k] * this.mass[k]; sy += this.cy[k] * this.mass[k];
      }
      this.mass[c] = m; this.cx[c] = m ? sx / m : 0; this.cy[c] = m ? sy / m : 0;
    }
    return size;
  }

  private insert(i: number, x0: number, y0: number, size: number) {
    const { x, y } = this;
    let c = 0, depth = 0;
    for (;;) {
      const b = this.body[c];
      if (b === -1) { this.body[c] = i; return; }
      if (b >= 0) {
        // A leaf: push its body one level down, then go on with i. Same spot (or too deep): nudge i.
        if (depth > 48 || (x[b] === x[i] && y[b] === y[i])) {
          x[i] += (Math.random() - 0.5) * 1e-2; y[i] += (Math.random() - 0.5) * 1e-2;
          if (depth > 48) return;
        }
        this.body[c] = -2;
        const h = size / 2;
        const q = (x[b] >= x0 + h ? 1 : 0) + (y[b] >= y0 + h ? 2 : 0);
        const k = this.newCell();
        this.kids[c * 4 + q] = k; this.body[k] = b;
        continue;
      }
      const h = size / 2;
      const right = x[i] >= x0 + h, down = y[i] >= y0 + h;
      const q = (right ? 1 : 0) + (down ? 2 : 0);
      if (right) x0 += h; if (down) y0 += h;
      size = h; depth++;
      let k = this.kids[c * 4 + q];
      if (k < 0) { k = this.newCell(); this.kids[c * 4 + q] = k; }
      c = k;
    }
  }

  private manyBody(strength: number) {
    const rootSize = this.build();
    const { x, y, vx, vy, active, kids, body, mass, cx, cy, stack, stackSize } = this;
    for (let i = 0; i < this.n; i++) {
      if (!active[i]) continue;
      let top = 0;
      stack[0] = 0; stackSize[0] = rootSize; top = 1;
      let ax = 0, ay = 0;
      while (top > 0) {
        const c = stack[--top], s = stackSize[top];
        const m = mass[c];
        if (m === 0) continue;
        const b = body[c];
        if (b === i) continue;
        let dx = cx[c] - x[i], dy = cy[c] - y[i];
        let d2 = dx * dx + dy * dy;
        if (b >= 0 || (s * s) / THETA2 < d2) {
          if (d2 === 0) { dx = (Math.random() - 0.5) * 1e-3; dy = (Math.random() - 0.5) * 1e-3; d2 = dx * dx + dy * dy; }
          if (d2 < 1) d2 = Math.sqrt(d2);
          const w = (strength * m) / d2;
          ax += dx * w; ay += dy * w;
          continue;
        }
        const h = s / 2;
        for (let q = 0; q < 4; q++) {
          const k = kids[c * 4 + q];
          if (k >= 0) { stack[top] = k; stackSize[top] = h; top++; }
        }
      }
      vx[i] += ax; vy[i] += ay;
    }
  }
}
