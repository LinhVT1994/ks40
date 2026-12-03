import Link from 'next/link';
import type { Metadata } from 'next';
import { BookOpen, FileText, KeyRound, LogIn, PenLine, Plug, ShieldCheck, Store, UserRound } from 'lucide-react';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import { PUBLIC_TOOLS } from '@/features/mcp/server/tools';
import { accountTools } from '@/features/mcp/server/account-tools';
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
    steps: <>Cài plugin <b>lenote</b> (MCP server + skill giúp Claude biết khi nào nên tra Lenote). Muốn dùng tài khoản, đặt biến môi trường <code>LENOTE_API_KEY</code> bằng khóa tạo trong <Link href="/settings?tab=api" className="text-primary hover:underline">Cài đặt → MCP & API</Link> trước khi mở Claude Code.</>,
    blocks: [
      { label: 'Plugin', code: `/plugin marketplace add ${REPO}\n/plugin install lenote@lenote` },
      { label: 'Hoặc đăng nhập qua trình duyệt (gõ /mcp trong Claude Code để đăng nhập)', code: `claude mcp add --transport http lenote ${ACCOUNT_ENDPOINT}` },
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
};

const ACCOUNT_TOOLS = accountTools({ id: '', name: null, username: null, role: 'ADMIN', isWriter: true, keyCanWrite: true });
const WRITE_TOOLS = new Set(['create_article_draft', 'update_article_draft', 'update_article_seo', 'submit_article', 'publish_article']);

export default function McpPage() {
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
              <p className="mt-1.5 mb-3 text-sm leading-relaxed text-zinc-600 dark:text-slate-300 [&_code]:rounded [&_code]:bg-zinc-100 [&_code]:px-1 [&_code]:text-[12px] dark:[&_code]:bg-white/10">{c.steps}</p>
              <div className="space-y-2">{c.blocks.map((b, i) => <CopyCode key={i} {...b} />)}</div>
            </div>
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
          {ACCOUNT_TOOLS.map(t => {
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
      </section>

      <section className="mt-12" aria-labelledby="examples">
        <h2 id="examples" className="text-lg font-semibold text-zinc-800 dark:text-white">Thử hỏi</h2>
        <ul className="mt-4 space-y-2">
          {EXAMPLES.map(e => <li key={e} className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] px-4 py-2.5 text-sm text-zinc-700 dark:text-slate-200">“{e}”</li>)}
        </ul>
      </section>

      <p className="mt-12 text-xs text-zinc-500">
        Bạn làm MCP server hay plugin của riêng mình? <Link href="/shop" className="text-primary hover:underline">Đăng bán trên cửa hàng Lenote</Link>.
      </p>
    </div>
  );
}
