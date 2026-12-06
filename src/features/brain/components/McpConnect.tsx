'use client';

import { useState } from 'react';
import { Check, Copy, Plug } from 'lucide-react';
import { toast } from 'sonner';

/** "Kết nối AI": opens the Brain MCP server's address, to copy into an AI client, and where the setup steps are. */
export function McpConnect({ endpoint, docs }: { endpoint: string; docs: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(endpoint).then(
    () => { setCopied(true); setTimeout(() => setCopied(false), 1500); },
    () => toast.error('Không chép được, hãy chép thủ công'),
  );
  return (
    <details className="group relative">
      <summary className="ui-pill ui-pill-glass h-10 cursor-pointer list-none gap-1.5 px-4 text-sm [&::-webkit-details-marker]:hidden">
        <Plug className="h-4 w-4 text-primary" /> Kết nối AI
      </summary>
      <div className="ui-panel absolute right-0 top-12 z-30 w-80 px-3.5 py-3 text-xs leading-relaxed text-zinc-500">
      <p className="flex items-center gap-1.5 font-medium text-zinc-700 dark:text-slate-200"><Plug className="h-3.5 w-3.5 text-primary" /> Kết nối AI qua MCP</p>
      <p className="mt-1">Claude, Cursor… đọc và ghi memory, đi cây quyết định. Đăng nhập bằng tài khoản Lenote hoặc API key.</p>
      <div className="mt-2 flex items-center gap-1 rounded-lg bg-zinc-500/10 py-1 pl-2 pr-1">
        <code className="min-w-0 flex-1 truncate text-[11px] text-zinc-700 dark:text-slate-200" title={endpoint}>{endpoint}</code>
        <button type="button" onClick={copy} aria-label="Chép địa chỉ MCP" title="Chép địa chỉ"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-white hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      <a href={docs} target="_blank" rel="noopener" className="mt-2 inline-block text-primary hover:underline">Cách kết nối →</a>
      </div>
    </details>
  );
}
