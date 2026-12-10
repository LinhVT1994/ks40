import Link from 'next/link';
import type { Metadata } from 'next';
import { BookOpen, FileText, Palette, KeyRound, LifeBuoy, LogIn, PenLine, Plug, ShieldCheck, Store, UserRound } from 'lucide-react';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import { PUBLIC_TOOLS } from '@/features/mcp/server/tools';
import { accountTools } from '@/features/mcp/server/account-tools';
import { bookTools } from '@/features/mcp/server/book-tools';
import { getSiteFeatures } from '@/lib/features';
import CopyCode from '@/features/mcp/components/CopyCode';

export const metadata: Metadata = {
  title: 'MCP server & plugin',
  description: 'Kết nối Claude, Cursor, VS Code với Lenote qua MCP (Model Context Protocol): tìm và đọc bài viết, tra thuật ngữ, soạn nháp ngay trong trợ lý AI. Hướng dẫn cài đặt từng bước.',
  keywords: ['MCP server', 'Model Context Protocol', 'Claude MCP', 'Cursor MCP', 'VS Code MCP', 'MCP tiếng Việt', 'cài đặt MCP'],
  alternates: { canonical: '/mcp' },
  openGraph: { title: 'Lenote MCP server & plugin', url: `${SITE_URL}/mcp`, images: [ogCardUrl({ title: 'Lenote MCP server & plugin', topic: 'MCP', desc: 'Kết nối Claude, Cursor và các AI agent với Lenote.' })] },
};

const ENDPOINT = `${SITE_URL}/api/mcp`;
const ACCOUNT_ENDPOINT = `${SITE_URL}/api/mcp/account`;
const REPO = 'LinhVT1994/ks40';
const MARKETPLACE = `${SITE_URL}/mcp/marketplace.json`;
const INSTALL_MD = `${SITE_URL}/mcp/install.md`;

const CLIENTS: { id: string; name: string; steps: React.ReactNode; blocks: { label?: string; code: string }[] }[] = [
  {
    id: 'claude-ai',
    name: 'Claude.ai & Claude Desktop',
    steps: <>Vào <b>Settings → Connectors → Add custom connector</b>, đặt tên <b>Lenote</b> và dán URL bên dưới. Claude sẽ mở trang Lenote để bạn đăng nhập và bấm <b>Cho phép</b>. Không cần đăng nhập thì dùng <code>{ENDPOINT}</code>.</>,
    blocks: [{ code: ACCOUNT_ENDPOINT }],
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    steps: (
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>Cài plugin <b>lenote</b>: gồm MCP server và skill giúp Claude biết khi nào nên tra Lenote. Gõ hai lệnh bên dưới trong Claude Code (không cần git), hoặc chạy bản <code>claude plugin …</code> ở terminal. Lười gõ? Nhờ chính Claude cài theo <a href={INSTALL_MD} className="text-primary hover:underline">hướng dẫn cho AI</a>.</li>
        <li>Mở phiên Claude Code mới, gõ <code>/mcp</code>, chọn <b>plugin:lenote:lenote</b> → <b>Authenticate</b>.</li>
        <li>Trình duyệt mở trang Lenote: đăng nhập, rồi bấm <b>Cho phép</b>. Nếu bạn là cộng tác viên và muốn Claude soạn nháp giúp, đánh dấu ô <b>Viết bài</b>.</li>
        <li>Quay lại Claude Code và hỏi thử, ví dụ: “Tìm bài trên Lenote về Revit API”.</li>
      </ol>
    ),
    blocks: [
      { label: 'Trong Claude Code', code: `/plugin marketplace add ${MARKETPLACE}\n/plugin install lenote@lenote` },
      { label: 'Hoặc ở terminal', code: `claude plugin marketplace add ${MARKETPLACE}\nclaude plugin install lenote@lenote` },
      { label: 'Hoặc nhờ AI cài: dán câu này vào Claude Code', code: `Read ${INSTALL_MD} and install Lenote for me.` },
      { label: 'Hoặc lấy từ GitHub (cần git)', code: `/plugin marketplace add ${REPO}\n/plugin install lenote@lenote` },
      { label: 'Cập nhật bản mới', code: `claude plugin marketplace update lenote\nclaude plugin update lenote@lenote` },
      { label: 'Gỡ plugin', code: 'claude plugin uninstall lenote@lenote' },
      { label: 'Hoặc dùng khóa API thay cho đăng nhập (không cần plugin)', code: `claude mcp add --transport http lenote ${ENDPOINT} --header "Authorization: Bearer <khóa API>"` },
    ],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    steps: <>Thêm vào <code>~/.cursor/mcp.json</code>. Cursor sẽ hiện nút <b>Login</b> để đăng nhập Lenote.</>,
    blocks: [{ code: JSON.stringify({ mcpServers: { lenote: { url: ACCOUNT_ENDPOINT } } }, null, 2) }],
  },
  {
    id: 'vscode',
    name: 'VS Code (Copilot)',
    steps: <>Thêm vào <code>.vscode/mcp.json</code>. VS Code sẽ hỏi đăng nhập Lenote khi khởi động server.</>,
    blocks: [{ code: JSON.stringify({ servers: { lenote: { type: 'http', url: ACCOUNT_ENDPOINT } } }, null, 2) }],
  },
  {
    id: 'api-key',
    name: 'Dùng khóa API (mọi client)',
    steps: <>Không muốn đăng nhập qua trình duyệt? Tạo khóa trong <Link href="/settings?tab=api" className="text-primary hover:underline">Cài đặt → MCP & API</Link> rồi gửi kèm header:</>,
    blocks: [{ code: JSON.stringify({ mcpServers: { lenote: { type: 'http', url: ENDPOINT, headers: { Authorization: 'Bearer lnt_…' } } } }, null, 2) }],
  },
];

const TROUBLES: { q: string; a: React.ReactNode; code?: string }[] = [
  {
    q: '“Failed to connect — unable to verify the first certificate”',
    a: <p>Mạng công ty hoặc tường lửa (FortiGate, Zscaler…) đang giải mã HTTPS nên Node không tin chứng chỉ của Lenote. Xin bộ phận IT tệp chứng chỉ gốc của công ty (.pem), khai báo như bên dưới trong <code>~/.zshrc</code> hoặc <code>~/.bashrc</code>, rồi mở lại terminal và Claude Code. Hoặc thử ở mạng khác.</p>,
    code: 'export NODE_EXTRA_CA_CERTS=/đường/dẫn/chung-chi-cong-ty.pem',
  },
  {
    q: 'Vẫn hiện “Needs authentication”',
    a: <p>Gõ <code>/mcp</code>, chọn <b>plugin:lenote:lenote</b> → <b>Authenticate</b> lại và nhớ bấm <b>Cho phép</b> trên trang Lenote. Nếu trình duyệt không tự mở, sao chép link Claude Code hiện ra rồi dán vào trình duyệt.</p>,
  },
  {
    q: 'Claude không soạn nháp được, báo thiếu quyền',
    a: <p>Công cụ viết bài cần tài khoản cộng tác viên và kết nối được cho phép viết. Nếu lúc kết nối bạn chưa đánh dấu ô <b>Viết bài</b>, vào <Link href="/settings?tab=api" className="text-primary hover:underline">Cài đặt → MCP & API</Link>, ngắt kết nối ứng dụng ở mục <b>Ứng dụng đã kết nối</b>, rồi Authenticate lại.</p>,
  },
  {
    q: 'Claude không gọi tới Lenote',
    a: <p>Kiểm tra plugin đã bật bằng <code>claude plugin list</code>, rồi nêu rõ trong câu hỏi, ví dụ “tìm trên Lenote…”. Sau khi cài hoặc cập nhật plugin, cần mở phiên Claude Code mới.</p>,
    code: 'claude plugin list\nclaude mcp list',
  },
  {
    q: 'Muốn trỏ plugin tới server khác (dev, tự cài đặt)',
    a: <p>Plugin đọc địa chỉ server từ biến <code>LENOTE_MCP_URL</code>, mặc định là <code>{ACCOUNT_ENDPOINT}</code>. Đặt biến này trong <code>.claude/settings.local.json</code> của dự án để chỉ dự án đó dùng server khác.</p>,
    code: JSON.stringify({ env: { LENOTE_MCP_URL: 'https://<máy-của-bạn>/api/mcp/account' } }, null, 2),
  },
];

const EXAMPLES = [
  'Tra nghĩa thuật ngữ “LOD” trên Lenote',
  'Tìm bài trên Lenote về Revit API rồi tóm tắt bài mới nhất',
  'Tóm tắt bài này: https://lenote.dev/article/…',
  'Trên Lenote có MCP server nào cho Revit không, giá bao nhiêu?',
  'Viết bài giới thiệu Revit API cho người mới, lưu nháp trên Lenote rồi cho tôi xem',
];

const TOOL_ICON: Record<string, typeof FileText> = {
  search_articles: FileText, get_article: FileText, list_topics: FileText,
  search_glossary: BookOpen, get_glossary_term: BookOpen,
  search_products: Store, get_product: Store,
  get_my_account: UserRound, list_my_articles: FileText, get_my_article: FileText,
  create_article_draft: PenLine, update_article_draft: PenLine, update_article_seo: PenLine, submit_article: PenLine, publish_article: PenLine,
  upload_image: PenLine, create_image_upload_link: PenLine, set_article_cover: PenLine,
};

const ACCOUNT_TOOLS = accountTools({ id: '', name: null, username: null, role: 'ADMIN', isWriter: true, keyCanWrite: true });
const BOOK_TOOLS = bookTools({ id: '', name: null, username: null, role: 'USER', isWriter: true, keyCanWrite: true, designsBooks: true });
const WRITE_TOOLS = new Set(['design_chapter', 'edit_chapter_page', 'create_book_chapter', 'create_article_draft', 'update_article_draft', 'update_article_seo', 'submit_article', 'publish_article', 'upload_image', 'create_image_upload_link', 'set_article_cover']);

export default async function McpPage() {
  const { books } = await getSiteFeatures();
  return (
    <div className="mx-auto w-full max-w-[880px] px-4 py-10 md:px-8 animate-in fade-in duration-500">
      <p className="ui-eyebrow mb-4">MCP server & plugin</p>
      <h1 className="text-3xl font-display font-bold tracking-tight text-zinc-800 dark:text-white">Dùng Lenote ngay trong trợ lý AI</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-500">
        Kết nối Claude, Cursor hay VS Code với Lenote qua <a href="https://modelcontextprotocol.io" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Model Context Protocol</a>.
        Trợ lý sẽ tìm và đọc bài viết, tra thuật ngữ và xem sản phẩm trên Lenote, kèm link gốc.
      </p>

      <div className="mt-6">
        <CopyCode label="Địa chỉ MCP server (Streamable HTTP)" code={ENDPOINT} />
      </div>
      <p className="mt-3 flex items-start gap-2 text-xs text-zinc-500">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        Không đăng nhập: chỉ đọc những gì khách xem được trên web. Đăng nhập (OAuth hoặc khóa API): đọc bài theo quyền tài khoản, xem bài của bạn và, nếu bạn cho phép, viết nháp và gửi duyệt. Bài chỉ lên trang sau khi quản trị viên duyệt.
      </p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><LogIn className="h-4 w-4 text-primary" /> Đăng nhập với Lenote</p>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-slate-300">Kết nối tới <code className="break-all">/api/mcp/account</code>: ứng dụng mở trang Lenote để bạn đăng nhập và cho phép. Dùng được với Claude.ai, Claude Desktop, Claude Code, Cursor, VS Code.</p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><KeyRound className="h-4 w-4 text-primary" /> Khóa API</p>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-slate-300">Tạo trong <Link href="/settings?tab=api" className="text-primary hover:underline">Cài đặt → MCP & API</Link>, gửi trong header <code>Authorization</code>. Hợp cho CLI và máy chủ. Có thể chọn chỉ đọc hoặc đọc & viết.</p>
        </div>
      </div>

      <section className="mt-12" aria-labelledby="install">
        <h2 id="install" className="flex items-center gap-2 text-lg font-semibold text-zinc-800 dark:text-white"><Plug className="h-5 w-5 text-primary" /> Cài đặt</h2>
        <div className="mt-5 space-y-6">
          {CLIENTS.map(c => (
            <div key={c.id} id={c.id} className="ui-panel p-5">
              <h3 className="text-sm font-semibold text-zinc-800 dark:text-white">{c.name}</h3>
              <div className="mt-1.5 mb-3 text-sm leading-relaxed text-zinc-600 dark:text-slate-300 [&_code]:rounded [&_code]:bg-zinc-100 [&_code]:px-1 [&_code]:text-[12px] dark:[&_code]:bg-white/10">{c.steps}</div>
              <div className="space-y-2">{c.blocks.map((b, i) => <CopyCode key={i} {...b} />)}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12" aria-labelledby="troubleshoot">
        <h2 id="troubleshoot" className="flex items-center gap-2 text-lg font-semibold text-zinc-800 dark:text-white"><LifeBuoy className="h-5 w-5 text-primary" /> Gặp lỗi khi kết nối?</h2>
        <div className="mt-5 space-y-3">
          {TROUBLES.map(t => (
            <details key={t.q} className="group rounded-xl border border-zinc-200 dark:border-white/10 px-4 py-3 open:pb-4">
              <summary className="cursor-pointer list-none text-sm font-semibold text-zinc-800 dark:text-white marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="mr-2 inline-block text-zinc-400 transition-transform group-open:rotate-90">›</span>{t.q}
              </summary>
              <div className="mt-2.5 space-y-2 pl-4 text-sm leading-relaxed text-zinc-600 dark:text-slate-300 [&_code]:rounded [&_code]:bg-zinc-100 [&_code]:px-1 [&_code]:text-[12px] dark:[&_code]:bg-white/10">
                {t.a}
                {t.code && <CopyCode code={t.code} />}
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-12" aria-labelledby="tools">
        <h2 id="tools" className="text-lg font-semibold text-zinc-800 dark:text-white">Công cụ</h2>
        <p className="mt-1 text-xs text-zinc-500">Ai cũng dùng được:</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {PUBLIC_TOOLS.map(t => {
            const Icon = TOOL_ICON[t.name] ?? FileText;
            return (
              <li key={t.name} className="rounded-xl border border-zinc-200 dark:border-white/10 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Icon className="h-4 w-4 text-primary" /> {t.title}</p>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{t.name}</p>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-slate-300">{t.description}</p>
              </li>
            );
          })}
        </ul>
        <p className="mt-6 text-xs text-zinc-500">Khi đăng nhập (công cụ viết bài cần tài khoản có quyền viết và kết nối được cho phép viết; “Đăng bài ngay” chỉ dành cho quản trị viên):</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {ACCOUNT_TOOLS.filter(t => !t.appOnly).map(t => {
            const Icon = TOOL_ICON[t.name] ?? FileText;
            return (
              <li key={t.name} className="rounded-xl border border-zinc-200 dark:border-white/10 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Icon className="h-4 w-4 text-primary" /> {t.title}{WRITE_TOOLS.has(t.name) && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Viết</span>}</p>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{t.name}</p>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-slate-300">{t.description}</p>
              </li>
            );
          })}
        </ul>
        {books && (
          <>
            <p className="mt-6 flex items-center gap-1.5 text-xs text-zinc-500"><Palette className="h-3.5 w-3.5" /> Thiết kế sách theo trang, nhiều màu, nhiều ảnh, có sơ đồ (dành cho tác giả sách và quản trị viên, kết nối được cho phép viết):</p>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {BOOK_TOOLS.map(t => (
                <li key={t.name} className="rounded-xl border border-zinc-200 dark:border-white/10 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Palette className="h-4 w-4 text-primary" /> {t.title}{WRITE_TOOLS.has(t.name) && <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Viết</span>}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{t.name}</p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-slate-300">{t.description}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="mt-12" aria-labelledby="examples">
        <h2 id="examples" className="text-lg font-semibold text-zinc-800 dark:text-white">Thử hỏi</h2>
        <ul className="mt-4 space-y-2">
          {EXAMPLES.map(e => <li key={e} className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] px-4 py-2.5 text-sm text-zinc-700 dark:text-slate-200">“{e}”</li>)}
        </ul>
      </section>

      <p className="mt-12 text-xs text-zinc-500">
        Bạn làm MCP server hay plugin của riêng mình? <Link href="/shop" className="text-primary hover:underline">Đăng bán trên cửa hàng Lenote</Link>, rồi <a href="/docs/product-license.md" className="text-primary hover:underline">kiểm tra bản quyền và cho dùng thử</a> ngay trong sản phẩm.
      </p>
    </div>
  );
}
