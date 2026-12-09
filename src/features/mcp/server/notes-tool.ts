import 'server-only';

import { SITE_URL } from '@/lib/seo';
import { getNotebook, summarize, type NotebookItem } from '@/features/notes/server';
import { itemMarkdown } from '@/features/notes/markdown';
import { NOTE_COLORS, plainText } from '@/features/notes/lib';
import { ToolInputError, optInt, optString, text, type Tool } from './protocol';
import type { Viewer } from './auth';

/*
 * The caller's own Sổ note for Claude: their highlights and notes in articles and their sticky notes, searched and
 * filtered as on the site. Read-only, and only ever the caller's own.
 */

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const KINDS = ['note', 'highlight', 'sticky'] as const;

export function notesTool(viewer: Viewer): Tool {
  return {
    name: 'my_notes',
    title: 'Sổ note của tôi',
    annotations: { readOnlyHint: true },
    description: 'Đọc Sổ note của chính người dùng trên Lenote: highlight và ghi chú họ đã làm trong các bài viết, cùng note dán trên các trang và bảng note. '
      + 'Dùng khi người dùng hỏi về những gì họ đã ghi, muốn tóm tắt, ôn lại hay viết bài từ note của mình. '
      + 'Lọc được theo từ khoá (query, không cần dấu), loại (kind), thẻ #tag, màu, chỉ note đã ghim. Không có bộ lọc thì trả về tổng quan và các note mới nhất.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Từ khoá tìm trong nội dung, đoạn trích và tên bài (không phân biệt dấu).' },
        kind: { type: 'string', enum: [...KINDS], description: 'note: ghi chú trong bài, highlight: chỉ bôi màu, sticky: note dán.' },
        tag: { type: 'string', description: 'Một thẻ người dùng viết trong note, không cần dấu #.' },
        color: { type: 'string', enum: [...NOTE_COLORS] },
        pinned: { type: 'boolean', description: 'Chỉ những note đã ghim lên đầu sổ.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
      },
      additionalProperties: false,
    },
    async run(args) {
      const query = optString(args, 'query', 100)?.trim() ?? '';
      const kind = optString(args, 'kind', 20);
      if (kind && !(KINDS as readonly string[]).includes(kind)) throw new ToolInputError('kind là note, highlight hoặc sticky.');
      const tag = optString(args, 'tag', 40)?.replace(/^#/, '').toLowerCase();
      const color = optString(args, 'color', 20);
      const pinned = args.pinned === true;
      const limit = optInt(args, 'limit', 1, 100, 30);

      const items = await getNotebook(viewer.id);
      const needle = fold(query);
      const found = items.filter((i: NotebookItem) => (!kind || i.kind === kind) && (!tag || i.tags.includes(tag)) && (!color || i.color === color)
        && (!pinned || i.pinned) && (!needle || fold(`${plainText(i.text)} ${i.quote} ${i.source.title}`).includes(needle)))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned));

      const filters = [query && `“${query}”`, kind, tag && `#${tag}`, color, pinned && 'đã ghim'].filter(Boolean).join(', ');
      const lines: string[] = [];
      if (!filters) {
        const s = summarize(items);
        lines.push(...[
          `# Sổ note: ${s.total} tờ`,
          `- Ghi chú: ${s.kinds.note} · Highlight: ${s.kinds.highlight} · Note dán: ${s.kinds.sticky} · Đã ghim: ${s.pinned}`,
          s.tags.length ? `- Thẻ: ${s.tags.map(t => `#${t.tag} (${t.count})`).join(', ')}` : '',
          s.sources.length ? `- Ghi nhiều nhất ở: ${s.sources.slice(0, 5).map(x => `${x.title} (${x.count})`).join('; ')}` : '',
          s.streak ? `- Chuỗi ngày ghi liền: ${s.streak} ngày` : '',
        ].filter(Boolean), '', `## ${Math.min(limit, found.length)} note mới nhất`);
      } else {
        lines.push(`# Sổ note, lọc theo ${filters}: ${found.length} tờ`);
      }
      if (!found.length) lines.push(items.length ? 'Không có note nào khớp.' : 'Sổ note còn trống: người dùng chưa highlight, ghi chú hay dán note nào.');
      for (const i of found.slice(0, limit)) lines.push(`${itemMarkdown(i, SITE_URL)}\n  _Ở: ${i.source.title}_${i.tags.length ? ` · ${i.tags.map(t => `#${t}`).join(' ')}` : ''}`);
      if (found.length > limit) lines.push('', `…còn ${found.length - limit} tờ nữa: tăng limit hoặc lọc hẹp lại.`);
      lines.push('', `Mở Sổ note: ${SITE_URL}/notes`);
      return text(lines.join('\n'));
    },
  };
}
