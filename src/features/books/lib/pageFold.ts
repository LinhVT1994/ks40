/**
 * Turn a page like paper: its lower corner lifts and folds over to the left, the blank back showing and casting a soft
 * shadow, until the page is gone (forward). Backward plays the same the other way, the page coming home.
 *
 * `front` is the turning page (a copy drawn over the real one); `layer` is the box it turns in, sized like the page.
 * Returns a function that ends the turn at once; `onEnd` runs once, whether the turn ran out or was ended early.
 */
export function foldPage({ layer, front, paper, forward, duration, onEnd }: {
  layer: HTMLElement; front: HTMLElement; paper: string; forward: boolean; duration: number; onEnd: () => void;
}): () => void {
  const W = layer.clientWidth, H = layer.clientHeight;
  const frontShade = document.createElement('div');
  Object.assign(frontShade.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
  front.appendChild(frontShade);
  // Its back: plain paper, mirrored over the fold, casting a soft shadow on the page below.
  const backWrap = document.createElement('div');
  Object.assign(backWrap.style, { position: 'absolute', inset: '0', pointerEvents: 'none', filter: 'drop-shadow(0 0 10px rgba(0,0,0,0.22))' });
  const back = document.createElement('div');
  Object.assign(back.style, { position: 'absolute', inset: '0', background: paper });
  backWrap.appendChild(back);
  layer.replaceChildren(front, backWrap);

  const pt = (x: number, y: number) => `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  /** Draw the turn `p` of the way through: 0 the page flat, 1 the page gone. */
  const draw = (p: number) => {
    // The fold: a line from the top edge (xt) to the bottom edge (xb), sweeping right to left, leaning most mid-turn
    // so the bottom corner leads.
    const lean = 0.3 * W * Math.sin(Math.PI * p);
    const mid = W * (1 - p) * 1.02;
    const xt = mid + lean / 2, xb = mid - lean / 2;
    front.style.clipPath = `polygon(${pt(-W, -1)}, ${pt(xt, -1)}, ${pt(xb, H + 1)}, ${pt(-W, H + 1)})`;
    // The back is the part beyond the fold, mirrored across it: rotate(2ψ - 180°) · scaleX(-1) about a point on it.
    const psi = Math.atan2(H, xb - xt);
    const beta = (2 * psi * 180) / Math.PI - 180;
    back.style.transformOrigin = pt(xt, 0);
    back.style.transform = `rotate(${beta.toFixed(2)}deg) scaleX(-1)`;
    back.style.clipPath = `polygon(${pt(xt, -1)}, ${pt(W * 3, -1)}, ${pt(W * 3, H + 1)}, ${pt(xb, H + 1)})`;
    // Light: the back is brightest away from the fold; the front curves into shadow near it.
    const deg = (Math.atan2(H, -(xb - xt)) * 180) / Math.PI; // the fold's normal, pointing left
    const fold = (xt + xb) / 2 / W;
    const dim = 0.14 * Math.sin(Math.PI * Math.min(1, p * 1.4));
    back.style.backgroundImage = `linear-gradient(${(deg + 180).toFixed(1)}deg, rgba(0,0,0,${(dim * 0.9).toFixed(3)}) 0%, rgba(255,255,255,0.06) 18%, rgba(0,0,0,${(dim * 0.35).toFixed(3)}) 100%)`;
    frontShade.style.background = `linear-gradient(${deg.toFixed(1)}deg, rgba(0,0,0,0) ${Math.max(0, fold * 100 - 14).toFixed(1)}%, rgba(0,0,0,${dim.toFixed(3)}) ${(fold * 100).toFixed(1)}%, rgba(0,0,0,0) ${(fold * 100 + 0.1).toFixed(1)}%)`;
  };

  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) * 0.35 + (1 - Math.pow(1 - t, 3)) * 0.65;
  const start = performance.now();
  let raf = 0, over = false;
  const end = () => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    onEnd();
    layer.replaceChildren();
  };
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    draw(forward ? ease(t) : 1 - ease(t));
    if (t < 1) raf = requestAnimationFrame(tick); else end();
  };
  draw(forward ? 0 : 1);
  raf = requestAnimationFrame(tick);
  return end;
}
