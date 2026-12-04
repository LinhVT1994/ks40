'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';

/** A code block with a copy button. */
export default function CopyCode({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Không sao chép được, hãy chép thủ công');
    }
  };
  return (
    <div className="group relative rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03]">
      {label && <p className="px-4 pt-2.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</p>}
      <pre className="overflow-x-auto px-4 py-3 pr-12 text-[13px] leading-relaxed text-zinc-800 dark:text-slate-200"><code>{code}</code></pre>
      <button type="button" onClick={copy} aria-label="Sao chép"
        className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-white">
        {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
      </button>
    </div>
  );
}
