import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Empty-state illustrations in the logo's paper-fold style: blue gradient sheets, white folds,
 * a soft tinted back layer and a ground shadow. Decorative; the text next to them carries the meaning.
 * Colours work on light and dark backgrounds, so there is no dark variant.
 */
export type EmptyArt = 'articles' | 'search' | 'shop' | 'people' | 'bookmark' | 'bell' | 'comment' | 'history' | 'drafts' | 'lost' | 'broken';

const BLUE_A = '#3ea0ff';
const BLUE_B = '#0058d6';
const BACK = 'rgba(0,113,227,0.18)';

/** A rounded sheet whose top-right corner is folded down (the logo's shape). */
function sheet(x: number, y: number, w: number, h: number, f = 26, r = 14) {
  return {
    body: `M${x + r} ${y}H${x + w - f}L${x + w} ${y + f}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`,
    fold: `M${x + w - f} ${y}V${y + f - 7}Q${x + w - f} ${y + f} ${x + w - f + 7} ${y + f}H${x + w}Z`,
  };
}

function Sheet({ x, y, w, h, f, fill, back = false, rotate }: { x: number; y: number; w: number; h: number; f?: number; fill: string; back?: boolean; rotate?: number }) {
  const s = sheet(x, y, w, h, f);
  return (
    <g transform={rotate ? `rotate(${rotate} ${x + w / 2} ${y + h / 2})` : undefined}>
      <path d={s.body} fill={fill} />
      {!back && <path d={s.fold} fill="#ffffff" />}
    </g>
  );
}

/** Text lines on a sheet. */
const Lines = ({ x, y, widths, gap = 13 }: { x: number; y: number; widths: number[]; gap?: number }) => (
  <g fill="#ffffff" fillOpacity="0.55">
    {widths.map((w, i) => <rect key={i} x={x} y={y + i * gap} width={w} height="6" rx="3" />)}
  </g>
);

function Art({ art, id }: { art: EmptyArt; id: string }) {
  const g = `url(#${id})`;
  switch (art) {
    case 'articles':
      return <>
        <Sheet x={46} y={30} w={84} h={104} fill={BACK} back rotate={-9} />
        <Sheet x={66} y={22} w={88} h={110} fill={g} />
        <Lines x={80} y={56} widths={[44, 56, 36, 50, 28]} />
      </>;
    case 'drafts':
      return <>
        <Sheet x={58} y={22} w={88} h={110} fill={g} />
        <Lines x={72} y={56} widths={[48, 36]} />
        <rect x="72" y="82" width="22" height="6" rx="3" fill="#ffffff" fillOpacity="0.55" />
        {/* Pencil */}
        <g transform="rotate(38 140 96)">
          <rect x="132" y="52" width="16" height="70" rx="5" fill="#1d1d1f" fillOpacity="0.85" />
          <path d="M132 122H148L140 138Z" fill="#ffd9a8" />
          <path d="M137.5 133H142.5L140 138Z" fill="#1d1d1f" />
          <rect x="132" y="52" width="16" height="11" rx="4" fill="#ff9f0a" />
        </g>
      </>;
    case 'search':
      return <>
        <Sheet x={44} y={24} w={84} h={106} fill={g} />
        <Lines x={58} y={58} widths={[40, 52, 30]} />
        <path d="M138 112L158 132" stroke={BLUE_B} strokeWidth="12" strokeLinecap="round" />
        <circle cx="120" cy="94" r="27" fill="#ffffff" fillOpacity="0.55" stroke="#ffffff" strokeWidth="9" />
        <circle cx="120" cy="94" r="27" fill="none" stroke={BLUE_B} strokeOpacity="0.25" strokeWidth="2" />
      </>;
    case 'lost':
      return <>
        <Sheet x={58} y={22} w={88} h={110} fill={g} />
        <path d="M88 66Q88 50 102 50Q116 50 116 63Q116 72 106 77Q102 79 102 86" fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" />
        <circle cx="102" cy="104" r="5.5" fill="#ffffff" />
      </>;
    case 'broken':
      // A sheet torn in two, the halves drifting apart.
      return <>
        <Sheet x={50} y={30} w={88} h={104} fill={BACK} back rotate={-8} />
        <g transform="translate(-8 4) rotate(-8 84 78)">
          <path d="M72 24H100L94 44L104 60L92 78L102 96L90 114L98 132H72Q60 132 60 120V36Q60 24 72 24Z" fill={g} />
          <Lines x={70} y={58} widths={[20, 14, 18]} />
        </g>
        <g transform="translate(8 -2) rotate(8 120 78)">
          <path d="M106 24H128L148 44V120Q148 132 136 132H104L112 114L100 96L110 78L98 60L108 44Z" fill={g} />
          <path d="M128 24V37Q128 44 135 44H148Z" fill="#ffffff" />
          <Lines x={112} y={58} widths={[26, 18, 22]} />
        </g>
      </>;
    case 'shop':
      return <>
        <path d="M76 52V44Q76 26 100 26Q124 26 124 44V52" fill="none" stroke={BLUE_B} strokeWidth="8" strokeLinecap="round" />
        <rect x="44" y="40" width="96" height="94" rx="16" fill={BACK} transform="rotate(-7 92 87)" />
        <Sheet x={54} y={46} w={92} h={88} f={24} fill={g} />
        <circle cx="80" cy="68" r="4" fill="#ffffff" fillOpacity="0.8" />
        <circle cx="120" cy="68" r="4" fill="#ffffff" fillOpacity="0.8" />
        <path d="M80 68Q80 90 100 90Q120 90 120 68" fill="none" stroke="#ffffff" strokeOpacity="0.8" strokeWidth="5" strokeLinecap="round" />
      </>;
    case 'people':
      return <>
        <circle cx="128" cy="56" r="20" fill={BACK} />
        <path d="M96 128Q96 88 128 88Q160 88 160 128Z" fill={BACK} />
        <circle cx="86" cy="60" r="24" fill={g} />
        <path d="M46 130Q46 90 86 90Q126 90 126 130Z" fill={g} />
        <path d="M76 52Q86 44 98 54" fill="none" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="5" strokeLinecap="round" />
      </>;
    case 'bookmark':
      return <>
        <Sheet x={46} y={28} w={88} h={106} fill={BACK} back rotate={-8} />
        <path d="M76 22H124Q132 22 132 30V134L100 112L68 134V30Q68 22 76 22Z" fill={g} />
        <path d="M100 52L106 64L119 66L109 75L112 88L100 82L88 88L91 75L81 66L94 64Z" fill="#ffffff" fillOpacity="0.85" strokeLinejoin="round" />
      </>;
    case 'bell':
      return <>
        <circle cx="100" cy="128" r="9" fill={BLUE_B} />
        <path d="M100 26Q136 26 138 66V96L150 112H50L62 96V66Q64 26 100 26Z" fill={g} />
        <path d="M78 62Q80 44 96 40" fill="none" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="6" strokeLinecap="round" />
        <g fill="none" stroke={BLUE_B} strokeOpacity="0.45" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M146 30H158L146 44H158" /><path d="M162 50H170L162 60H170" />
        </g>
      </>;
    case 'comment':
      return <>
        <path d="M100 36H146Q160 36 160 50V84Q160 98 146 98H140V112L124 98H100Q86 98 86 84V50Q86 36 100 36Z" fill={BACK} />
        <path d="M54 52H118Q132 52 132 66V102Q132 116 118 116H80L62 132V116H54Q40 116 40 102V66Q40 52 54 52Z" fill={g} />
        <circle cx="66" cy="84" r="6" fill="#ffffff" /><circle cx="86" cy="84" r="6" fill="#ffffff" /><circle cx="106" cy="84" r="6" fill="#ffffff" />
      </>;
    case 'history':
      return <>
        <Sheet x={44} y={24} w={84} h={106} fill={g} />
        <Lines x={58} y={58} widths={[40, 30]} />
        <circle cx="124" cy="98" r="32" fill="#ffffff" />
        <circle cx="124" cy="98" r="25" fill={BACK} />
        <path d="M124 82V98L135 106" fill="none" stroke={BLUE_B} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </>;
  }
}

export function EmptyIllustration({ art, className }: { art: EmptyArt; className?: string }) {
  // Fixed per-art id: copies on one page define the same gradient, so a clash draws the same thing.
  const id = `empty-${art}`;
  return (
    <svg viewBox="0 0 200 160" aria-hidden="true" focusable="false" className={cn('block', className)}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BLUE_A} />
          <stop offset="1" stopColor={BLUE_B} />
        </linearGradient>
      </defs>
      <ellipse cx="100" cy="146" rx="56" ry="5" fill={BLUE_B} opacity="0.12" />
      <Art art={art} id={id} />
    </svg>
  );
}

type Props = {
  art: EmptyArt;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A link or button under the text. */
  action?: React.ReactNode;
  /** Draw without the glass panel, when the parent is already a panel. */
  bare?: boolean;
  size?: 'sm' | 'md';
  className?: string;
};

/** Illustration, title, optional description and action, centred; in a glass panel unless `bare`. */
export default function EmptyState({ art, title, description, action, bare = false, size = 'md', className }: Props) {
  return (
    <div className={cn('flex flex-col items-center text-center', !bare && 'ui-glass rounded-3xl px-6', size === 'sm' ? 'py-8' : 'py-14', className)}>
      <EmptyIllustration art={art} className={size === 'sm' ? 'w-28' : 'w-40'} />
      <p className={cn('mt-4 font-semibold tracking-[-0.01em] text-ink', size === 'sm' ? 'text-[15px]' : 'text-[17px]')}>{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-[14px] leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
