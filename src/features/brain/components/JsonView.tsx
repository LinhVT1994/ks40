import { cn } from '@/lib/utils';

const FOLD_LINES = 14;

/** A JSON value, pretty-printed; long ones start folded. */
export default function JsonView({ value, className }: { value: unknown; className?: string }) {
  const text = JSON.stringify(value, null, 2) ?? 'null';
  const lines = text.split('\n').length;
  const pre = (
    <pre className={cn('overflow-x-auto rounded-xl bg-zinc-950/[0.03] dark:bg-white/[0.04] border border-line px-3.5 py-3 text-[12.5px] leading-relaxed font-mono text-zinc-700 dark:text-slate-300 whitespace-pre', className)}>
      {text}
    </pre>
  );
  if (lines <= FOLD_LINES) return pre;
  return (
    <details className="group">
      <summary className="cursor-pointer select-none text-xs font-medium text-primary hover:underline list-none">
        <span className="group-open:hidden">Xem JSON ({lines} dòng)</span>
        <span className="hidden group-open:inline">Thu gọn</span>
      </summary>
      <div className="mt-2">{pre}</div>
    </details>
  );
}
