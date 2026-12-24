import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

/*
 * Lenote's own Markdown blocks (see MarkdownViewer) are plain blockquotes and paragraphs that start with a tag:
 * `> [!TIP]`, `> [!DETAILS]`, `> [!CAROUSEL]`, `> [!TABS]`, `> [!STEPS]`, `> [!LINK]`, `> [!ASK]`, `> [!WHEN]`, `> [!COLUMNS]`, `[!DROP-CAP]`. The visual editor keeps them exactly as they are (so the
 * Markdown round-trips) and only dresses them: a coloured box with a label in place of the raw tag.
 */

export const LENOTE_BLOCKS: Record<string, string> = {
  NOTE: 'Thông tin',
  TIP: 'Mẹo nhỏ',
  IMPORTANT: 'Quan trọng',
  WARNING: 'Lưu ý',
  CAUTION: 'Cẩn trọng',
  DETAILS: 'Phần thu gọn',
  CAROUSEL: 'Băng chuyền ảnh',
  TABS: 'Lựa chọn',
  STEPS: 'Các bước',
  LINK: 'Thẻ link',
  ASK: 'Hỏi người đọc',
  WHEN: 'Chỉ hiện khi chọn',
  COLUMNS: 'Chia cột',
};

const QUOTE_TAG = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|DETAILS|CAROUSEL|TABS|STEPS|LINK|ASK|WHEN|COLUMNS)\][^\S\n]*\n?/i;
const DROP_CAP_TAG = /^\[!DROP-CAP\]\s*/i;

function label(text: string, kind: string) {
  const el = document.createElement('span');
  el.className = `lenote-tag lenote-tag--${kind}`;
  el.contentEditable = 'false';
  el.textContent = text;
  return el;
}

function decorate(doc: PMNode) {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'blockquote') {
      const first = node.firstChild;
      const m = first?.isTextblock ? first.textContent.match(QUOTE_TAG) : null;
      if (m && first?.firstChild?.isText) {
        const type = m[1].toUpperCase(), kind = type.toLowerCase();
        const at = pos + 2; // inside the blockquote, inside its first paragraph
        decos.push(Decoration.node(pos, pos + node.nodeSize, { class: `lenote-callout lenote-callout--${kind}` }));
        decos.push(Decoration.inline(at, at + m[0].length, { class: 'lenote-raw-tag' }));
        decos.push(Decoration.widget(at, () => label(LENOTE_BLOCKS[type], kind), { side: -1, key: `tag-${kind}` }));
        if (type === 'DETAILS') {
          // The line after the tag is what readers click to open the section.
          const text = first.textContent;
          const nl = text.indexOf('\n', m[0].length);
          const end = nl === -1 ? text.length : nl;
          if (end > m[0].length) decos.push(Decoration.inline(at + m[0].length, at + end, { class: 'lenote-details-summary' }));
        }
      }
      return true; // a step can hold a callout, a choice, a link card…
    }
    if (node.type.name === 'paragraph') {
      const m = node.textContent.match(DROP_CAP_TAG);
      if (m && node.firstChild?.isText) {
        decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'lenote-dropcap' }));
        decos.push(Decoration.inline(pos + 1, pos + 1 + m[0].length, { class: 'lenote-raw-tag' }));
        decos.push(Decoration.widget(pos + 1, () => label('Chữ đầu lớn', 'dropcap'), { side: -1, key: 'tag-dropcap' }));
      }
      return false;
    }
    return true;
  });
  return DecorationSet.create(doc, decos);
}

/**
 * The lines of a tagged block are soft line breaks ("\n" in the text): MarkdownViewer reads the tag, the DETAILS
 * summary and the carousel's images line by line. ProseMirror turns such a "\n" into a hard break when it re-reads
 * typed text (HardBreak is the schema's linebreak replacement), which would write "  \n" instead. Turn them back.
 */
function softBreaks(state: import('@tiptap/pm/state').EditorState) {
  const replace: number[] = [];
  const scan = (block: PMNode, pos: number) => {
    block.forEach((child, offset) => { if (child.type.name === 'hardBreak') replace.push(pos + 1 + offset); });
  };
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'blockquote') {
      const first = node.firstChild;
      if (first?.isTextblock && QUOTE_TAG.test(first.textContent)) scan(first, pos + 1);
      return true;
    }
    if (node.type.name === 'paragraph') {
      if (DROP_CAP_TAG.test(node.textContent)) scan(node, pos);
      return false;
    }
    return true;
  });
  if (!replace.length) return null;
  const tr = state.tr;
  for (const at of replace.reverse()) tr.replaceWith(at, at + 1, state.schema.text('\n'));
  return tr;
}

const key = new PluginKey<DecorationSet>('lenoteBlocks');

export const LenoteBlocks = Extension.create({
  name: 'lenoteBlocks',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key,
      state: {
        init: (_, { doc }) => decorate(doc),
        apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old),
      },
      props: { decorations: state => key.getState(state) },
      appendTransaction: (trs, _old, state) => (trs.some(t => t.docChanged) ? softBreaks(state) : null),
    })];
  },
});
