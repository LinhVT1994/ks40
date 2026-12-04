import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import { db } from '@/lib/db';
import type { Viewer } from '@/features/mcp/server/auth';
import { handleMessage } from '@/features/mcp/server/protocol';
import { SERVER_INFO, toolsFor } from '@/features/mcp/server/tools';
import { ARTICLE_UI, UI_RESOURCES, type ArticleView } from '@/features/mcp/server/ui';
import { renderMarkdown } from '@/features/mcp/server/view-markdown';
import { readTimeOf } from '@/features/mcp/lib/article-input';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Article drafts (Markdown) to preview before posting: <project>/.drafts/<name>.md (gitignored), with a small front matter. */
const DRAFTS = join(process.cwd(), '.drafts');
const listDrafts = () => readdir(DRAFTS).then(f => f.filter(n => n.endsWith('.md')).map(n => n.slice(0, -3)).sort(), () => [] as string[]);

/** Save an edit from the view's editor back into .drafts/<name>.md, keeping the front matter's other keys. */
async function saveDraft(name: string, edit: { title?: string; summary?: string; content?: string }) {
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(name)) throw new Error('Tên bản nháp không hợp lệ.');
  const file = join(DRAFTS, `${name}.md`);
  const raw = await readFile(file, 'utf8');
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  let head = fm?.[1] ?? '';
  const set = (key: string, v: string) => {
    const line = `${key}: ${v.replace(/\n/g, ' ')}`;
    head = new RegExp(`^${key}:.*$`, 'm').test(head) ? head.replace(new RegExp(`^${key}:.*$`, 'm'), line) : `${head}\n${line}`.trim();
  };
  if (edit.title !== undefined) set('title', edit.title);
  if (edit.summary !== undefined) set('summary', edit.summary);
  const content = edit.content ?? (fm ? raw.slice(fm[0].length) : raw);
  await writeFile(file, `---\n${head}\n---\n\n${content.replace(/^\n+/, '')}`);
}

async function draftView(name: string, author: string): Promise<ArticleView> {
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(name)) throw new Error('Tên bản nháp không hợp lệ.');
  const raw = await readFile(join(DRAFTS, `${name}.md`), 'utf8').catch(() => { throw new Error(`Không có .drafts/${name}.md`); });
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(raw);
  const meta: Record<string, string> = {};
  for (const line of (fm?.[1] ?? '').split('\n')) { const i = line.indexOf(':'); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  const content = (fm ? raw.slice(fm[0].length) : raw).replace(/^\n+/, '');
  const topic = meta.topic ? await db.topic.findFirst({ where: { slug: meta.topic }, select: { label: true } }) : null;
  return {
    kind: 'article',
    article: {
      slug: name, title: meta.title || name, summary: meta.summary || null, url: `/mcp/preview?tool=draft&q=${name}`,
      topic: topic?.label ?? meta.topic ?? 'Chưa chọn chủ đề', author, publishedAt: null, readTime: readTimeOf(content),
      audience: 'Bản nháp', locked: false, image: meta.image || null,
      tags: (meta.tags || '').split(',').map(t => t.trim()).filter(Boolean), status: 'Bản nháp',
      id: `draft:${name}`, editable: true, markdown: content,
      contentHtml: renderMarkdown(content),
    },
  };
}

/** The signed-in web user as an MCP viewer, with write access, so the preview can show and edit their own drafts. */
async function sessionViewer(): Promise<Viewer | null> {
  const id = (await auth())?.user?.id;
  if (!id) return null;
  const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, username: true, role: true, status: true, canWrite: true, canSell: true } });
  if (!u || u.status !== 'ACTIVE') return null;
  return { id: u.id, name: u.name, username: u.username, role: u.role, isWriter: u.role === 'ADMIN' || u.canWrite, keyCanWrite: true, canSell: u.canSell };
}

/** The preview's tool calls: the same MCP server, as the signed-in web user. */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === 'production') notFound();
  // JSON only: a form on another site can't post here (dev-only, but it acts as the signed-in user).
  if (!req.headers.get('content-type')?.startsWith('application/json')) return new Response('Unsupported Media Type', { status: 415 });
  const viewer = await sessionViewer();
  const body = await req.json();
  const author = viewer?.name ?? viewer?.username ?? 'Bạn';
  // The view's calls about a .drafts file (id "draft:<name>"): answered from the file, not the database.
  const draftId = body?.method === 'tools/call' && typeof body.params?.arguments?.id === 'string' && body.params.arguments.id.startsWith('draft:') ? body.params.arguments.id.slice(6) : null;
  if (draftId && ['read_article', 'update_article_draft', 'get_my_article'].includes(body.params.name)) {
    try {
      if (body.params.name === 'update_article_draft') await saveDraft(draftId, body.params.arguments);
      const view = await draftView(draftId, author);
      return Response.json({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: 'Đã lưu vào .drafts/' + draftId + '.md' }], structuredContent: view } });
    } catch (e) {
      return Response.json({ jsonrpc: '2.0', id: body.id, result: { isError: true, content: [{ type: 'text', text: (e as Error).message }] } });
    }
  }
  if (body?.method === 'lenote/preview-draft') {
    try {
      const view = await draftView(String(body.params?.name ?? ''), author);
      return Response.json({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: view.kind === 'article' ? view.article.title : '' }], structuredContent: view } });
    } catch (e) {
      return Response.json({ jsonrpc: '2.0', id: body.id, error: { code: -32602, message: (e as Error).message } });
    }
  }
  const reply = await handleMessage(body, toolsFor(viewer), SERVER_INFO, UI_RESOURCES);
  // The editor link names the configured site; here it must be this page's own origin (localhost or
  // the tunnel), the only one the preview's CSP lets it frame. A path is resolved against the page,
  // which behind a proxy is more reliable than req.url.
  const sc = (reply as { result?: { structuredContent?: { url?: unknown } } } | null)?.result?.structuredContent;
  if (body?.params?.name === 'open_editor' && sc && typeof sc.url === 'string') {
    const u = new URL(sc.url);
    sc.url = u.pathname + u.hash;
  }
  return Response.json(reply ?? {});
}

/**
 * /mcp/preview (dev only): the MCP Apps view (ui.ts) in a stand-in for Claude, to see and click
 * through the article preview without connecting a client. It loads the very HTML the server sends,
 * runs the same postMessage handshake, and answers the view's tool calls itself (POST): the same MCP
 * server, as the signed-in web user, read-only.
 */
export async function GET() {
  if (process.env.NODE_ENV === 'production') notFound();
  const viewer = await sessionViewer();
  const drafts = await listDrafts();
  const view = UI_RESOURCES.find(r => r.uri === ARTICLE_UI)!.html;
  const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

  const page = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Xem trước giao diện MCP · Lenote</title>
<style>
  :root { color-scheme: light; --bg: #f5f5f7; --panel: #fff; --ink: #1d1d1f; --muted: #6e6e73; --line: rgb(0 0 0 / .08); --primary: #0071e3; --bubble: #fff; }
  :root[data-theme="dark"] { color-scheme: dark; --bg: #1c1c1e; --panel: #2c2c2e; --ink: #f5f5f7; --muted: #98989d; --line: rgb(255 255 255 / .1); --primary: #2997ff; --bubble: #2c2c2e; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif; background: var(--bg); color: var(--ink); }
  header { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 12px 20px; background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: blur(20px); border-bottom: 1px solid var(--line); }
  header b { font-size: 15px; margin-right: 8px; } header b span { color: var(--primary); }
  header b small { font-size: 12px; font-weight: 400; color: var(--muted); margin-left: 4px; }
  select, input, button { font: inherit; color: inherit; height: 34px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel); padding: 0 12px; }
  input { width: 240px; }
  button { cursor: pointer; }
  button.primary { background: var(--primary); border-color: transparent; color: #fff; font-weight: 500; }
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
  .seg button { border: 0; border-radius: 0; background: var(--panel); }
  .seg button[aria-pressed="true"] { background: var(--primary); color: #fff; }
  .grow { flex: 1; }
  .who { font-size: 13px; color: var(--muted); } .who a { color: var(--primary); text-decoration: none; } .who b { color: var(--ink); font-weight: 600; }
  main { padding: 28px 20px 60px; display: flex; justify-content: center; }
  .chat { width: 100%; max-width: 720px; transition: max-width .2s; }
  .chat.mobile { max-width: 390px; }
  .chat.full { max-width: none; }
  .chat.full iframe { min-height: calc(100vh - 220px); }
  .msg { margin: 0 0 12px; padding: 10px 14px; border-radius: 16px; background: var(--bubble); border: 1px solid var(--line); width: fit-content; max-width: 100%; }
  .msg.user { margin-left: auto; background: var(--primary); color: #fff; border: 0; }
  .call { font-size: 12px; color: var(--muted); margin: 0 0 8px; }
  iframe { width: 100%; border: 0; height: 160px; display: block; }
  .log { margin-top: 16px; font: 12px/1.6 ui-monospace, Menlo, monospace; color: var(--muted); white-space: pre-wrap; }
</style>
</head>
<body>
<header>
  <b>Lenote<span>.dev</span> <small>Tri thức &amp; công nghệ</small> · Xem trước giao diện MCP</b>
  <select id="tool">
    <option value="search_articles">Tìm bài (search_articles)</option>
    <option value="get_article">Mở một bài (get_article)</option>
    <option value="draft"${drafts.length ? '' : ' disabled'}>Bản nháp Markdown (.drafts)</option>
    <option value="list_my_articles"${viewer ? '' : ' disabled'}>Bài viết của tôi (list_my_articles)</option>
    <option value="get_writing_analytics"${viewer?.isWriter ? '' : ' disabled'}>Phân tích bài viết (get_writing_analytics)</option>
    <option value="search_products">Cửa hàng (search_products)</option>
    <option value="get_product">Mở một sản phẩm (get_product)</option>
    <option value="new_product"${viewer?.canSell ? '' : ' disabled'}>Đăng sản phẩm mới (new_product)</option>
    <option value="get_cart"${viewer ? '' : ' disabled'}>Giỏ hàng (get_cart)</option>
    <option value="manage_comments"${viewer?.isWriter ? '' : ' disabled'}>Quản lý bình luận (manage_comments)</option>
    <option value="list_comments">Bình luận của một bài (list_comments)</option>
  </select>
  <input id="arg" list="drafts" placeholder="Từ khóa, để trống = bài mới nhất">
  <datalist id="drafts">${drafts.map(d => '<option value="' + d + '">').join('')}</datalist>
  <button class="primary" id="run">Chạy</button>
  <span class="grow"></span>
  <span class="who">${viewer ? 'Đang xem với tài khoản <b>' + (viewer.name ?? viewer.username ?? 'bạn').replace(/[<&"]/g, '') + '</b>' : '<a href="/login?callbackUrl=/mcp/preview">Đăng nhập</a> để xem bài của bạn'}</span>
  <span class="seg" id="theme"><button data-v="light" aria-pressed="true">Sáng</button><button data-v="dark">Tối</button></span>
  <span class="seg" id="width"><button data-v="desktop" aria-pressed="true">Máy tính</button><button data-v="mobile">Điện thoại</button></span>
</header>
<main><div class="chat" id="chat"></div></main>
<script>
(() => {
  const VIEW = ${json(view)};
  const DRAFTS = ${json(drafts)};
  const chat = document.getElementById('chat');
  const tool = document.getElementById('tool'), arg = document.getElementById('arg');
  let theme = 'light', frame = null, logEl = null;

  const rpc = async (method, params) => {
    const r = await fetch('/mcp/preview', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const j = await r.json();
    if (j.error) throw j.error;
    return j.result;
  };
  const log = line => { if (logEl) logEl.textContent += line + '\\n'; };
  const argsFor = () => {
    const v = arg.value.trim();
    if (tool.value === 'get_article') return { slug: v };
    if (tool.value === 'list_my_articles') return {};
    if (tool.value === 'get_writing_analytics') return /^\\d+$/.test(v) ? { days: Number(v) } : {};
    if (tool.value === 'list_comments') return { article: v };
    if (tool.value === 'search_products') return v ? { query: v } : {};
    if (tool.value === 'get_product') return { slug: v };
    if (tool.value === 'get_cart') return {};
    if (tool.value === 'new_product') return v ? { title: v } : {};
    if (tool.value === 'manage_comments') return v ? { search: v } : {};
    if (tool.value === 'draft') return { name: v || DRAFTS[0] || '' };
    return v ? { query: v } : {};
  };

  async function run() {
    const name = tool.value, args = argsFor();
    if ((name === 'get_product' && !args.slug) || (name === 'get_article' && !args.slug) || (name === 'list_comments' && !args.article)) { arg.focus(); return; }
    if (tool.selectedOptions[0] && tool.selectedOptions[0].disabled) {
      chat.replaceChildren(Object.assign(document.createElement('p'), { className: 'call', textContent: name === 'get_writing_analytics' ? 'Đăng nhập bằng tài khoản người viết để ' + (name === 'new_product' ? 'đăng sản phẩm (tài khoản được cấp quyền bán).' : name === 'manage_comments' ? 'quản lý bình luận.' : 'xem phân tích bài.') : 'Đăng nhập để dùng mục này.' }));
      return;
    }
    chat.replaceChildren();
    const ask = document.createElement('div'); ask.className = 'msg user';
    ask.textContent = name === 'draft' ? 'Xem trước bản nháp "' + args.name + '"' : name === 'list_my_articles' ? 'Liệt kê bài viết của tôi trên Lenote' : name === 'get_writing_analytics' ? 'Phân tích bài viết của tôi ' + (args.days || 30) + ' ngày qua' : name === 'list_comments' ? 'Xem bình luận bài "' + args.article + '"' : name === 'search_products' ? (args.query ? 'Tìm sản phẩm ' + args.query + ' trên Lenote' : 'Cửa hàng Lenote có gì?') : name === 'get_product' ? 'Xem sản phẩm "' + args.slug + '"' : name === 'get_cart' ? 'Xem giỏ hàng của tôi' : name === 'new_product' ? 'Tôi muốn đăng bán sản phẩm mới' : name === 'manage_comments' ? 'Quản lý bình luận' + (args.search ? ' có "' + args.search + '"' : '') : name === 'get_article' ? 'Mở bài "' + args.slug + '" trên Lenote' : (args.query ? 'Tìm bài trên Lenote về ' + args.query : 'Có bài gì mới trên Lenote?');
    const call = document.createElement('div'); call.className = 'call'; call.textContent = '⚙︎ ' + name + ' ' + JSON.stringify(args);
    frame = document.createElement('iframe');
    // allow-same-origin as in Claude, whose view runs on a separate origin with it: frames the view
    // opens (the embedded editor) inherit the sandbox, and without it they'd get an opaque origin.
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    logEl = document.createElement('div'); logEl.className = 'log';
    chat.append(ask, call, frame, logEl);

    let result;
    try { result = name === 'draft' ? await rpc('lenote/preview-draft', args) : await rpc('tools/call', { name, arguments: args }); }
    catch (e) { log('Lỗi: ' + (e.message || JSON.stringify(e))); return; }
    if (result.isError) { log('Lỗi: ' + result.content.map(c => c.text).join(' ')); return; }
    frame.srcdoc = VIEW;
    frame.result = result;
  }

  // The host side of the MCP Apps handshake, as Claude does it.
  addEventListener('message', async e => {
    if (!frame || e.source !== frame.contentWindow) return;
    const m = e.data;
    if (!m || m.jsonrpc !== '2.0' || !m.method) return;
    const reply = (result, error) => frame.contentWindow.postMessage(error ? { jsonrpc: '2.0', id: m.id, error } : { jsonrpc: '2.0', id: m.id, result }, '*');
    if (m.method !== 'ui/notifications/size-changed') log('← ' + m.method + (m.params && m.params.name ? ' ' + m.params.name + ' ' + JSON.stringify(m.params.arguments).slice(0, 120) : ''));
    switch (m.method) {
      case 'ui/initialize':
        reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'lenote-preview', version: '1.0.0' }, hostCapabilities: { openLinks: {}, serverTools: {}, updateModelContext: {}, message: {} }, hostContext: { theme, displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] } });
        break;
      case 'ui/notifications/initialized':
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: frame.result }, '*');
        break;
      case 'ui/notifications/size-changed':
        if (m.params && m.params.height) frame.style.height = Math.ceil(m.params.height) + 'px';
        break;
      case 'ui/request-display-mode': {
        const full = m.params && m.params.mode === 'fullscreen';
        chat.classList.toggle('full', full);
        reply({ mode: full ? 'fullscreen' : 'inline' });
        break;
      }
      case 'ui/update-model-context':
        log('   Claude được báo: ' + ((m.params && m.params.content || []).map(c => c.text).join(' ')));
        reply({});
        break;
      case 'ui/message': {
        // In Claude this arrives as the user's next message; here it is shown in the chat.
        const said = document.createElement('div'); said.className = 'msg user';
        said.textContent = (m.params && m.params.content || []).map(c => c.text).join('\\n');
        said.style.whiteSpace = 'pre-wrap';
        chat.append(said); said.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        reply({});
        break;
      }
      case 'ui/open-link':
        window.open(m.params.url, '_blank', 'noopener');
        reply({});
        break;
      case 'tools/call':
        try { reply(await rpc('tools/call', m.params)); } catch (err) { reply(null, { code: -32000, message: err.message || 'Lỗi' }); }
        break;
      default:
        if (m.id != null) reply(null, { code: -32601, message: 'Method not found' });
    }
  });

  const seg = (id, on) => document.getElementById(id).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    for (const x of e.currentTarget.children) x.setAttribute('aria-pressed', String(x === b));
    on(b.dataset.v);
  });
  seg('theme', v => {
    theme = v; document.documentElement.dataset.theme = v;
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme } }, '*');
  });
  seg('width', v => chat.classList.toggle('mobile', v === 'mobile'));
  tool.addEventListener('change', () => {
    arg.disabled = tool.value === 'list_my_articles' || tool.value === 'get_cart';
    if (tool.value === 'draft' && !arg.value) arg.value = DRAFTS[0] || '';
    arg.placeholder = tool.value === 'draft' ? 'Tên tệp trong .drafts (không có .md)' : tool.value === 'get_article' || tool.value === 'list_comments' ? 'Slug hoặc URL của bài' : tool.value === 'get_writing_analytics' ? 'Số ngày: 7, 30 hoặc 90 (trống = 30)' : tool.value === 'search_products' ? 'Từ khoá, để trống = sản phẩm mới' : tool.value === 'get_product' ? 'Slug hoặc URL sản phẩm' : tool.value === 'get_cart' ? 'Không cần nhập' : tool.value === 'new_product' ? 'Tên gợi ý (tuỳ chọn)' : tool.value === 'manage_comments' ? 'Tìm (tuỳ chọn)' : tool.value === 'list_my_articles' ? 'Không cần nhập' : 'Từ khóa, để trống = bài mới nhất';
  });
  document.getElementById('run').addEventListener('click', run);
  arg.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });

  // ?tool=get_article&q=<slug>&theme=dark&width=mobile opens a given state, to share or bookmark.
  const qs = new URLSearchParams(location.search);
  if (['get_article', 'search_articles', 'list_my_articles', 'draft', 'get_writing_analytics', 'list_comments', 'search_products', 'get_product', 'get_cart', 'new_product', 'manage_comments'].includes(qs.get('tool'))) { tool.value = qs.get('tool'); tool.dispatchEvent(new Event('change')); }
  if (qs.get('q')) arg.value = qs.get('q');
  const press = (id, v) => { const b = document.querySelector('#' + id + ' button[data-v="' + v + '"]'); if (b) b.click(); };
  if (qs.get('theme')) press('theme', qs.get('theme'));
  if (qs.get('width')) press('width', qs.get('width'));
  run();
})();
</script>
</body>
</html>`;

  return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
