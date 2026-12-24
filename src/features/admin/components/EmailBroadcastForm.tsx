'use client';

import React, { useEffect, useRef, useState, useTransition } from 'react';
import { AlertCircle, Bold, CheckCheck, Heading2, Image as ImageIcon, Link2, List, Loader2, Search, Send, User, Users, X } from 'lucide-react';
import { countBroadcastAction, previewBroadcastAction, sendBroadcastAction, testBroadcastAction } from '@/features/admin/actions/email-broadcast';
import { EMAIL_VARIABLES, unknownVariables } from '@/features/notifications/lib/personalize';
import { uploadImage } from '@/lib/compress-image';
import { cn } from '@/lib/utils';

type UserOption = { id: string; name: string; email: string };
type Note = { ok: boolean; text: string };

const EMPTY = { subject: '', content: '', ctaLabel: '', ctaUrl: '' };
const field = 'ui-control';
const label = 'mb-2 block text-sm font-semibold text-zinc-700 dark:text-slate-300';

/** Writes one email and sends it to every member, or to the ones chosen, with the real email shown beside it. */
export default function EmailBroadcastForm({ users, initial, onSent }: {
  users: UserOption[];
  /** An earlier email to start from. */
  initial?: typeof EMPTY | null;
  onSent: () => void;
}) {
  const [mail, setMail] = useState(initial ?? EMPTY);
  const [everyone, setEveryone] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [uploading, setUploading] = useState(false);
  /** The link being added: its address, and whether it shows as a card with the page's picture or as words. */
  const [link, setLink] = useState<{ url: string; card: boolean } | null>(null);
  const [testing, startTest] = useTransition();
  const [sending, startSend] = useTransition();
  const text = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const subject = useRef<HTMLInputElement>(null);
  /** Where a variable goes: the subject or the text, whichever was typed in last. */
  const [into, setInto] = useState<'subject' | 'content'>('content');

  // Any change takes back the "are you sure": it was asked about another email.
  const touched = () => { setConfirming(false); setNote(null); };
  const set = (patch: Partial<typeof EMPTY>) => { touched(); setMail(m => ({ ...m, ...patch })); };
  const choose = (ids: string[]) => { touched(); setChosen(ids); };

  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      const html = await previewBroadcastAction(mail).catch(() => '');
      if (!stale) setPreview(html);
    }, 350);
    return () => { stale = true; clearTimeout(t); };
  }, [mail]);

  useEffect(() => {
    let stale = false;
    countBroadcastAction(everyone ? { all: true } : { userIds: chosen }).catch(() => null).then(n => { if (!stale) setCount(n); });
    return () => { stale = true; };
  }, [everyone, chosen]);

  /** Puts Markdown around the selection, or at the start of its line, and leaves the text selected. */
  const mark = (before: string, after: string, sample: string, atLine = false) => {
    const ta = text.current;
    if (!ta) return;
    const { selectionStart: a, selectionEnd: b, value } = ta;
    const from = atLine ? value.lastIndexOf('\n', a - 1) + 1 : a;
    const inner = value.slice(from, b) || sample;
    set({ content: value.slice(0, from) + before + inner + after + value.slice(b) });
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(from + before.length, from + before.length + inner.length); });
  };

  const addVariable = (key: string) => {
    const el = into === 'subject' ? subject.current : text.current;
    if (!el) return;
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    const at = a + key.length + 2;
    set({ [into]: `${el.value.slice(0, a)}{${key}}${el.value.slice(b)}` });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(at, at); });
  };

  // Selected words are there to carry the link; otherwise the page's card is what is wanted.
  const openLink = () => {
    const ta = text.current;
    setLink(link ? null : { url: '', card: !ta || ta.selectionStart === ta.selectionEnd });
  };

  const addLink = () => {
    const ta = text.current;
    const typed = link?.url.trim();
    if (!ta || !link || !typed || /\s/.test(typed)) return;
    const url = /^(https?:\/\/|\/)/i.test(typed) ? typed : `https://${typed}`;
    if (link.card) {
      // Alone on its line: that is what makes it a card.
      const before = ta.value.slice(0, ta.selectionEnd).trimEnd(), after = ta.value.slice(ta.selectionEnd).trimStart();
      const head = `${before ? `${before}\n\n` : ''}${url}\n\n`;
      set({ content: head + after });
      requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(head.length, head.length); });
    } else mark('[', `](${url})`, 'chữ có link');
    setLink(null);
  };

  const addImage = async (file: File | undefined) => {
    if (picker.current) picker.current.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file, 1200, 1600);
      touched();
      const at = text.current?.selectionEnd ?? 0;
      setMail(m => ({ ...m, content: `${m.content.slice(0, at).trimEnd()}\n\n![](${url})\n\n${m.content.slice(at).trimStart()}`.trimStart() }));
    } catch (err) {
      setNote({ ok: false, text: err instanceof Error ? err.message : 'Không tải được ảnh lên.' });
    } finally {
      setUploading(false);
    }
  };

  const test = () => startTest(async () => {
    const r = await testBroadcastAction(mail).catch(() => null);
    setNote(r?.success ? { ok: true, text: `Đã gửi thử tới ${r.to}.` } : { ok: false, text: r?.error ?? 'Không gửi được email thử.' });
  });

  const send = () => {
    // An email cannot be taken back: ask once more, with the number of people.
    if (!confirming) { setNote(null); setConfirming(true); return; }
    setConfirming(false);
    startSend(async () => {
      const r = await sendBroadcastAction(mail, everyone ? { all: true } : { userIds: chosen }).catch(() => null);
      if (!r?.success) { setNote({ ok: false, text: r?.error ?? 'Có lỗi khi gửi. Một số email có thể đã đi, bạn kiểm tra trước khi gửi lại.' }); return; }
      setNote({ ok: !r.failed, text: `Đã gửi ${r.sent} email.${r.failed ? ` ${r.failed} email không gửi được.` : ''}` });
      onSent();
      if (r.sent) { setMail(EMPTY); setChosen([]); }
    });
  };

  const busy = testing || sending || uploading;
  const unknown = unknownVariables(mail.subject, mail.content, mail.ctaLabel);
  const written = !!mail.subject.trim() && !!mail.content.trim();
  const needle = q.trim().toLowerCase();
  const found = needle ? users.filter(u => !chosen.includes(u.id) && `${u.name} ${u.email}`.toLowerCase().includes(needle)).slice(0, 6) : [];
  const tools = [
    { icon: Bold, name: 'Đậm', run: () => mark('**', '**', 'chữ đậm') },
    { icon: Heading2, name: 'Tiêu đề', run: () => mark('# ', '', 'Tiêu đề', true) },
    { icon: List, name: 'Danh sách', run: () => mark('- ', '', 'Mục', true) },
  ];

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="space-y-5 rounded-2xl border border-zinc-300 bg-white p-6 dark:border-white/10 dark:bg-white/[0.02]">
        <div>
          <span className={label}>Người nhận</span>
          <div className="flex flex-wrap gap-2">
            {([[true, 'Tất cả thành viên', Users], [false, 'Chọn người', User]] as const).map(([all, name, Icon]) => (
              <button key={name} type="button" aria-pressed={everyone === all} onClick={() => { touched(); setEveryone(all); }}
                className={`ui-chip ${everyone === all ? 'is-active' : ''}`}>
                <Icon className="h-4 w-4" /> {name}
              </button>
            ))}
          </div>
          {!everyone && (
            <div className="mt-3">
              {chosen.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {users.filter(u => chosen.includes(u.id)).map(u => (
                    <span key={u.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pl-3 pr-1.5 text-xs font-semibold text-primary">
                      {u.name}
                      <button type="button" aria-label={`Bỏ ${u.name}`} onClick={() => choose(chosen.filter(id => id !== u.id))} className="rounded-full p-0.5 hover:bg-primary/20"><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input value={q} onChange={e => setQ(e.target.value)} aria-label="Tìm người nhận" placeholder="Tìm theo tên hoặc email" className={cn(field, 'ui-control-search')} />
              </div>
              {needle && (
                <div className="mt-1.5 overflow-hidden rounded-xl border border-zinc-200 dark:border-white/10">
                  {found.map(u => (
                    <button key={u.id} type="button" onClick={() => { choose([...chosen, u.id]); setQ(''); }} className="block w-full px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-white/5">
                      <span className="block truncate text-sm font-semibold text-zinc-800 dark:text-white">{u.name}</span>
                      <span className="block truncate text-xs text-zinc-500">{u.email}</span>
                    </button>
                  ))}
                  {!found.length && <p className="px-4 py-3 text-sm text-zinc-500">Không tìm thấy ai.</p>}
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="mail-subject" className={label}>Tiêu đề</label>
          <input id="mail-subject" ref={subject} onFocus={() => setInto('subject')} value={mail.subject} maxLength={150} onChange={e => set({ subject: e.target.value })} placeholder="Ví dụ: Lenote có cửa hàng sản phẩm" className={field} />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <label htmlFor="mail-content" className={cn(label, 'mb-0')}>Nội dung</label>
            <div className="flex gap-0.5">
              {tools.map(({ icon: Icon, name, run }) => (
                <button key={name} type="button" title={name} aria-label={name} onClick={run} className="ui-icon-btn"><Icon className="h-4 w-4" /></button>
              ))}
              <button type="button" title="Thêm link" aria-label="Thêm link" aria-expanded={!!link} onClick={openLink} className={`ui-icon-btn ${link ? 'is-active' : ''}`}><Link2 className="h-4 w-4" /></button>
              <button type="button" title="Ảnh" aria-label="Thêm ảnh" disabled={uploading} onClick={() => picker.current?.click()} className="ui-icon-btn">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
              </button>
              <input ref={picker} type="file" accept="image/*" hidden onChange={e => addImage(e.target.files?.[0])} />
            </div>
          </div>
          {link && (
            <div className="mb-2 space-y-2.5 rounded-xl bg-zinc-100 p-3 dark:bg-white/5">
              <div className="flex gap-2">
                <input autoFocus value={link.url} onChange={e => setLink({ ...link, url: e.target.value })} aria-label="Địa chỉ link" placeholder="Dán link, hoặc /shop/ten-san-pham"
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } if (e.key === 'Escape') { setLink(null); text.current?.focus(); } }} className={cn(field, 'flex-1')} />
                <button type="button" onClick={addLink} disabled={!link.url.trim() || /\s/.test(link.url.trim())} className="ui-btn ui-btn-primary">Thêm</button>
              </div>
              <div className="flex flex-wrap gap-2">
                {([[true, 'Thẻ có ảnh và tiêu đề'], [false, 'Chỉ chữ']] as const).map(([card, name]) => (
                  <button key={name} type="button" aria-pressed={link.card === card} onClick={() => setLink({ ...link, card })} className={`ui-chip ${link.card === card ? 'is-active' : ''}`}>{name}</button>
                ))}
              </div>
            </div>
          )}
          <textarea id="mail-content" ref={text} onFocus={() => setInto('content')} rows={12} value={mail.content} onChange={e => set({ content: e.target.value })} placeholder="Viết nội dung email, dùng được Markdown" aria-describedby="mail-content-hint" className={cn(field, 'resize-y leading-relaxed')} />
          <p id="mail-content-hint" className="mt-2 text-xs text-zinc-500">Link nằm riêng một dòng sẽ hiện thành thẻ có ảnh và tiêu đề trong email. Trang nào không đọc được thì vẫn là link thường.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span>Chèn vào {into === 'subject' ? 'tiêu đề' : 'nội dung'}:</span>
            {EMAIL_VARIABLES.map(v => (
              // The field keeps its cursor: the press does not take the focus.
              <button key={v.key} type="button" title={v.about} onMouseDown={e => e.preventDefault()} onClick={() => addVariable(v.key)} className="ui-chip">{v.label} <code>{`{${v.key}}`}</code></button>
            ))}
          </div>
          {unknown.length > 0 && <p role="status" className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-400">Không có biến {unknown.join(', ')}: người nhận sẽ thấy nguyên chữ này.</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="mail-cta-url" className={label}>Link của nút <span className="font-normal text-zinc-500">(không bắt buộc)</span></label>
            <input id="mail-cta-url" value={mail.ctaUrl} onChange={e => set({ ctaUrl: e.target.value })} placeholder="/shop" className={field} />
          </div>
          <div>
            <label htmlFor="mail-cta-label" className={label}>Chữ trên nút</label>
            <input id="mail-cta-label" value={mail.ctaLabel} maxLength={40} disabled={!mail.ctaUrl.trim()} onChange={e => set({ ctaLabel: e.target.value })} placeholder="Xem chi tiết" className={field} />
          </div>
        </div>

        {note && (
          <p role="status" className={cn('flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium', note.ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 text-rose-700 dark:text-rose-300')}>
            {note.ok ? <CheckCheck className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}{note.text}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-white/5">
          <p className="text-sm text-zinc-500">{count === null ? 'Chưa đếm được người nhận' : `${count} người nhận`}</p>
          <div className="flex flex-wrap items-center gap-2">
            {confirming
              ? <button type="button" onClick={() => setConfirming(false)} className="ui-btn ui-btn-ghost">Hủy</button>
              : <button type="button" onClick={test} disabled={!written || busy} className="ui-btn ui-btn-ghost">{testing && <Loader2 className="h-4 w-4 animate-spin" />} Gửi thử cho tôi</button>}
            <button type="button" onClick={send} disabled={!written || !count || busy} className="ui-btn ui-btn-primary">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sending ? 'Đang gửi…' : confirming ? `Xác nhận gửi ${count} email` : 'Gửi email'}
            </button>
          </div>
        </div>
      </div>

      <section aria-label="Xem trước email" className="overflow-hidden rounded-2xl border border-zinc-300 bg-white dark:border-white/10 dark:bg-white/[0.02] xl:sticky xl:top-6">
        <div className="border-b border-zinc-200 px-5 py-3.5 dark:border-white/5">
          <p className="truncate text-sm font-semibold text-zinc-800 dark:text-white">{mail.subject.trim() || 'Tiêu đề email'}</p>
          <p className="mt-0.5 text-xs text-zinc-500">Từ Lenote &lt;no-reply@lenote.dev&gt; · xem thử với tên của bạn</p>
        </div>
        {preview
          ? <iframe title="Xem trước email" srcDoc={preview} sandbox="" className="block h-[680px] w-full bg-[#f5f5f7]" />
          : <p className="grid h-40 place-items-center text-sm text-zinc-500">{preview === '' ? 'Không tải được bản xem trước.' : 'Đang tạo bản xem trước…'}</p>}
      </section>
    </div>
  );
}
