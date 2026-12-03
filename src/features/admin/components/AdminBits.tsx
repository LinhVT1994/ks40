import React from 'react';

/** Small pieces shared by the Studio tables, so every list reads the same way. */

export type Tone = 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'gray';

const DOT: Record<Tone, string> = {
  green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500',
  blue: 'bg-primary', violet: 'bg-violet-500', gray: 'bg-zinc-400',
};

const CHIP: Record<Tone, string> = {
  green: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-400',
  red: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  blue: 'bg-primary/10 text-primary',
  violet: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  gray: 'bg-ink/[0.06] text-ink/70',
};

/** Status as a coloured dot and plain text: "● Đã đăng". */
export function StatusDot({ tone, children, sub }: { tone: Tone; children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <span className="inline-flex flex-col items-start">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-ink">
        <span className={`h-[7px] w-[7px] shrink-0 rounded-full ${DOT[tone]}`} aria-hidden="true" />
        {children}
      </span>
      {sub && <span className="mt-0.5 pl-[13px] text-[11px] text-muted">{sub}</span>}
    </span>
  );
}

/** Soft rounded label: roles, capabilities, audiences. */
export function Chip({ tone = 'gray', icon: Icon, children }: { tone?: Tone; icon?: React.ElementType; children: React.ReactNode }) {
  return (
    <span className={`inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${CHIP[tone]}`}>
      {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {children}
    </span>
  );
}

/** Topic name with its colour as a dot. */
export function TopicLabel({ label, color }: { label?: string | null; color?: string | null }) {
  if (!label) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-ink">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color ?? '#86868b' }} aria-hidden="true" />
      <span className="truncate">{label}</span>
    </span>
  );
}

/** Row action button: quiet icon, tinted on hover. */
export function RowAction({ label, danger, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; danger?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} {...props}
      className={`flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors disabled:opacity-50 ${danger ? 'hover:bg-rose-500/10 hover:text-rose-500' : 'hover:bg-ink/[0.06] hover:text-ink'} ${className}`} />
  );
}
