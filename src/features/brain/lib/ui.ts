/** The cookie that keeps the Brain sidebar folded or open ("collapsed" | "open"); read on the server, set in the browser. */
export const SIDEBAR_COOKIE = 'brain-sidebar';

/** Memory kinds offered in the form (clients may send others), and their labels. Plain module: server and client use it. */
export const MEMORY_KINDS = ['note', 'decision', 'convention', 'preference', 'fact', 'todo'];
const KIND_LABEL: Record<string, string> = {
  note: 'Ghi chú', decision: 'Quyết định', convention: 'Quy ước', preference: 'Sở thích', fact: 'Sự thật', todo: 'Việc cần làm',
};
export const kindLabel = (k: string) => KIND_LABEL[k] ?? k;

/** Markdown as one plain line of text, for excerpts: no emphasis marks, code ticks, heading or list markers, link URLs. */
export function plainText(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s?)/gm, '')
    .replace(/(\*\*|__|`)(.+?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
}
