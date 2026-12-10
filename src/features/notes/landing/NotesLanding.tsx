import Link from 'next/link';
import NotesLogo from '../NotesLogo';
import { PAPER, type PageNoteColor } from '../lib';
import ShowBoard from './ShowBoard';
import StylePicker from './StylePicker';
import { NOTE_STYLES } from '../styleList';
import { NOTES_FAQ, NOTES_PRICES } from './content';

/*
 * Sổ note's landing page, what a visitor finds on notes.lenote.dev: what it is, what it does, what it costs.
 * The words people search for ("ghi chú online", "sticky note", "bảng kanban", "lịch") are in its headings.
 */

export type LandingLinks = { start: string; board: string; premium: string; login: string; site: string; signedIn: boolean };

function Paper({ color, tilt = 0, className = '', children }: { color: PageNoteColor; tilt?: number; className?: string; children: React.ReactNode }) {
  const p = PAPER[color];
  return (
    <div className={`note-paper note-tilt relative px-6 pb-6 pt-7 shadow-[0_18px_32px_-20px_rgb(0_0_0/0.5),0_2px_5px_-2px_rgb(0_0_0/0.1)] ${className}`}
      style={{ ['--paper' as string]: p.bg, ['--tape' as string]: p.tape, ['--tilt' as string]: `${tilt}deg`, ['--tape-tilt' as string]: `${-tilt * 2}deg`, color: p.ink }}>
      <span className="note-tape" aria-hidden />
      {children}
    </div>
  );
}

const FEATURES: { color: PageNoteColor; tilt: number; icon: string; title: string; text: string }[] = [
  { color: 'yellow', tilt: -2, icon: '📌', title: 'Bảng dán note tự do', text: 'Dán sticky note lên một bảng chấm bi, kéo đi đâu tuỳ thích, nối các note bằng sợi chỉ để thấy ý nào dẫn tới ý nào.' },
  { color: 'pink', tilt: 1.5, icon: '🎨', title: 'Trang trí, vẽ ngay trên bảng', text: 'Bút màu, hình khối, mũi tên, chữ viết tay. Khoanh vùng, gạch chân, vẽ sơ đồ ngay cạnh note của bạn.' },
  { color: 'blue', tilt: -1, icon: '🗂️', title: 'Bảng Kanban & lịch', text: 'Bảng trạng thái "Cần làm · Đang làm · Xong" để theo dõi việc, và bảng lịch để ghim note vào đúng ngày.' },
  { color: 'green', tilt: 2, icon: '🖍️', title: 'Ghi chú & highlight khi đọc', text: 'Đọc bài trên Lenote, bôi đậm câu hay, viết ghi chú bên lề. Mọi thứ tự gom về một cuốn sổ, tìm lại trong một giây.' },
  { color: 'purple', tilt: -1.5, icon: '✨', title: 'Note dán trên mọi trang', text: 'Bấm ⌘⇧M để dán một note lên bất kỳ trang nào của Lenote, như dán giấy nhớ lên trang sách.' },
  { color: 'yellow', tilt: 1, icon: '🕶️', title: 'Dùng ngay, không cần tài khoản', text: 'Mở là dùng: note nằm trong trình duyệt của bạn. Đăng nhập lúc nào cũng được, note cũ chuyển vào tài khoản.' },
];

const STEPS = [
  ['1', 'Mở bảng dán', 'Không cần đăng ký. Bảng đã có sẵn vài note mẫu để bạn thử.'],
  ['2', 'Dán, kéo, trang trí', 'Thêm note, đổi màu, nối chỉ, vẽ thêm bằng bút màu.'],
  ['3', 'Đăng nhập để giữ lâu', 'Một tài khoản Lenote, note theo bạn sang mọi máy.'],
] as const;

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

export default function NotesLanding({ links }: { links: LandingLinks }) {
  const startLabel = links.signedIn ? 'Mở Sổ note của bạn' : 'Dùng thử miễn phí';
  return (
    <main className="notes-app relative min-h-[100dvh] overflow-x-hidden bg-canvas font-sans text-ink">
      <header className="mx-auto flex max-w-[1180px] items-center justify-between gap-4 px-5 py-5 lg:px-10">
        <Link href={links.start} className="inline-flex items-center gap-2.5" aria-label="Sổ note, trang chủ">
          <NotesLogo size={32} />
          <span className="flex items-baseline gap-1.5">
            <span className="ui-wordmark !p-0">Lenote<span>.dev</span></span>
            <span className="note-hand hidden text-[20px] text-muted min-[420px]:inline">Sổ note</span>
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-[14px]" aria-label="Trang Sổ note">
          <a href="#phong-cach" className="hidden rounded-full px-3 py-1.5 text-muted hover:text-ink lg:inline">Phong cách</a>
          <a href="#tinh-nang" className="hidden rounded-full px-3 py-1.5 text-muted hover:text-ink sm:inline">Tính năng</a>
          <a href="#bang-gia" className="hidden rounded-full px-3 py-1.5 text-muted hover:text-ink sm:inline">Bảng giá</a>
          <a href="#hoi-dap" className="hidden rounded-full px-3 py-1.5 text-muted hover:text-ink md:inline">Hỏi đáp</a>
          {!links.signedIn && <a href={links.login} className="hidden whitespace-nowrap rounded-full px-3 py-1.5 font-medium min-[420px]:inline hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">Đăng nhập</a>}
          <Link href={links.board} className="ui-pill ui-pill-primary whitespace-nowrap">{links.signedIn ? 'Mở sổ' : 'Dùng thử'}</Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-[1180px] items-center gap-10 px-5 pb-16 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:px-10 lg:pt-12">
        <div className="min-w-0">
          <p className="note-hand text-[20px] text-muted">Sổ note của Lenote · miễn phí</p>
          <h1 className="text-ink mt-3 font-display text-[36px] font-semibold leading-[1.1] tracking-tight md:text-[52px]">
            Ghi chú online & bảng dán note,{' '}
            <span className="note-hand relative inline-block -rotate-1 font-normal text-primary">
              gọn trong một cuốn sổ.
              <svg className="absolute -bottom-2 left-0 h-3 w-full text-primary/50" viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden>
                <path d="M2 8 C 50 2, 100 12, 198 4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
          </h1>
          <p className="mt-6 max-w-[540px] text-[17px] leading-relaxed text-muted">
            Sổ note là ứng dụng ghi chú tiếng Việt: dán sticky note lên bảng, vẽ và trang trí, theo dõi việc bằng bảng Kanban và lịch,
            gom highlight khi đọc bài. Dùng ngay trên trình duyệt, không cần cài đặt.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={links.board}
              className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-zinc-900 px-6 py-3.5 text-[16px] font-medium text-white shadow-[0_12px_26px_-12px_rgb(0_0_0/0.6)] transition hover:-translate-y-px hover:bg-black dark:bg-white dark:text-zinc-900">
              {startLabel}<span className="transition group-hover:translate-x-1" aria-hidden>→</span>
            </Link>
            <a href="#bang-gia" className="inline-flex h-13 items-center rounded-2xl border border-line px-5 py-3.5 text-[15px] font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">Xem bảng giá</a>
          </div>
          <p className="note-hand mt-4 text-[17px] text-muted">Không cần thẻ, không cần đăng ký để thử ✌️</p>
        </div>
        <ShowBoard />
      </section>

      {/* Looks */}
      <section id="phong-cach" className="scroll-mt-6 border-t border-dashed border-line">
        <div className="mx-auto grid max-w-[1180px] items-center gap-10 px-5 py-16 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16 lg:px-10 lg:py-20">
          <div className="min-w-0">
            <h2 className="text-ink font-display text-[28px] font-semibold tracking-tight md:text-[36px]">{NOTE_STYLES.length} phong cách cho cuốn sổ</h2>
            <p className="mt-3 max-w-[480px] text-[16px] leading-relaxed text-muted">Giấy dán pastel, bảng bần ghim đinh, bảng phấn, bản vẽ kỹ thuật hay pixel 8-bit. Bấm thử một kiểu: cả trang đổi theo ngay, note rung rung chào bạn.</p>
            <p className="note-hand mt-5 max-w-[440px] text-[18px] leading-snug text-muted">Đây đúng là bảng chọn trong cuốn sổ, ở menu tài khoản → Phong cách. Đổi lúc nào cũng được 👉</p>
          </div>
          <StylePicker />
        </div>
      </section>

      {/* Features */}
      <section id="tinh-nang" className="scroll-mt-6 border-t border-dashed border-line">
        <div className="mx-auto max-w-[1180px] px-5 py-16 lg:px-10 lg:py-20">
          <h2 className="text-ink font-display text-[28px] font-semibold tracking-tight md:text-[36px]">Mọi kiểu ghi chú, một chỗ</h2>
          <p className="mt-3 max-w-[620px] text-[16px] leading-relaxed text-muted">Từ một dòng nháp vội tới cả bảng kế hoạch: viết ra, dán lên, sắp xếp lại khi cần.</p>
          <ul className="mt-12 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(f => (
              <li key={f.title}>
                <Paper color={f.color} tilt={f.tilt} className="h-full">
                  <h3 className="text-inherit flex items-center gap-2 text-[17px] font-semibold"><span aria-hidden>{f.icon}</span>{f.title}</h3>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed opacity-80">{f.text}</p>
                </Paper>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Kanban and calendar, shown */}
      <section className="border-t border-dashed border-line">
        <div className="mx-auto grid max-w-[1180px] gap-14 px-5 py-16 lg:grid-cols-2 lg:gap-10 lg:px-10 lg:py-20">
          <div className="min-w-0">
            <h2 className="text-ink font-display text-[26px] font-semibold tracking-tight md:text-[32px]">Bảng Kanban bằng note dán</h2>
            <p className="mt-3 max-w-[520px] text-[15.5px] leading-relaxed text-muted">Mỗi việc là một tờ note. Kéo từ “Cần làm” sang “Đang làm” rồi “Xong”, nhìn là biết việc đang ở đâu.</p>
            <MiniKanban />
          </div>
          <div className="min-w-0">
            <h2 className="text-ink font-display text-[26px] font-semibold tracking-tight md:text-[32px]">Lịch ghim note theo ngày</h2>
            <p className="mt-3 max-w-[520px] text-[15.5px] leading-relaxed text-muted">Hạn nộp bài, lịch học, ngày hẹn: ghim note vào đúng ô ngày, cả tháng hiện ra trong một màn hình.</p>
            <MiniCalendar />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-t border-dashed border-line bg-black/[0.02] dark:bg-white/[0.02]">
        <div className="mx-auto max-w-[1180px] px-5 py-16 lg:px-10">
          <h2 className="text-ink font-display text-[28px] font-semibold tracking-tight md:text-[36px]">Bắt đầu trong 10 giây</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map(([n, title, text]) => (
              <li key={n} className="flex gap-4">
                <span className="note-hand flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-primary/50 text-[24px] text-primary">{n}</span>
                <div>
                  <h3 className="text-inherit text-[17px] font-semibold">{title}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Pricing */}
      <section id="bang-gia" className="scroll-mt-6 border-t border-dashed border-line">
        <div className="mx-auto max-w-[1180px] px-5 py-16 lg:px-10 lg:py-20">
          <h2 className="text-ink font-display text-[28px] font-semibold tracking-tight md:text-[36px]">Bảng giá</h2>
          <p className="mt-3 max-w-[620px] text-[16px] leading-relaxed text-muted">Miễn phí cho việc ghi chú hằng ngày. Premium khi bạn cần nhiều bảng hơn.</p>
          <div className="mt-12 grid gap-10 md:grid-cols-2 lg:max-w-[920px]">
            <Paper color="blue" tilt={-1}>
              <h3 className="text-inherit text-[20px] font-semibold">Miễn phí</h3>
              <p className="mt-2 font-display text-[34px] font-semibold">0đ</p>
              <ul className="mt-5 space-y-2 text-[14.5px]">
                {['Sổ ghi chú & highlight không giới hạn', '1 bảng dán note tự do', 'Trang trí, vẽ, hình khối trên bảng', 'Đồng bộ mọi máy khi đăng nhập'].map(t => <li key={t}>✔ {t}</li>)}
              </ul>
              <Link href={links.board} className="ui-pill mt-7 inline-flex">Dùng ngay</Link>
            </Paper>
            <Paper color="purple" tilt={1}>
              <h3 className="text-inherit flex items-center gap-2 text-[20px] font-semibold">Premium <span className="rounded-full bg-black/10 px-2 py-0.5 text-[12px] font-medium">✨ phổ biến</span></h3>
              <p className="mt-2 font-display text-[34px] font-semibold">{vnd(NOTES_PRICES.month)}<span className="text-[15px] font-normal opacity-70"> / tháng</span></p>
              <p className="text-[13.5px] opacity-75">hoặc {vnd(NOTES_PRICES.year)} / năm, tiết kiệm 2 tháng</p>
              <ul className="mt-5 space-y-2 text-[14.5px]">
                {['Mọi thứ của gói Miễn phí', 'Không giới hạn số bảng', 'Bảng Kanban (trạng thái) & bảng lịch', 'Nhiều trang trên mỗi bảng', 'Note dán trên mọi trang Lenote'].map(t => <li key={t}>✔ {t}</li>)}
              </ul>
              <Link href={links.premium} className="ui-pill ui-pill-primary mt-7 inline-flex">Nâng cấp Premium</Link>
            </Paper>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="hoi-dap" className="scroll-mt-6 border-t border-dashed border-line">
        <div className="mx-auto max-w-[820px] px-5 py-16 lg:py-20">
          <h2 className="text-ink font-display text-[28px] font-semibold tracking-tight md:text-[36px]">Câu hỏi thường gặp</h2>
          <div className="mt-8 divide-y divide-dashed divide-[var(--ui-card-line)]">
            {NOTES_FAQ.map(f => (
              <details key={f.q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium">
                  {f.q}<span className="text-muted transition group-open:rotate-45" aria-hidden>＋</span>
                </summary>
                <p className="mt-3 text-[15px] leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call */}
      <section className="border-t border-dashed border-line">
        <div className="mx-auto flex max-w-[1180px] flex-col items-center px-5 py-20 text-center">
          <Paper color="yellow" tilt={-1.5} className="max-w-[560px]">
            <p className="note-hand text-[26px] leading-snug">Viết ra điều bạn sợ quên. Phần còn lại để cuốn sổ lo. ✍️</p>
            <Link href={links.board} className="ui-pill ui-pill-primary mt-6 inline-flex">{startLabel}</Link>
          </Paper>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[13px] text-muted lg:px-10">
          <span>© Lenote · Sổ note</span>
          <span className="flex gap-4">
            <a href={`${links.site}/`} className="hover:text-ink">Lenote.dev</a>
            <a href={`${links.site}/privacy`} className="hover:text-ink">Quyền riêng tư</a>
          </span>
        </div>
      </footer>
    </main>
  );
}

/** A small sticky card on the showcase boards. */
function Card({ color, tilt, children, done }: { color: PageNoteColor; tilt: number; children: React.ReactNode; done?: boolean }) {
  const p = PAPER[color];
  return (
    <li className="note-paper note-tilt px-3 pb-3 pt-3.5 text-[13.5px] leading-snug shadow-[0_10px_18px_-12px_rgb(0_0_0/0.45)]"
      style={{ ['--paper' as string]: p.bg, ['--tilt' as string]: `${tilt}deg`, color: p.ink }}>
      <span className={`note-hand text-[17px] ${done ? 'line-through opacity-55' : ''}`}>{children}</span>
    </li>
  );
}

const LANES: { name: string; dot: string; cards: [PageNoteColor, number, string][] }[] = [
  { name: 'Cần làm', dot: '#94a3b8', cards: [['yellow', -2, 'Ôn tập chương 3'], ['pink', 1.5, 'Viết bài blog về #redis'], ['green', -1, 'Mua sổ mới 📒']] },
  { name: 'Đang làm', dot: '#60a5fa', cards: [['blue', 1, 'Làm slide thuyết trình'], ['purple', -1.5, 'Học 20 từ N3 🇯🇵']] },
  { name: 'Xong', dot: '#4ade80', cards: [['green', 2, 'Nộp báo cáo tuần'], ['yellow', -1, 'Đọc 1 bài trên Lenote']] },
];

/** A three-lane board, its cards sticky notes. */
function MiniKanban() {
  return (
    <div className="note-board mt-8 grid grid-cols-3 gap-3 rounded-[24px] border border-dashed border-line p-3 sm:gap-4 sm:p-4" aria-label="Ví dụ bảng Kanban" role="img">
      {LANES.map(l => (
        <div key={l.name} className="min-w-0 rounded-2xl bg-black/[0.03] p-2.5 dark:bg-white/[0.04]">
          <p className="flex items-center gap-1.5 px-1 text-[12.5px] font-semibold">
            <span className="h-2 w-2 rounded-full" style={{ background: l.dot }} />{l.name}
            <span className="ml-auto text-[11.5px] font-normal text-muted tabular-nums">{l.cards.length}</span>
          </p>
          <ul className="mt-2.5 space-y-2.5">
            {l.cards.map(([c, t, text]) => <Card key={text} color={c} tilt={t} done={l.name === 'Xong'}>{text}</Card>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The days with a note on them, in a month starting on a Wednesday (31 days). */
const DAY_NOTES: Record<number, [PageNoteColor, string]> = {
  3: ['yellow', 'Họp nhóm'], 8: ['pink', 'Sinh nhật Lan 🎂'], 12: ['blue', 'Hạn nộp bài'], 15: ['green', 'Chạy bộ 5km'],
  19: ['purple', 'Thi thử N3'], 24: ['yellow', 'Đi Đà Lạt ✈️'], 28: ['blue', 'Trả sách'],
};

/** A month grid, a few days with a small note stuck on. */
function MiniCalendar() {
  const lead = 2; // the 1st is a Wednesday
  const cells = [...Array(lead).fill(null), ...Array.from({ length: 31 }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return (
    <div className="mt-8 rounded-[24px] border border-dashed border-line p-3 sm:p-4" aria-label="Ví dụ bảng lịch" role="img">
      <p className="flex items-baseline justify-between px-1">
        <span className="font-display text-[17px] font-semibold">Tháng 12</span>
        <span className="note-hand text-[16px] text-muted">7 note trong tháng</span>
      </p>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-muted">
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          const note = d ? DAY_NOTES[d] : undefined;
          return (
            <div key={i} className={`relative h-[58px] rounded-lg p-1 text-left text-[11px] sm:h-[66px] ${d ? 'bg-black/[0.03] dark:bg-white/[0.04]' : ''} ${d === 12 ? 'ring-2 ring-primary/50' : ''}`}>
              {d && <span className="tabular-nums text-muted">{d}</span>}
              {note && (
                <span className="note-paper note-tilt absolute inset-x-1 bottom-1 truncate px-1 py-0.5 text-[10.5px] font-medium leading-tight shadow-[0_6px_10px_-8px_rgb(0_0_0/0.5)] sm:text-[11.5px]"
                  style={{ ['--paper' as string]: PAPER[note[0]].bg, ['--tilt' as string]: `${d! % 2 ? -2 : 2}deg`, color: PAPER[note[0]].ink }}>
                  {note[1]}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
