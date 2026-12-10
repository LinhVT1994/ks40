/**
 * A note's text with a little formatting: bold, italic, underline, strike-through, a colour and a highlighter (and sizes, from before), for words
 * picked out in it. A note with none of it stays plain text, as it always was. One with some is kept as a few HTML
 * tags, and nothing else: whatever else comes in is dropped, on the server when it is saved and on the page when it
 * is shown. Elsewhere (the notebook, the Markdown file, search) plainText takes the tags out.
 */

export const RICH_SIZES = [
  { key: 's', name: 'Nhỏ', scale: 0.78 },
  { key: 'm', name: 'Vừa', scale: 1 },
  { key: 'l', name: 'Lớn', scale: 1.32 },
  { key: 'xl', name: 'Rất lớn', scale: 1.7 },
] as const;
export type RichSize = (typeof RICH_SIZES)[number]['key'];

/** The highlighter's colours, as the editor paints them while one writes: [r, g, b]. */
export const RICH_MARKS = [
  { key: 'yellow', name: 'Vàng', rgb: [255, 236, 102] },
  { key: 'pink', name: 'Hồng', rgb: [255, 158, 199] },
  { key: 'blue', name: 'Xanh', rgb: [143, 211, 255] },
  { key: 'green', name: 'Lá', rgb: [158, 240, 168] },
] as const;
export type RichMark = (typeof RICH_MARKS)[number]['key'];

/** The colours a word may be written in, dark enough to read on every paper. */
export const RICH_INKS = [
  { key: 'red', name: 'Đỏ', rgb: [220, 38, 38] },
  { key: 'orange', name: 'Cam', rgb: [234, 88, 12] },
  { key: 'green', name: 'Xanh lá', rgb: [22, 163, 74] },
  { key: 'blue', name: 'Xanh dương', rgb: [37, 99, 235] },
  { key: 'purple', name: 'Tím', rgb: [147, 51, 234] },
] as const;
export type RichInk = (typeof RICH_INKS)[number]['key'];

const ALLOWED = /^<(?:\/(?:b|i|u|s|span|mark)|b|i|u|s|span data-s="(?:s|m|l|xl)"|span data-t="(?:red|orange|green|blue|purple)"|mark data-c="(?:yellow|pink|blue|green)")>$/;

/** Whether a note's text carries formatting, rather than being plain text. */
export const isRich = (s: string) => /<(?:b|i|u|s|span data-[st]="|mark data-c=")/.test(s);

export const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const unescapeText = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

/** Keeps the tags a note may have, drops every other one, and leaves no bare "<" in the text. */
export function cleanRich(s: string): string {
  if (!isRich(s)) return s;
  return s.split(/(<[^>]*>)/g).map((part, i) => (i % 2 ? (ALLOWED.test(part) ? part : '') : part.replace(/</g, '&lt;').replace(/>/g, '&gt;'))).join('');
}

/** A note's text as the editor shows it. */
export const toEditorHtml = (s: string) => (isRich(s) ? cleanRich(s) : escapeText(s)).replace(/\n/g, '<br>');

const FONT_SIZES: Record<string, RichSize> = { 1: 's', 2: 's', 3: 'm', 4: 'l', 5: 'l', 6: 'xl', 7: 'xl' };
/** The palette colour a CSS colour ("rgb(…)" or "#rrggbb") is, if it is one. */
function near<K extends string>(css: string | null | undefined, palette: readonly { key: K; rgb: readonly number[] }[]): K | null {
  if (!css) return null;
  const hex = /^#([0-9a-f]{6})$/i.exec(css.trim());
  const n = hex ? [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)) : css.match(/\d+(\.\d+)?/g)?.map(Number);
  if (!n || n.length < 3 || (n.length > 3 && n[3] === 0)) return null;
  return palette.find(m => m.rgb.every((v, i) => Math.abs(v - n[i]) < 12))?.key ?? null;
}

/** What the editor holds, back to a note's text: plain when nothing is formatted. */
export function fromEditor(root: Node): string {
  const out: string[] = [];
  const walk = (node: Node) => {
    node.childNodes.forEach(c => {
      if (c.nodeType === 3) { out.push(escapeText((c.textContent ?? '').replace(/ /g, ' '))); return; }
      if (c.nodeType !== 1) return;
      const el = c as HTMLElement;
      const tag = el.tagName;
      if (tag === 'BR') { out.push('\n'); return; }
      if (tag === 'DIV' || tag === 'P') {
        if (out.length && !out[out.length - 1].endsWith('\n')) out.push('\n');
        walk(el);
        return;
      }
      const open: string[] = [];
      const st = el.style;
      if (tag === 'B' || tag === 'STRONG' || st?.fontWeight === 'bold' || Number(st?.fontWeight) >= 600) open.push('b');
      if (tag === 'I' || tag === 'EM' || st?.fontStyle === 'italic') open.push('i');
      if (tag === 'U' || st?.textDecorationLine?.includes('underline') || st?.textDecoration?.includes('underline')) open.push('u');
      if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || st?.textDecorationLine?.includes('line-through') || st?.textDecoration?.includes('line-through')) open.push('s');
      const size = tag === 'FONT' ? FONT_SIZES[el.getAttribute('size') ?? ''] : (el.dataset?.s as RichSize | undefined);
      if (size && RICH_SIZES.some(r => r.key === size)) open.push(`span data-s="${size}"`);
      const ink = tag === 'SPAN' && el.dataset?.t ? (el.dataset.t as RichInk) : near(tag === 'FONT' ? el.getAttribute('color') : st?.color, RICH_INKS);
      if (ink && RICH_INKS.some(m => m.key === ink)) open.push(`span data-t="${ink}"`);
      const mark = tag === 'MARK' ? (el.dataset?.c as RichMark | undefined) : near(st?.backgroundColor, RICH_MARKS);
      if (mark && RICH_MARKS.some(m => m.key === mark)) open.push(`mark data-c="${mark}"`);
      for (const o of open) out.push(`<${o}>`);
      walk(el);
      for (const o of [...open].reverse()) out.push(`</${o.split(' ')[0]}>`);
    });
  };
  walk(root);
  let s = out.join('');
  // Tags around nothing go, and the line break the editor keeps at the very end.
  for (let k = 0; k < 4; k++) s = s.replace(/<(b|i|u|s|span|mark)(?: [^>]*)?><\/\1>/g, '');
  s = s.replace(/\n+$/, '');
  return isRich(s) ? s : unescapeText(s);
}
