import { BRAND_GRADIENTS, BRAND_PATHS, BRAND_VIEW_BOX } from '@/lib/brand';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

/**
 * The Lenote mark. Gradient ids are fixed: every copy on a page defines identical gradients,
 * so whichever one the browser resolves draws the same thing (and the share-card renderer has no hooks).
 */
export default function BrandLogo({ className = '', size = 32 }: BrandLogoProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={BRAND_VIEW_BOX}
      width={size} height={size} aria-hidden="true" focusable="false"
      className={`inline-block shrink-0 ${className}`} style={{ flexShrink: 0 }}>
      <defs>
        {BRAND_GRADIENTS.map(g => (
          <linearGradient key={g.id} id={g.id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={g.from} />
            <stop offset="1" stopColor={g.to} />
          </linearGradient>
        ))}
      </defs>
      {BRAND_PATHS.map(({ fill, d }, i) => <path key={i} fill={fill} d={d} />)}
    </svg>
  );
}
