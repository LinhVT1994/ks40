/** Shared geometry for the Lenote mark: a blue sheet with its top-right corner folded down, leaving an L. */
export const BRAND_BLUE = '#0071e3';
export const BRAND_LOGO_VERSION = 'origami-v1';
/** The favicons' own version: they carry more room around the mark than the logo (BRAND_FAVICON_SVG). */
export const FAVICON_VERSION = 'origami-v2';
export const BRAND_VIEW_BOX = '0 0 850 850';

/** Diagonal gradients used by the mark (top-left → bottom-right). */
export const BRAND_GRADIENTS = [
  { id: 'lenote-sheet', from: '#3ea0ff', to: '#0058d6' },
  { id: 'lenote-fold', from: '#9fd0ff', to: '#5aa9ff' },
] as const;

export const BRAND_PATHS = [
  // The sheet minus its folded quarter: reads as an L.
  { fill: 'url(#lenote-sheet)', d: 'M215 25H425V425H825V635C825 740 740 825 635 825H215C110 825 25 740 25 635V215C25 110 110 25 215 25Z' },
  // The back of the folded corner.
  { fill: 'url(#lenote-fold)', d: 'M425 25H635C740 25 825 110 825 215V425Z' },
  // The fold itself.
  { fill: '#ffffff', d: 'M425 25L825 425H425Z' },
] as const;

const gradientDefs = BRAND_GRADIENTS.map(g =>
  `<linearGradient id="${g.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${g.from}"/><stop offset="1" stop-color="${g.to}"/></linearGradient>`).join('');

/** Standalone SVG of the mark (tab icon, generated PNGs). Blue reads on light and dark browser chrome alike. */
export const BRAND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${BRAND_VIEW_BOX}"><defs>${gradientDefs}</defs>${BRAND_PATHS.map(({ fill, d }) => `<path fill="${fill}" d="${d}"/>`).join('')}</svg>`;

/**
 * The mark as a favicon (tab, Google Search): the same mark, 18% smaller and centred, so it has room around it in a
 * small circle or square. Transparent around it, square, and drawn by the same paths as BRAND_SVG.
 */
export const FAVICON_SCALE = 0.82;
export const BRAND_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${BRAND_VIEW_BOX}"><defs>${gradientDefs}</defs><g transform="translate(425 425) scale(${FAVICON_SCALE}) translate(-425 -425)">${BRAND_PATHS.map(({ fill, d }) => `<path fill="${fill}" d="${d}"/>`).join('')}</g></svg>`;
