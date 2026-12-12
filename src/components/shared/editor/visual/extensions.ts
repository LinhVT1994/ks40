import { Node, type AnyExtension, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { MarkdownManager } from '@tiptap/markdown';
import { isPlayableVideoSrc } from '@/lib/upload-video';

/*
 * What the visual editor ("Dễ dùng") can show and write back as Markdown: only what Markdown has (no underline,
 * colours or alignment), so an article written here reads the same in the Markdown editor and on the site.
 * Raw HTML blocks (embedded videos, <details>…) are kept as they are, in a box that can be moved or removed
 * but only edited in the Markdown editor.
 */

/** A block of raw HTML from the Markdown, kept byte for byte. */
export const RawHtml = Node.create({
  name: 'rawHtml',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { html: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-raw-html]', getAttrs: el => ({ html: (el as HTMLElement).getAttribute('data-raw-html') ?? '' }) }];
  },
  renderHTML({ node }) {
    return ['div', { 'data-raw-html': node.attrs.html }];
  },
  markdownTokenName: 'html',
  parseMarkdown: token => ({ type: 'rawHtml', attrs: { html: String(token.raw ?? token.text ?? '').trim() } }),
  renderMarkdown: node => String((node as JSONContent).attrs?.html ?? ''),
  addNodeView() {
    return ({ node }) => {
      const html = String(node.attrs.html ?? '');
      const video = html.match(/<iframe[^>]*src="([^"]+)"/i)?.[1];
      const file = html.match(/^<video[^>]*src="([^"]+)"/i)?.[1];
      const uploading = /^<!-- đang tải video \w+ -->$/.test(html);
      const dom = document.createElement('div');
      dom.className = 'lenote-raw-html';
      dom.contentEditable = 'false';
      const label = document.createElement('p');
      label.className = 'lenote-raw-html__label';
      label.textContent = uploading ? 'Đang tải video lên…' : file ? 'Video' : video ? 'Video nhúng' : 'Khối HTML · sửa trong chế độ Markdown';
      dom.append(label);
      if (uploading) return { dom };
      if (file && isPlayableVideoSrc(file)) {
        const player = document.createElement('video');
        player.src = file;
        player.controls = true;
        player.preload = 'metadata';
        player.className = 'lenote-raw-html__video';
        player.style.pointerEvents = 'auto';
        dom.append(player);
      } else if (video && /^https:\/\/(www\.youtube(-nocookie)?\.com|player\.vimeo\.com)\//.test(video)) {
        const frame = document.createElement('iframe');
        frame.src = video;
        frame.setAttribute('allowfullscreen', '');
        frame.className = 'lenote-raw-html__video';
        dom.append(frame);
      } else {
        const code = document.createElement('code');
        code.textContent = html.length > 240 ? `${html.slice(0, 240)}…` : html;
        dom.append(code);
      }
      return { dom };
    };
  },
});

export const VISUAL_EXTENSIONS: AnyExtension[] = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3, 4] },
    underline: false,
    link: {
      openOnClick: false, autolink: true, defaultProtocol: 'https',
      // Links to Lenote's glossary terms: [chữ](glossary:slug).
      isAllowedUri: (url, ctx) => url.startsWith('glossary:') || ctx.defaultValidate(url),
    },
  }),
  Image.configure({ inline: false }),
  TableKit.configure({ table: { resizable: false } }),
  TaskList,
  TaskItem.configure({ nested: true }),
  RawHtml,
];

/*
 * The stock serializer writes every "&" and "<" as an entity and backslash-escapes every "_", "~" and "[", which
 * keeps the meaning but makes the Markdown hard to read and changes untouched articles ("A & B" → "A &amp; B",
 * "~120MB" → "\~120MB"). Escape only what would otherwise be read as markup: an entity-looking "&", a tag-looking
 * "<", "_" at a word edge, "~~", and "]" before "(", "[" or ":".
 */
type Encoder = { codeTypes: Set<string>; encodeTextForMarkdown(text: string, node: JSONContent, parent?: JSONContent): string };
const proto = MarkdownManager.prototype as unknown as Encoder;
proto.encodeTextForMarkdown = function (this: Encoder, text, node, parent) {
  const inCode = (parent?.type != null && this.codeTypes.has(parent.type))
    || (node.marks ?? []).some(m => this.codeTypes.has(typeof m === 'string' ? m : m.type));
  if (inCode) return text;
  return text
    .replace(/&(?=#?[a-zA-Z0-9]+;)/g, '&amp;')
    .replace(/<(?=[a-zA-Z/!?])/g, '&lt;')
    .replace(/[\\`*]/g, '\\$&')
    // "~~" is strikethrough; one "~" (≈) is plain text.
    .replace(/~(?=~)|(?<=~)~/g, '\\~')
    // "[a](b)" or "[a][b]" would become a link: breaking the "](" is enough. A lone "[" stays, so
    // callouts like "[!NOTE]" keep working.
    .replace(/\](?=[([:])/g, '\\]')
    .replace(/_/g, (m, i: number, s: string) => {
      const word = /[\p{L}\p{N}]/u;
      return word.test(s[i - 1] ?? '') && word.test(s[i + 1] ?? '') ? m : '\\_';
    });
};
