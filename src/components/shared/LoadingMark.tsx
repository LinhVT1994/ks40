import { BRAND_GRADIENTS, BRAND_PATHS, BRAND_VIEW_BOX } from '@/lib/brand';

const [SHEET, FOLD_BACK, FOLD] = BRAND_PATHS;

/**
 * The Lenote mark with its folded corner turning open and shut, for loading states.
 * Animated in CSS (.ui-loader-flap in design-system.css). Its gradient and clip ids are fixed,
 * so show one per page.
 */
export default function LoadingMark({ size = 64 }: { size?: number }) {
  return (
    <svg viewBox={BRAND_VIEW_BOX} width={size} height={size} className="ui-loader-mark">
      <defs>
        {/* Gradients in view-box units so every blue piece matches the sheet exactly. */}
        {BRAND_GRADIENTS.map(g => (
          <linearGradient key={g.id} id={`loader-${g.id}`} gradientUnits="userSpaceOnUse" x1="25" y1="25" x2="825" y2="825">
            <stop offset="0" stopColor={g.from} />
            <stop offset="1" stopColor={g.to} />
          </linearGradient>
        ))}
        <clipPath id="loader-sheet-clip"><rect x="25" y="25" width="800" height="800" rx="190" /></clipPath>
      </defs>
      <path fill="url(#loader-lenote-sheet)" d={SHEET.d} />
      <path fill="url(#loader-lenote-fold)" d={FOLD_BACK.d} />
      {/* The sheet under the flap, seen once the corner lifts. */}
      <path fill="url(#loader-lenote-sheet)" d={FOLD.d} />
      {/* The corner: white (its back) while folded down, blue (its face) once it crosses the fold line. */}
      <g clipPath="url(#loader-sheet-clip)">
        <path fill="#ffffff" d={FOLD.d} className="ui-loader-flap" />
      </g>
    </svg>
  );
}
