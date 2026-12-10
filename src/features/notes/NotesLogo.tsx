import { BRAND_PATHS, BRAND_VIEW_BOX } from '@/lib/brand';

/*
 * The Lenote mark as Sổ note wears it: the same folded L, drawn in the chosen look (paper, chalk, pixels…).
 * All of it is CSS on <html data-note-style> (globals.css, "Sổ note's logo"), so the right one paints at once.
 */
const [sheet, back, fold] = BRAND_PATHS.map(p => p.d);

/** The L in 8-bit: 10×10 cells, the folded corner left out. */
const PIXELS = (() => {
  const cells: [number, number][] = [];
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) {
    const corner = (x === 0 || x === 9) && (y === 0 || y === 9);
    if (!corner && !(x >= 5 && y < 5)) cells.push([x, y]);
  }
  return cells;
})();

export default function NotesLogo({ size = 28 }: { size?: number }) {
  return (
    <span className="notes-logo relative inline-flex shrink-0" aria-hidden>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox={BRAND_VIEW_BOX} width={size} height={size} className="overflow-visible">
        <defs>
          <linearGradient id="notes-logo-sheet" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="notes-logo-from" />
            <stop offset="1" className="notes-logo-to" />
          </linearGradient>
          <pattern id="notes-logo-hachure" width="70" height="70" patternUnits="userSpaceOnUse" patternTransform="rotate(-40)">
            <rect width="70" height="70" className="notes-logo-hachure-bg" />
            <rect width="26" height="70" className="notes-logo-hachure-line" />
          </pattern>
          <filter id="notes-logo-rough" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" seed="7" />
            <feDisplacementMap in="SourceGraphic" scale="34" />
          </filter>
        </defs>
        <g className="notes-logo-mark">
          <path className="notes-logo-sheet" d={sheet} />
          <path className="notes-logo-back" d={back} />
          <path className="notes-logo-fold" d={fold} />
          {/* A second, looser stroke for the hand-drawn looks. */}
          <path className="notes-logo-echo" d={sheet} />
        </g>
        {/* Ngộ nghĩnh: a face on the sheet. */}
        <g className="notes-logo-face">
          <circle cx="230" cy="560" r="52" /><circle cx="470" cy="560" r="52" />
          <path d="M290 650q60 60 120 0" fill="none" strokeWidth="38" strokeLinecap="round" />
          <circle cx="160" cy="660" r="44" className="notes-logo-blush" /><circle cx="540" cy="660" r="44" className="notes-logo-blush" />
        </g>
        {/* Pixel: the L in blocks. */}
        <g className="notes-logo-pixels" shapeRendering="crispEdges">
          {PIXELS.map(([x, y]) => <rect key={`${x}-${y}`} x={25 + x * 80} y={25 + y * 80} width="80" height="80" />)}
          <path d="M425 25h80v80h80v80h80v80h80v80h80v80H425Z" className="notes-logo-pixel-fold" />
        </g>
      </svg>
      <span className="notes-logo-badge absolute -bottom-1.5 -right-1.5 text-[14px] leading-none" />
    </span>
  );
}
