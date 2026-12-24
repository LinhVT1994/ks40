'use client';

import { useState, useTransition } from 'react';
import { CheckCircle2, Loader2, Mail, Newspaper } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { saveEmailPrefsAction, type EmailPrefs } from '@/features/notifications/actions/prefs';

function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span className="pr-4">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-sm leading-relaxed text-muted">{desc}</span>
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
        className={cn('relative inline-flex h-[30px] w-[50px] shrink-0 items-center rounded-full p-0.5 transition-colors', checked ? 'bg-[#34c759]' : 'bg-ink/15 dark:bg-white/15')}>
        <span className={cn('h-[26px] w-[26px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.2)] transition-transform', checked && 'translate-x-5')} />
      </button>
    </label>
  );
}

const DIGEST: { id: EmailPrefs['digest']; label: string }[] = [
  { id: 'DAILY', label: 'Mỗi ngày' },
  { id: 'WEEKLY', label: 'Mỗi tuần' },
  { id: 'OFF', label: 'Tắt' },
];

/** Which notifications also arrive by email. In-app notifications (the bell) always show. */
export default function SettingsNotifications({ initial }: { initial: EmailPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const set = (patch: Partial<EmailPrefs>) => { setPrefs(p => ({ ...p, ...patch })); setSaved(false); };

  const save = () => start(async () => {
    const res = await saveEmailPrefsAction(prefs);
    if (!res.success) { toast.error(res.error); return; }
    setSaved(true);
  });

  return (
    <div className="space-y-10">
      <section>
        <div className="mb-2 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary"><Mail className="h-[18px] w-[18px]" /></span>
          <div>
            <h3 className="text-[17px] font-semibold text-ink">Gửi qua email</h3>
            <p className="text-sm text-muted">Thông báo trong chuông luôn hiện; ở đây bạn chọn loại nào gửi qua email.</p>
          </div>
        </div>
        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          <Toggle label="Bình luận và trả lời" desc="Khi ai đó bình luận bài viết của bạn hoặc trả lời bình luận của bạn."
            checked={prefs.emailReplies} onChange={v => set({ emailReplies: v })} />
          <Toggle label="Đánh giá" desc="Khi bài viết, buổi tư vấn hoặc sản phẩm của bạn được đánh giá."
            checked={prefs.emailReviews} onChange={v => set({ emailReviews: v })} />
          <Toggle label="Lượt thích" desc="Khi ai đó thích bài viết của bạn. Có thể nhiều nếu bài được chú ý."
            checked={prefs.emailLikes} onChange={v => set({ emailLikes: v })} />
          <Toggle label="Tin từ Lenote" desc="Tính năng mới và thông báo chung từ Lenote."
            checked={prefs.emailNews} onChange={v => set({ emailNews: v })} />
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary"><Newspaper className="h-[18px] w-[18px]" /></span>
          <div>
            <h3 className="text-[17px] font-semibold text-ink">Email tóm tắt bài mới</h3>
            <p className="text-sm text-muted">Gộp bài mới từ những tác giả bạn theo dõi vào một email, thay vì mỗi bài một thư.</p>
          </div>
        </div>
        <div role="radiogroup" aria-label="Tần suất email tóm tắt" className="ui-segmented">
          {DIGEST.map(d => (
            <button key={d.id} type="button" role="radio" aria-checked={prefs.digest === d.id} className={prefs.digest === d.id ? 'is-active' : undefined}
              onClick={() => set({ digest: d.id })}>{d.label}</button>
          ))}
        </div>
      </section>

      <div className="flex items-center justify-end gap-3 border-t border-black/[0.06] pt-6 dark:border-white/[0.08]">
        {saved && <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4" /> Đã lưu</span>}
        <button type="button" onClick={save} disabled={pending} className="ui-pill ui-pill-primary disabled:opacity-50">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Lưu thay đổi
        </button>
      </div>
    </div>
  );
}
