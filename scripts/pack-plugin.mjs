// Đóng gói plugin Claude Code của Lenote để cài không cần git, chỉ bằng một link:
//   /plugin marketplace add https://lenote.dev/mcp/marketplace.json
// Tạo public/mcp/lenote-plugin.zip (plugin nằm ngay gốc zip) và public/mcp/marketplace.json, trỏ tới
// zip đó bằng nguồn "archive" kèm sha256. Chạy tự động trước `next dev` và `next build`.
// Kèm public/mcp/install.md: hướng dẫn (tiếng Anh) để một trợ lý AI (Claude Code, Cursor…) tự đọc và cài giúp.
// Địa chỉ site ghi vào các tệp: LENOTE_PLUGIN_BASE, rồi NEXT_PUBLIC_BASE_URL (môi trường hoặc .env, ví dụ
// https://dev.lenote.dev khi chạy dev qua tunnel), mặc định https://lenote.dev. Khác lenote.dev thì
// .mcp.json trong zip cũng trỏ về địa chỉ đó, để cài thử được ngay trên máy dev.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT_DIR = join(ROOT, 'public/mcp');
const PROD = 'https://lenote.dev';
const fromDotEnv = () => {
  try {
    const m = readFileSync(join(ROOT, '.env'), 'utf8').match(/^\s*NEXT_PUBLIC_BASE_URL\s*=\s*["']?([^"'\s#]+)/m);
    return m?.[1];
  } catch { return undefined; }
};
const BASE = (process.env.LENOTE_PLUGIN_BASE || process.env.NEXT_PUBLIC_BASE_URL || fromDotEnv() || PROD).replace(/\/$/, '');
const PLUGIN_DIR = join(ROOT, 'plugins/lenote');
const plugin = JSON.parse(readFileSync(join(PLUGIN_DIR, '.claude-plugin/plugin.json'), 'utf8'));
const source = JSON.parse(readFileSync(join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'));

// Chỉ dùng khi phát triển, không đưa vào bản cài.
const DEV_ONLY = new Set(['tests', 'tsconfig.json', '.claude-plugin/types', '.DS_Store']);

/** Every file under dir, as [path in the zip, contents]. */
function walk(dir, prefix) {
  return readdirSync(dir).flatMap(name => {
    if (DEV_ONLY.has(prefix ? `${prefix}/${name}` : name) || name === '.DS_Store') return [];
    const full = join(dir, name);
    const path = prefix ? `${prefix}/${name}` : name;
    if (statSync(full).isDirectory()) return walk(full, path);
    return [[path, readFileSync(full)]];
  });
}

const files = walk(PLUGIN_DIR, '').map(([name, data]) =>
  name === '.mcp.json' && BASE !== PROD ? [name, Buffer.from(data.toString('utf8').replaceAll(`${PROD}/api/mcp`, `${BASE}/api/mcp`))] : [name, data]);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Một tệp zip tối giản: mỗi tệp nén deflate, cờ UTF-8 cho tên tiếng Việt, ngày cố định để
// tệp ra giống hệt nhau giữa các lần build.
const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;
const locals = [], centrals = [];
let offset = 0;
for (const [name, data] of files) {
  const nameBuf = Buffer.from(name, 'utf8');
  const packed = deflateRawSync(data);
  const crc = crc32(data);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
  head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12); head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(nameBuf.length, 26);
  locals.push(head, nameBuf, packed);

  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(0x031e, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(8, 10); cen.writeUInt16LE(DOS_TIME, 12); cen.writeUInt16LE(DOS_DATE, 14); cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(packed.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nameBuf.length, 28);
  cen.writeUInt32LE((0o100644 << 16) >>> 0, 38); cen.writeUInt32LE(offset, 42);
  centrals.push(cen, nameBuf);
  offset += head.length + nameBuf.length + packed.length;
}
const central = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);

const zip = Buffer.concat([...locals, central, end]);
const marketplace = {
  name: source.name,
  owner: source.owner,
  description: source.metadata?.description,
  plugins: source.plugins.map(p => p.name !== plugin.name ? p : {
    ...p,
    version: plugin.version,
    source: { source: 'archive', url: `${BASE}/mcp/lenote-plugin.zip?v=${plugin.version}`, sha256: createHash('sha256').update(zip).digest('hex') },
  }),
};

const INSTALL_MD = `# Install Lenote for an AI assistant

> This file is written for AI assistants (Claude Code, Claude Desktop, Cursor, VS Code…). A user can say:
> "Read ${BASE}/mcp/install.md and install Lenote for me."

Lenote (${BASE}) is a Vietnamese knowledge platform: articles, a glossary of technical terms, and a shop of authors' products.
It connects through an MCP server: \`${BASE}/api/mcp/account\` (OAuth sign-in) or \`${BASE}/api/mcp\` (no sign-in, public content only).
Current plugin: lenote ${plugin.version}. Content is in Vietnamese; reply to the user in their own language.

## Rules for the assistant

- Run the install commands yourself, but do NOT sign in for the user: they complete sign-in in their browser.
- Never ask for the user's Lenote password. Use an API key (\`lnt_…\`) only if the user offers one.
- Tell the user each command you ran and its result.

## Claude Code (recommended)

No git needed. Run in a terminal:

\`\`\`bash
claude plugin marketplace add ${BASE}/mcp/marketplace.json
claude plugin install lenote@lenote
\`\`\`

- If a marketplace named \`lenote\` already exists (e.g. installed from GitHub), run \`claude plugin marketplace update lenote\` and then \`claude plugin update lenote@lenote\`.
- Check: \`claude plugin list\` shows \`lenote@lenote\` as enabled.

Then tell the user to:
1. Start a new Claude Code session (the plugin only loads in new sessions).
2. Type \`/mcp\`, pick \`plugin:lenote:lenote\` → Authenticate.
3. Sign in to Lenote in the browser and click "Cho phép" (Allow). Tick "Viết bài" (Write articles) to let Claude draft articles.
4. Try: "Find Lenote articles about Revit API".

Update: \`claude plugin marketplace update lenote && claude plugin update lenote@lenote\`. Remove: \`claude plugin uninstall lenote@lenote\`.

## Claude.ai, Claude Desktop, Cowork

These can't be set up by command. Guide the user: Settings → Connectors → Add custom connector, name \`Lenote\`, URL \`${BASE}/api/mcp/account\`, leave the OAuth fields empty, then Connect and click "Cho phép" (Allow) on the Lenote page.

## Cursor

Add this to \`~/.cursor/mcp.json\` (keep any other servers), then ask the user to click Login under MCP:

\`\`\`json
{ "mcpServers": { "lenote": { "url": "${BASE}/api/mcp/account" } } }
\`\`\`

## VS Code (Copilot)

Add this to \`.vscode/mcp.json\` (keep any other servers); VS Code asks the user to sign in when the server starts:

\`\`\`json
{ "servers": { "lenote": { "type": "http", "url": "${BASE}/api/mcp/account" } } }
\`\`\`

## Troubleshooting

- "unable to verify the first certificate": a corporate network is inspecting HTTPS. The user needs their company's root certificate; add \`export NODE_EXTRA_CA_CERTS=/path/to/cert.pem\` to ~/.zshrc or ~/.bashrc and reopen the terminal. Never turn off certificate checks.
- Still "Needs authentication": repeat \`/mcp\` → Authenticate.
- Missing permission to write articles: needs a contributor account. Disconnect the app at ${BASE}/settings?tab=api, then Authenticate again and tick "Viết bài".

Guide for people: ${BASE}/mcp
`;

rmSync(join(ROOT, 'public/downloads'), { recursive: true, force: true }); // chỗ cũ
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'lenote-plugin.zip'), zip);
writeFileSync(join(OUT_DIR, 'install.md'), INSTALL_MD);
writeFileSync(join(OUT_DIR, 'marketplace.json'), `${JSON.stringify(marketplace, null, 2)}\n`);
console.log(`plugin: ${relative(ROOT, OUT_DIR)}/{marketplace.json,lenote-plugin.zip,install.md} — lenote ${plugin.version}, ${files.length} tệp → ${BASE}`);
