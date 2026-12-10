/*
 * The notebook as Markdown: for the file a member downloads (/notes/export) and for Claude (the my_notes MCP tool).
 * Grouped by where each note was made, with a link back to the very spot.
 */
import { plainText } from './lib';
import type { NotebookItem } from './server';

const KIND: Record<NotebookItem['kind'], string> = { note: '✏️ Ghi chú', highlight: '🖍️ Highlight', sticky: '📌 Note dán' };
const date = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
/** A line break inside a list item, kept inside it. */
const indent = (s: string, pad: string) => s.split('\n').map(l => `${pad}${l}`).join('\n');

/** One note as a list item. `site` makes its link absolute. */
export function itemMarkdown(i: NotebookItem, site: string): string {
  const text = plainText(i.text).trim();
  const lines = [`- ${KIND[i.kind]}${i.ref ? ` · ${i.ref}` : ''}${i.status ? ` · ${i.status}` : ''}${i.pinned ? ' · 📍 đã ghim' : ''} · ${date(i.updatedAt)} · [mở](${site}${i.href})`];
  if (i.quote) lines.push(indent(`> ${i.quote.replace(/\s+/g, ' ').trim()}`, '  '));
  if (text) lines.push(indent(text, '  '));
  return lines.join('\n');
}

export function notebookMarkdown(items: NotebookItem[], opts: { site: string; owner?: string | null; title?: string }): string {
  const groups = new Map<string, { title: string; href: string; items: NotebookItem[] }>();
  for (const i of items) {
    const g = groups.get(i.source.href) ?? { title: i.source.title, href: i.source.href, items: [] };
    g.items.push(i);
    groups.set(i.source.href, g);
  }
  const head = [
    `# ${opts.title ?? (opts.owner ? `Sổ note của ${opts.owner}` : 'Sổ note')}`,
    '',
    `_${items.length} tờ note · xuất từ Lenote ngày ${date(new Date().toISOString())}_`,
  ];
  const body = [...groups.values()].map(g => [`## ${g.title}`, `${opts.site}${g.href}`, '', ...g.items.map(i => itemMarkdown(i, opts.site))].join('\n'));
  return [...head, ...body.flatMap(b => ['', b])].join('\n') + '\n';
}
