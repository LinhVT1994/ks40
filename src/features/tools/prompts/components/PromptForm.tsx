'use client';

import { useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Braces, Check, ChevronDown, Eye, Lightbulb, List, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { ArticleStatus } from '@prisma/client';
import { PROMPT_LIMITS } from '../lib/limits';
import { promptFields, promptParts } from '../lib/variables';
import { TAG_LIMITS } from '../lib/tags';
import TagInput from './TagInput';
import { deletePromptAction, rejectPromptAction, savePromptAction } from '../actions/manage';

/*
 * Writing a prompt, for members (/tools/prompts/new, /tools/prompts/mine/[id]) and admins (/admin/prompts).
 * A page, not a dialog: the form is in numbered sections, with a live preview and tips beside it on wide screens.
 * A member saves a draft or sends it for review; an admin picks the status, or turns it down with a note.
 */

type Initial = {
  id: string; title: string; description: string; body: string; example: string | null; whyItWorks: string | null; taskId: string | null;
  tags: { tag: { name: string } }[];
  topicId: string | null; status: ArticleStatus; reviewNote: string | null;
  author?: { name: string | null } | null;
};

const STATUS_LABEL: Partial<Record<ArticleStatus, string>> = {
  DRAFT: 'Nháp', PENDING: 'Chờ duyệt', PUBLISHED: 'Đã đăng', REJECTED: 'Chưa duyệt',
};

const FIELD = 'block w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-[15px] text-zinc-800 outline-none transition placeholder:text-zinc-400 focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-white/10 dark:bg-white/5 dark:text-white';
const LABEL = 'mb-1.5 flex items-center justify-between gap-3 text-sm font-medium text-zinc-700 dark:text-slate-200';
const HINT = 'mt-1.5 text-[13px] text-zinc-500 dark:text-slate-400';
const NEW_VARIABLE = 'Tên chỗ trống';

const TIPS = [
  'Giao cho AI một vai rõ ràng: “Bạn là kế toán trưởng…”.',
  'Nói rõ kết quả mong muốn: độ dài, giọng văn, định dạng.',
  'Để chỗ người đọc tự điền trong {{ }}, đặt tên dễ hiểu.',
  'Thử prompt vài lần trước khi gửi, dán câu trả lời tốt nhất vào “Kết quả mẫu”.',
];

function Section({ step, title, hint, optional, children }: { step: number; title: string; hint?: string; optional?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-zinc-200/80 bg-white/80 p-5 shadow-sm sm:p-7 dark:border-white/10 dark:bg-white/[0.03]">
      <header className="mb-5 flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[13px] font-bold text-primary tabular-nums">{step}</span>
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[17px] font-semibold tracking-tight text-zinc-900 dark:text-white">
            {title}
            {optional && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-500 dark:bg-white/10 dark:text-slate-400">Không bắt buộc</span>}
          </h2>
          {hint && <p className="mt-0.5 text-sm text-zinc-500 dark:text-slate-400">{hint}</p>}
        </div>
      </header>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

export default function PromptForm({ initial, topics, tasks, admin = false, doneHref }: {
  initial?: Initial;
  topics: { id: string; label: string }[];
  tasks: { id: string; label: string }[];
  admin?: boolean;
  /** Where to go after saving or deleting. */
  doneHref?: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [example, setExample] = useState(initial?.example ?? '');
  const [topicId, setTopicId] = useState(initial?.topicId ?? '');
  const [taskId, setTaskId] = useState(initial?.taskId ?? '');
  const [tags, setTags] = useState<string[]>(initial?.tags.map(t => t.tag.name) ?? []);
  const [why, setWhy] = useState(initial?.whyItWorks ?? '');
  const [status, setStatus] = useState<ArticleStatus>(initial?.status ?? (admin ? 'PUBLISHED' : 'PENDING'));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fields = useMemo(() => promptFields(body), [body]);
  const parts = useMemo(() => promptParts(body), [body]);
  const count = (n: number, max: number) => <span className={`text-xs font-normal tabular-nums ${n > max * 0.9 ? 'text-amber-600' : 'text-zinc-400'}`}>{n}/{max}</span>;

  const topicLabel = topics.find(t => t.id === topicId)?.label;
  const taskLabel = tasks.find(t => t.id === taskId)?.label;
  const checklist = [
    { label: 'Tên prompt', done: !!title.trim() },
    { label: 'Mô tả ngắn', done: !!description.trim() },
    { label: 'Nội dung prompt', done: !!body.trim() },
  ];

  /** Puts {{Tên chỗ trống}} at the cursor and selects the name, so typing replaces it. */
  const insertVariable = () => {
    const el = bodyRef.current;
    const from = el?.selectionStart ?? body.length;
    const to = el?.selectionEnd ?? body.length;
    const name = body.slice(from, to).trim() || NEW_VARIABLE;
    const token = `{{${name}}}`;
    if (body.length - (to - from) + token.length > PROMPT_LIMITS.body) return;
    setBody(body.slice(0, from) + token + body.slice(to));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(from + 2, from + 2 + name.length);
    });
  };

  const save = (next: ArticleStatus) => start(async () => {
    setError(null);
    const res = await savePromptAction({ title, description, body, example, whyItWorks: why, taskId: taskId || null, tags, topicId: topicId || null, status: next }, initial?.id);
    if (!res.success) { setError(res.error); return; }
    if (!admin) toast.success(next === 'DRAFT' ? 'Đã lưu nháp.' : 'Cảm ơn bạn! Prompt đã được gửi và đang chờ duyệt.');
    if (doneHref) router.push(doneHref);
    router.refresh();
  });

  const reject = () => start(async () => {
    if (!initial) return;
    setError(null);
    const res = await rejectPromptAction(initial.id, note);
    if (!res.success) { setError(res.error); return; }
    if (doneHref) router.push(doneHref);
    router.refresh();
  });

  const remove = () => start(async () => {
    if (!initial) return;
    const res = await deletePromptAction(initial.id);
    if (!res.success) { setError(res.error ?? 'Không xoá được.'); return; }
    if (doneHref) router.push(doneHref);
    router.refresh();
  });

  const btn = 'inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm transition disabled:opacity-60';

  return (
    <form onSubmit={e => { e.preventDefault(); save(admin ? status : 'PENDING'); }}
      className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {initial?.status === 'REJECTED' && initial.reviewNote && (
          <div className="flex gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div><p className="font-semibold">Chưa được duyệt</p><p className="mt-0.5 whitespace-pre-line">{initial.reviewNote}</p></div>
          </div>
        )}
        {!admin && initial?.status === 'PUBLISHED' && (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
            Prompt này đang hiện trong thư viện. Sửa xong và gửi lại, prompt sẽ tạm ẩn cho tới khi admin duyệt.
          </p>
        )}

        <Section step={1} title="Giới thiệu" hint="Người đọc thấy phần này đầu tiên trong thư viện.">
          <label className="block">
            <span className={LABEL}>Tên prompt {count(title.length, PROMPT_LIMITS.title)}</span>
            <input value={title} onChange={e => setTitle(e.target.value)} maxLength={PROMPT_LIMITS.title} required autoFocus={!initial}
              placeholder="Ví dụ: Viết email xin nghỉ phép" className={FIELD} />
          </label>
          <label className="block">
            <span className={LABEL}>Mô tả ngắn {count(description.length, PROMPT_LIMITS.description)}</span>
            <input value={description} onChange={e => setDescription(e.target.value)} maxLength={PROMPT_LIMITS.description} required
              placeholder="Prompt này giúp làm gì, cho ai" className={FIELD} />
          </label>
        </Section>

        <Section step={2} title="Nội dung prompt" hint="Phần người đọc sẽ copy hoặc mở thẳng trong Claude, ChatGPT.">
          <div>
            <div className={LABEL}>
              <label htmlFor="prompt-body">Prompt</label>
              <span className="flex items-center gap-3">
                {count(body.length, PROMPT_LIMITS.body)}
                <button type="button" onClick={insertVariable}
                  className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 px-2 py-1 text-xs font-medium text-primary transition hover:bg-primary/10">
                  <Braces className="h-3.5 w-3.5" />Chèn chỗ trống
                </button>
              </span>
            </div>
            <textarea id="prompt-body" ref={bodyRef} value={body} onChange={e => setBody(e.target.value)} maxLength={PROMPT_LIMITS.body} required rows={14}
              placeholder={'Bạn là chuyên gia {{Lĩnh vực}}. Hãy giúp tôi...'}
              className={`${FIELD} min-h-[280px] resize-y font-mono !text-[13.5px] leading-relaxed`} />
            {fields.length > 0 && (
              <div className={`${HINT} flex flex-wrap items-center gap-1.5`}>
                Người đọc sẽ điền:
                {fields.map(f => (
                  <span key={f.name} title={f.options ? `Chọn: ${f.options.join(', ')}` : f.hint ? `Gợi ý: ${f.hint}` : undefined}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {f.options && <List className="h-3 w-3" />}{f.name}
                    {f.options && <span className="font-normal opacity-70">({f.options.length})</span>}
                  </span>
                ))}
              </div>
            )}
            <details className="group mt-3 rounded-xl bg-zinc-50 px-3.5 py-2.5 text-[13px] text-zinc-600 dark:bg-white/[0.04] dark:text-slate-300">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium [&::-webkit-details-marker]:hidden">
                <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />Cách tạo chỗ cho người đọc điền
              </summary>
              <ul className="mt-2 space-y-1.5 leading-relaxed">
                <li><code className="rounded bg-white px-1 dark:bg-white/10">{'{{Tên công ty}}'}</code> ô gõ chữ, nhãn là “Tên công ty”.</li>
                <li><code className="rounded bg-white px-1 dark:bg-white/10">{'{{Giọng văn: lịch sự | thân mật | trang trọng}}'}</code> ô chọn một trong các lựa chọn.</li>
                <li><code className="rounded bg-white px-1 dark:bg-white/10">{'{{Lý do ? ví dụ: việc gia đình}}'}</code> ô gõ chữ, có chữ gợi ý mờ.</li>
                <li>Cùng một tên dùng nhiều lần chỉ cần điền một lần. Bôi đen một chữ rồi bấm “Chèn chỗ trống” cũng được.</li>
              </ul>
            </details>
          </div>
        </Section>

        <Section step={3} title="Phân loại" hint="Giúp người đọc tìm thấy prompt khi lọc thư viện.">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>Lĩnh vực</span>
              <select value={topicId} onChange={e => setTopicId(e.target.value)} className={FIELD}>
                <option value="">Không chọn</option>
                {topics.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={LABEL}>Loại công việc</span>
              <select value={taskId} onChange={e => setTaskId(e.target.value)} className={FIELD}>
                <option value="">Không chọn</option>
                {tasks.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          </div>
          <div>
            <span className={LABEL}>Tags <span className="text-xs font-normal text-zinc-400">tối đa {TAG_LIMITS.count}, Enter để thêm</span></span>
            <TagInput value={tags} onChange={setTags} />
          </div>
        </Section>

        <Section step={4} title="Giúp người đọc hiểu hơn" optional hint="Prompt có giải thích và kết quả mẫu được duyệt nhanh hơn, người đọc cũng học được cách viết.">
          <label className="block">
            <span className={LABEL}>Vì sao prompt này hiệu quả {count(why.length, PROMPT_LIMITS.whyItWorks)}</span>
            <textarea value={why} onChange={e => setWhy(e.target.value)} maxLength={PROMPT_LIMITS.whyItWorks} rows={3}
              placeholder="Ví dụ: giao vai trò rõ ràng, nói rõ kết quả mong muốn, yêu cầu tự kiểm tra lại..." className={FIELD} />
          </label>
          <label className="block">
            <span className={LABEL}>Kết quả mẫu <span className="text-xs font-normal text-zinc-400">hỗ trợ Markdown</span></span>
            <textarea value={example} onChange={e => setExample(e.target.value)} maxLength={PROMPT_LIMITS.example} rows={6}
              placeholder="Dán một câu trả lời tốt mà AI đã đưa ra với prompt này" className={FIELD} />
          </label>
        </Section>

        {admin && (
          <Section step={5} title="Trạng thái">
            <select value={status} onChange={e => setStatus(e.target.value as ArticleStatus)} className={FIELD} aria-label="Trạng thái">
              {(['PUBLISHED', 'PENDING', 'DRAFT'] as ArticleStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              {initial?.status === 'REJECTED' && <option value="REJECTED">{STATUS_LABEL.REJECTED}</option>}
            </select>
          </Section>
        )}

        {error && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}

        <div className="sticky bottom-3 z-10 flex flex-row-reverse flex-wrap items-center gap-2 rounded-2xl border border-zinc-200/80 bg-white/90 p-3 shadow-lg shadow-zinc-900/5 backdrop-blur dark:border-white/10 dark:bg-slate-900/90">
          {admin ? (
            <button type="submit" disabled={pending} className={`${btn} bg-brand font-bold text-white hover:bg-brand/90`}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}Lưu
            </button>
          ) : (
            <>
              <button type="submit" disabled={pending} className={`${btn} bg-brand font-bold text-white hover:bg-brand/90`}>
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}Gửi duyệt
              </button>
              <button type="button" disabled={pending} onClick={() => save('DRAFT')}
                className={`${btn} border border-zinc-300 font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5`}>
                Lưu nháp
              </button>
            </>
          )}
          {initial && (
            confirmDelete ? (
              <span className="mr-auto flex items-center gap-2 px-2 text-sm">
                Xoá prompt này?
                <button type="button" onClick={remove} disabled={pending} className="font-semibold text-rose-600 hover:underline">Xoá</button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="text-zinc-500 hover:underline">Thôi</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="mr-auto inline-flex items-center gap-1.5 px-2 text-sm text-zinc-500 hover:text-rose-600">
                <Trash2 className="h-4 w-4" />Xoá
              </button>
            )
          )}
          {!initial && !admin && <p className="mr-auto hidden px-2 text-xs text-zinc-500 sm:block">Admin duyệt rồi đăng lên thư viện, kèm tên bạn.</p>}
        </div>

        {admin && initial && initial.status !== 'REJECTED' && (
          <div className="space-y-3 rounded-3xl border border-rose-200/70 p-5 sm:p-7 dark:border-rose-500/20">
            <p className="text-sm font-semibold text-zinc-800 dark:text-white">Từ chối{initial.author?.name ? ` prompt của ${initial.author.name}` : ''}</p>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={500}
              placeholder="Lý do và gợi ý sửa, người viết sẽ thấy ghi chú này" className={FIELD} />
            <button type="button" onClick={reject} disabled={pending || !note.trim()}
              className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-50">
              Từ chối và báo cho người viết
            </button>
          </div>
        )}
      </div>

      {/* Preview and tips, beside the form on wide screens. */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-5">
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500"><Eye className="h-3.5 w-3.5" />Xem trước</p>
            <div className="rounded-3xl border border-zinc-200/80 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
              {taskLabel && <p className="mb-2 text-xs font-medium uppercase tracking-wider text-primary">{taskLabel}</p>}
              <p className={`line-clamp-2 text-[17px] font-semibold leading-tight tracking-tight ${title ? 'text-zinc-900 dark:text-white' : 'text-zinc-300 dark:text-slate-600'}`}>
                {title || 'Tên prompt'}
              </p>
              <p className={`mt-2 line-clamp-3 text-sm leading-snug ${description ? 'text-zinc-500 dark:text-slate-400' : 'text-zinc-300 dark:text-slate-600'}`}>
                {description || 'Mô tả ngắn hiện ở đây.'}
              </p>
              {tags.length > 0 && <p className="mt-3 flex flex-wrap gap-x-2 text-xs text-zinc-500">{tags.slice(0, 4).map(t => <span key={t}>#{t}</span>)}</p>}
              {topicLabel && <p className="mt-3"><span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-600 dark:bg-white/10 dark:text-slate-300">{topicLabel}</span></p>}
              {body.trim() && (
                <pre className="mt-4 max-h-56 overflow-hidden whitespace-pre-wrap break-words rounded-2xl bg-zinc-50 p-3.5 font-mono text-[12px] leading-relaxed text-zinc-700 [mask-image:linear-gradient(to_bottom,black_75%,transparent)] dark:bg-black/20 dark:text-slate-300">
                  {parts.map((p, i) => p.variable
                    ? <mark key={i} className="rounded bg-primary/15 px-1 text-primary">{p.variable}</mark>
                    : <span key={i}>{p.text}</span>)}
                </pre>
              )}
            </div>
          </div>

          <ul className="space-y-1.5 rounded-2xl border border-zinc-200/80 p-4 text-sm dark:border-white/10">
            {checklist.map(c => (
              <li key={c.label} className={`flex items-center gap-2 ${c.done ? 'text-zinc-700 dark:text-slate-200' : 'text-zinc-400'}`}>
                <span className={`flex h-4 w-4 items-center justify-center rounded-full ${c.done ? 'bg-emerald-500 text-white' : 'border border-zinc-300 dark:border-white/20'}`}>
                  {c.done && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                {c.label}
              </li>
            ))}
          </ul>

          {!admin && (
            <div className="rounded-2xl bg-amber-50/70 p-4 dark:bg-amber-500/[0.07]">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900 dark:text-amber-200"><Lightbulb className="h-4 w-4" />Mẹo viết prompt tốt</p>
              <ul className="list-disc space-y-1.5 pl-4 text-[13px] leading-snug text-amber-900/80 dark:text-amber-100/70">
                {TIPS.map(t => <li key={t}>{t}</li>)}
              </ul>
            </div>
          )}
        </div>
      </aside>
    </form>
  );
}
