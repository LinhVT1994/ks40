'use client';

import { FileText, LayoutTemplate, Sigma } from 'lucide-react';
import type { BookFormat } from '@prisma/client';

/** How a whole book is written: every chapter of it the same way, so the book reads as one. */
export const BOOK_FORMATS: { id: BookFormat; label: string; hint: string; icon: typeof FileText }[] = [
  { id: 'MARKDOWN', label: 'Markdown', hint: 'Viết như bài viết; chữ tự xuống dòng theo màn hình.', icon: FileText },
  { id: 'DESIGN', label: 'Thiết kế giao diện', hint: 'Kéo thả từng trang trong Studio: màu, ảnh, sơ đồ, công thức.', icon: LayoutTemplate },
  { id: 'LATEX', label: 'LaTeX', hint: 'Viết mã LaTeX; trang hiện y hệt bản dịch LaTeX (công thức, TikZ).', icon: Sigma },
];

export default function BookFormatPicker({ value, onChange, changing }: { value: BookFormat; onChange: (v: BookFormat) => void; changing?: boolean }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {BOOK_FORMATS.map(f => {
          const Icon = f.icon;
          const on = value === f.id;
          return (
            <button key={f.id} type="button" onClick={() => onChange(f.id)}
              className={`rounded-xl border p-4 text-left transition-colors ${on
                ? 'border-primary bg-primary/5 ring-1 ring-primary'
                : 'border-zinc-300 bg-white hover:border-primary/50 dark:border-white/10 dark:bg-white/5'}`}>
              <span className={`flex items-center gap-2 text-sm font-bold ${on ? 'text-primary' : 'text-zinc-800 dark:text-white'}`}><Icon className="h-4 w-4" />{f.label}</span>
              <span className="mt-1 block text-xs leading-snug text-zinc-500">{f.hint}</span>
            </button>
          );
        })}
      </div>
      {changing && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          Đổi kiểu viết: các chương đã viết vẫn hiện như cũ cho tới khi bạn mở và viết lại chúng theo kiểu mới.
        </p>
      )}
    </div>
  );
}
