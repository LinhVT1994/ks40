/** A colour per bot, by its place in the team, so the same bot keeps its colour in the diagram, the list and the form. */
const PALETTE = [
  { bg: 'bg-sky-500', soft: 'bg-sky-500/10 text-sky-700 dark:text-sky-300', ring: 'ring-sky-500/30' },
  { bg: 'bg-violet-500', soft: 'bg-violet-500/10 text-violet-700 dark:text-violet-300', ring: 'ring-violet-500/30' },
  { bg: 'bg-amber-500', soft: 'bg-amber-500/10 text-amber-700 dark:text-amber-300', ring: 'ring-amber-500/30' },
  { bg: 'bg-emerald-500', soft: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300', ring: 'ring-emerald-500/30' },
  { bg: 'bg-rose-500', soft: 'bg-rose-500/10 text-rose-700 dark:text-rose-300', ring: 'ring-rose-500/30' },
  { bg: 'bg-cyan-500', soft: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300', ring: 'ring-cyan-500/30' },
  { bg: 'bg-fuchsia-500', soft: 'bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300', ring: 'ring-fuchsia-500/30' },
  { bg: 'bg-lime-600', soft: 'bg-lime-500/10 text-lime-700 dark:text-lime-300', ring: 'ring-lime-500/30' },
] as const;

export const botColor = (i: number) => PALETTE[i % PALETTE.length];

/** The same colours as hex, for gradients drawn in CSS. */
const HEX = ['#0ea5e9', '#8b5cf6', '#f59e0b', '#10b981', '#f43f5e', '#06b6d4', '#d946ef', '#65a30d'];
export const botHex = (i: number) => HEX[i % HEX.length];
