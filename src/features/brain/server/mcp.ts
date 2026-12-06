import 'server-only';

import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { brainOrigin } from '@/features/brain/lib/host';
import { plainText, kindLabel } from '@/features/brain/lib/ui';
import { parseMemoryCreate } from '@/features/brain/lib/input';
import { BrainError, findSimilarMemories, getMemory, memoryTreeText, recallMemories, saveMemory, withOverrides } from './store';
import { ToolInputError, optInt, optString, reqString, text, type ServerInfo, type Tool } from '@/features/mcp/server/protocol';
import type { Viewer } from '@/features/mcp/server/auth';
import type { McpServer } from '@/features/mcp/server/http';
import { clip } from '@/features/mcp/server/format';

/*
 * Lenote Brain's own MCP server (/api/brain/mcp), separate from Lenote's: the user's long-term memory for agents.
 * Find the rule that applies (recall), walk a decision tree, read one memory, remember a new one. Answers are
 * plain text, worded so the agent uses the right rule: current versions only, the project's own version over the
 * shared one, asking when the case lacks what a branch needs, citing ids. Signing in is required.
 */

/** Where Brain pages are: the Brain host, or /brain on the main site. */
const brainUrl = (path: string) => `${brainOrigin() ?? `${SITE_URL}/brain`}${path}`;

const RULES = 'Chỉ dùng memory chưa bị thay; memory "chưa duyệt" thì nói rõ với người dùng; thiếu dữ kiện để chọn nhánh thì hỏi lại, không đoán; dẫn id khi trả lời.';

/** A project by id or by name (exact, else the only one whose name contains it). */
async function projectRef(viewer: Viewer, ref: string | undefined) {
  if (!ref) return null;
  const byId = await db.brainProject.findFirst({ where: { userId: viewer.id, id: ref }, select: { id: true, name: true } });
  if (byId) return byId;
  const named = await db.brainProject.findMany({ where: { userId: viewer.id, name: { contains: ref, mode: 'insensitive' } }, select: { id: true, name: true }, take: 6 });
  const exact = named.find(p => p.name.toLowerCase() === ref.toLowerCase());
  if (exact) return exact;
  if (named.length === 1) return named[0];
  throw new ToolInputError(named.length
    ? `Nhiều dự án khớp “${ref}”: ${named.map(p => `${p.name} (${p.id})`).join(', ')}. Gửi id.`
    : `Không có dự án “${ref}”. Dùng projects để xem danh sách.`);
}

/** Store errors (not found, not owned) as errors the agent can act on. */
async function guard<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    if (e instanceof BrainError) throw new ToolInputError(e.status === 404 ? 'Không tìm thấy (id sai hoặc không thuộc tài khoản này).' : e.message);
    throw e;
  }
}

type Flags = {
  source: string | null; unreviewed: boolean; supersededBy: { id: string; title: string } | null;
  overrides: { id: string; title: string } | null; overriddenIn: { project: { name: string } }[];
};
/** What the agent must know before using a memory, one note per line. */
function notes(m: Flags) {
  const out: string[] = [];
  if (m.supersededBy) out.push(`ĐÃ BỊ THAY bởi “${m.supersededBy.title}” (id ${m.supersededBy.id}): không dùng bản này.`);
  if (m.unreviewed) out.push(`Do ${m.source} ghi, người dùng chưa duyệt: nói rõ khi dùng.`);
  if (m.overrides) out.push(`Bản riêng của dự án, dùng thay cho luật chung “${m.overrides.title}”.`);
  if (m.overriddenIn.length) out.push(`Luật chung; các dự án ${m.overriddenIn.map(o => o.project.name).join(', ')} có bản riêng.`);
  return out;
}

export function brainTools(viewer: Viewer): Tool[] {
  const projects: Tool = {
    name: 'projects',
    title: 'Dự án trong Brain',
    description: 'Các dự án trong Lenote Brain của người dùng (mới hoạt động trước): tên và id, để truyền vào recall và remember.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Lọc theo tên (tuỳ chọn)' } }, additionalProperties: false },
    async run(args) {
      const q = optString(args, 'query', 100);
      const rows = await db.brainProject.findMany({
        where: { userId: viewer.id, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
        orderBy: { lastActiveAt: 'desc' }, take: 30,
        select: { id: true, name: true, status: true, _count: { select: { memories: true } } },
      });
      if (!rows.length) return text(q ? `Không có dự án nào khớp “${q}”.` : 'Brain chưa có dự án nào.');
      return text(rows.map(p => `- ${p.name} (id ${p.id})${p.status ? ` · ${p.status}` : ''} · ${p._count.memories} memory`).join('\n'));
    },
  };

  const recall: Tool = {
    name: 'recall',
    title: 'Hỏi Brain',
    description: [
      'Tìm luật, quy ước, quyết định đã ghi trong Lenote Brain cho một câu hỏi, ví dụ "dầm nhịp 9.6 m dùng tiết diện gì".',
      'Gọi trước khi đưa ra quyết định kỹ thuật. Truyền project (id hoặc tên) để luật riêng của dự án được ưu tiên hơn luật chung.',
      'Kết quả nào là gốc cây quyết định thì gọi tiếp tree với id đó.',
      RULES,
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'Câu hỏi, dùng từ ngữ của ngành (≤ 500 ký tự)' },
        project: { type: 'string', description: 'Id hoặc tên dự án (tuỳ chọn)' },
        limit: { type: 'integer', minimum: 1, maximum: 10, description: 'Số kết quả, mặc định 5' },
      },
      required: ['question'], additionalProperties: false,
    },
    async run(args) {
      const question = reqString(args, 'question', 500);
      const project = await projectRef(viewer, optString(args, 'project', 200));
      const limit = optInt(args, 'limit', 1, 10, 5);
      const hits = await guard(() => recallMemories(viewer.id, question, { project: project?.id ?? null, limit }));
      if (!hits.length) return text(`Brain không có memory nào khớp “${question}”${project ? ` trong dự án ${project.name}` : ''}. Không có luật đã ghi: hỏi người dùng thay vì đoán.`);
      const blocks = hits.map((h, i) => {
        const m = h.memory;
        const lines = [
          `${i + 1}. [${kindLabel(m.kind)}] ${m.title} — id ${m.id}`,
          `   ${m.project ? `Dự án ${m.project.name}` : 'Dùng chung'}${m.pinned ? ' · đã ghim' : ''}`,
          ...notes({ ...m, supersededBy: h.supersededBy ?? m.supersededBy }).map(n => `   Lưu ý: ${n}`),
          ...(h.treeRoot
            ? [`   Là một nhánh của cây “${h.treeRoot.title}” (id ${h.treeRoot.id}): gọi tree với id gốc đó (kèm case) để chắc đây đúng là nhánh của trường hợp này.`]
            : h.tree ? ['   Gốc cây quyết định: gọi tree với id này (kèm case) để chọn đúng nhánh.'] : []),
          `   ${clip(plainText(m.content), 400)}`,
        ];
        return lines.join('\n');
      });
      return text([`Kết quả cho “${question}”${project ? ` (dự án ${project.name})` : ''}, khớp nhất trước:`, '', blocks.join('\n\n'), '', RULES].join('\n'));
    },
  };

  const tree: Tool = {
    name: 'tree',
    title: 'Đi cây quyết định',
    description: [
      'Cây quyết định trong Lenote Brain, dạng văn bản gọn: mỗi nhánh "điều kiện → kết luận", nút không có nhánh con là kết luận.',
      'Truyền case (mô tả trường hợp, có số và đơn vị, ví dụ "nhịp 9.6 m, có tải tập trung") để có đường đi Brain chọn; vẫn tự kiểm tra lại từng điều kiện.',
      'Nếu cây dừng vì trường hợp chưa nói tới một điều kiện thì hỏi người dùng. Nếu cây có mục "Cần xem lại" thì báo cho người dùng.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Id gốc cây (từ recall)' },
        case: { type: 'string', description: 'Trường hợp đang xét (tuỳ chọn, ≤ 500 ký tự)' },
      },
      required: ['id'], additionalProperties: false,
    },
    async run(args) {
      const id = reqString(args, 'id', 100);
      const q = optString(args, 'case', 500);
      const r = await guard(() => memoryTreeText(viewer.id, id, { q, ids: true }));
      if (!r.tree.branches.length) return text(`“${r.tree.memory.title}” không phải gốc cây quyết định (không có nhánh). Dùng memory để đọc nó.`);
      return text(`${r.text}\nXem cây: ${brainUrl(`/memory/${id}`)}`);
    },
  };

  const memory: Tool = {
    name: 'memory',
    title: 'Đọc một memory',
    description: `Toàn văn một memory trong Lenote Brain, kèm trạng thái (đã bị thay, chưa duyệt, bản riêng của dự án). ${RULES}`,
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Id memory' } }, required: ['id'], additionalProperties: false },
    async run(args) {
      const id = reqString(args, 'id', 100);
      const [m] = await guard(async () => withOverrides(viewer.id, [await getMemory(viewer.id, id)]));
      return text([
        `[${kindLabel(m.kind)}] ${m.title} — id ${m.id}`,
        `${m.project ? `Dự án ${m.project.name}` : 'Dùng chung'}${m.key ? ` · key ${m.key}` : ''} · cập nhật ${m.updatedAt.toISOString().slice(0, 10)}${m.tags.length ? ` · #${m.tags.join(' #')}` : ''}`,
        ...notes(m).map(n => `Lưu ý: ${n}`),
        '',
        clip(m.content, 8000),
        '',
        `Xem: ${brainUrl(`/memory/${m.id}`)}`,
      ].join('\n'));
    },
  };

  const remember: Tool = {
    name: 'remember',
    title: 'Ghi nhớ',
    description: [
      'Ghi một điều cần nhớ lâu dài vào Lenote Brain: quyết định, quy ước, sở thích, sự thật. Chỉ ghi khi người dùng đã chốt, không ghi suy đoán.',
      'Có project (id hoặc tên) thì thuộc dự án đó, không có là dùng chung cho mọi dự án. Gửi lại cùng key thì cập nhật mục đó thay vì tạo mục mới.',
      'Nếu kết quả báo có memory gần giống thì hỏi người dùng có nên gộp không. Mục do AI ghi hiện là "chưa duyệt" cho tới khi người dùng xem lại.',
    ].join(' '),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Tiêu đề ngắn, ≤ 200 ký tự' },
        content: { type: 'string', description: 'Nội dung (Markdown), viết như dặn đồng nghiệp, kèm lý do' },
        kind: { type: 'string', enum: ['note', 'decision', 'convention', 'preference', 'fact', 'todo'], description: 'Loại, mặc định note' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Thẻ (tối đa 10)' },
        project: { type: 'string', description: 'Id hoặc tên dự án; bỏ trống là dùng chung' },
        key: { type: 'string', description: 'Khoá ổn định (ví dụ beam-naming): gửi lại cùng key thì cập nhật' },
        pinned: { type: 'boolean', description: 'Ghim: AI luôn đọc trước' },
      },
      required: ['title', 'content'], additionalProperties: false,
    },
    async run(args) {
      const project = await projectRef(viewer, optString(args, 'project', 200));
      const m = parseMemoryCreate({ ...args, project: project?.id, source: 'mcp' });
      if (!m.ok) throw new ToolInputError(`Dữ liệu chưa hợp lệ: ${m.error}`);
      const r = await guard(() => saveMemory(viewer.id, m.value));
      const similar = r.created ? await findSimilarMemories(viewer.id, r.memory.title, r.memory.project?.id ?? null, r.memory.id) : [];
      return text([
        `${r.created ? 'Đã ghi' : 'Đã cập nhật'} “${r.memory.title}” — id ${r.memory.id} (${project ? `dự án ${project.name}` : 'dùng chung'}${r.memory.key ? `, key ${r.memory.key}` : ''}).`,
        ...(similar.length ? [
          'Có memory gần giống, có thể trùng ý:',
          ...similar.map(x => `- ${x.title} (id ${x.id}, ${x.project ?? 'dùng chung'})`),
          'Hỏi người dùng có nên gộp không (sửa mục cũ rồi xoá mục vừa ghi trên trang Brain).',
        ] : []),
        `Xem: ${brainUrl(`/memory/${r.memory.id}`)}`,
      ].join('\n'));
    },
  };

  return [projects, recall, tree, memory, remember];
}

export const BRAIN_SERVER_INFO: ServerInfo = {
  name: 'lenote-brain',
  title: 'Lenote Brain',
  version: '1.0.0',
  websiteUrl: brainUrl(''),
  icons: [
    { src: `${SITE_URL}/icon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
    { src: `${SITE_URL}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
  ],
  instructions: [
    'Lenote Brain là bộ nhớ dài hạn của người dùng: luật, quy ước, quyết định và cây quyết định, theo từng dự án hoặc dùng chung.',
    'Trước khi quyết định kỹ thuật hay khi người dùng hỏi về quy ước: gọi recall (kèm project nếu biết). Kết quả là cây quyết định thì gọi tree kèm case.',
    RULES,
    'Khi người dùng chốt một quyết định hay quy ước đáng nhớ: gọi remember; báo lại nếu có memory gần giống.',
  ].join('\n'),
};

/** Lenote Brain's MCP server: sign-in required (the tools are only for the caller's own Brain). */
export const BRAIN_MCP: McpServer = {
  info: BRAIN_SERVER_INFO,
  tools: viewer => (viewer ? brainTools(viewer) : []),
  resources: [],
  rateKey: 'brain-mcp',
};
