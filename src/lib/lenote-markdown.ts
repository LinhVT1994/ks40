import { slugify } from '@/lib/slugify';

/*
 * Lenote's interactive Markdown blocks. Like the callouts, each is a blockquote that starts with a tag:
 *
 *   > [!TABS] Câu hỏi        the reader picks one option; each heading inside is an option
 *   > [!STEPS] Tên phần      numbered steps; each heading inside is a step
 *   > [!LINK]                a link card: an image, a [title](url) and a description
 *   > [!ASK] Câu hỏi         asks the reader; each list item is an answer (several questions: a heading for each)
 *   > [!WHEN] Mac            shown only to readers who answered so: "Mac, Linux" is either, "Mac + Đã quen" is both
 *   > [!COLUMNS] 4          side by side: every image is a cell; for text, --- (or a heading each) parts the columns
 *
 * This rehype plugin turns them into <lenote-*> elements that MarkdownViewer draws. It must run after
 * rehype-sanitize: the element names are ours, so nothing an author types can produce them.
 */

type Hast = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Hast[];
};

const TAG = /^\s*\[!(TABS|STEPS|LINK|ASK|WHEN|COLUMNS)\][^\S\n]*/i;
const HEADING = /^h[1-6]$/;

const isBlank = (n: Hast) => n.type === 'text' && !n.value?.trim();
const textOf = (n: Hast): string => (n.type === 'text' ? n.value ?? '' : (n.children ?? []).map(textOf).join(''));
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const el = (tagName: string, properties: Record<string, unknown>, children: Hast[]): Hast => ({ type: 'element', tagName, properties, children });

/** The first element inside `nodes` with this tag name, at any depth. */
function find(nodes: Hast[], tagName: string): Hast | null {
  for (const n of nodes) {
    if (n.tagName === tagName) return n;
    const inner = find(n.children ?? [], tagName);
    if (inner) return inner;
  }
  return null;
}

/** Text of `nodes` without the elements in `skip`. */
const textWithout = (nodes: Hast[], skip: (Hast | null)[]): string =>
  nodes.map(n => (skip.includes(n) ? '' : n.type === 'text' ? n.value ?? '' : textWithout(n.children ?? [], skip))).join(' ');

/** Split at the headings of the first heading's level: deeper headings stay inside their section. */
function sections(nodes: Hast[]) {
  const level = nodes.find(n => HEADING.test(n.tagName ?? ''))?.tagName;
  const lead: Hast[] = [];
  const parts: { title: string; children: Hast[] }[] = [];
  for (const n of nodes) {
    if (level && n.tagName === level) parts.push({ title: clean(textOf(n)), children: [] });
    else (parts.at(-1)?.children ?? lead).push(n);
  }
  return { lead: lead.filter(n => !isBlank(n)), parts };
}

/** One question's answers. `key` is the same for every block with these options, so they share the reader's choice. */
export type AskQuestion = { title: string; key: string; options: { slug: string; label: string }[] };
/** Every group must hold; a group holds when one of its answers was chosen, or its question is still open. */
export type WhenTest = { key: string; slug: string }[][];

export const choiceKey = (slugs: string[]) => [...slugs].sort().join('|');

type Context = { questions: AskQuestion[]; asks: Hast[]; tests: WhenTest[] };

function question(title: string, nodes: Hast[]): AskQuestion | null {
  const list = nodes.find(n => n.tagName === 'ul' || n.tagName === 'ol');
  const labels = (list?.children ?? []).filter(n => n.tagName === 'li').map(n => clean(textOf(n))).filter(Boolean);
  const options = [...new Map(labels.map(label => [slugify(label), { slug: slugify(label), label }])).values()].filter(o => o.slug);
  return options.length > 1 ? { title, key: choiceKey(options.map(o => o.slug)), options } : null;
}

/** "Mac, Linux + Đã quen" against the page's questions. An answer no question offers is left out: a typo never hides text. */
function readTest(condition: string, questions: AskQuestion[]): WhenTest {
  const find = (label: string) => {
    const slug = slugify(clean(label));
    return questions.filter(q => q.options.some(o => o.slug === slug)).map(q => ({ key: q.key, slug }));
  };
  // The whole text first: an answer may have a comma or a plus of its own.
  const whole = find(condition);
  if (whole.length) return [whole];
  return condition.split(/\s\+\s/).map(group => {
    const one = find(group);
    return one.length ? one : group.split(',').flatMap(find);
  }).filter(group => group.length);
}

function convertWhen(quote: Hast, ctx: Context): Hast | null {
  const body = (quote.children ?? []).filter(n => !isBlank(n));
  const first = body[0];
  const text = first?.tagName === 'p' ? first.children?.[0] : undefined;
  const m = text?.type === 'text' ? text.value?.match(TAG) : null;
  if (!m || !text || m[1].toUpperCase() !== 'WHEN') return null;
  // Only the tag's own line is the condition: text right under it, with no empty line, is content.
  const [condition, ...rest] = (text.value ?? '').slice(m[0].length).split('\n');
  const after = [{ type: 'text', value: rest.join('\n') }, ...(first.children ?? []).slice(1)].filter(n => !isBlank(n) && n.tagName !== 'br');
  const label = clean(condition);
  const children = [...(after.length ? [el('p', {}, after)] : []), ...body.slice(1)];
  if (!label || !children.length) return null;
  const test = readTest(label, ctx.questions);
  if (test.length) ctx.tests.push(test);
  return el('lenote-when', { title: label, dataTest: JSON.stringify(test) }, children);
}

/** A paragraph of nothing but images, as those images. */
function imagesOf(n: Hast): Hast[] | null {
  if (n.tagName === 'img') return [n];
  if (n.tagName !== 'p') return null;
  const inner = (n.children ?? []).filter(c => !isBlank(c) && c.tagName !== 'br');
  return inner.length && inner.every(c => c.tagName === 'img') ? inner : null;
}

function columns(body: Hast[]): Hast | null {
  const first = body[0], text = first.children?.[0];
  const [line, ...under] = (text?.value ?? '').replace(TAG, '').split('\n');
  // Images usually stand right under the tag, in its paragraph.
  const rest: Hast = el('p', {}, [{ type: 'text', value: under.join('\n') }, ...(first.children ?? []).slice(1)]);
  const nodes = [...(rest.children?.some(n => !isBlank(n) && n.tagName !== 'br') ? [rest] : []), ...body.slice(1)];

  let cells: Hast[][] = [[]];
  if (nodes.some(n => n.tagName === 'hr')) {
    for (const n of nodes) { if (n.tagName === 'hr') cells.push([]); else cells.at(-1)?.push(n); }
  } else {
    const level = nodes.find(n => HEADING.test(n.tagName ?? ''))?.tagName;
    if (level) for (const n of nodes) { if (n.tagName === level) cells.push([n]); else cells.at(-1)?.push(n); }
    else cells = nodes.flatMap(n => imagesOf(n) ?? [n]).map(n => [n]);
  }
  cells = cells.filter(c => c.length);
  if (cells.length < 2) return null;

  const wanted = Number(line.match(/\d+/)?.[0]);
  const count = Math.min(4, Math.max(2, wanted || (cells.length > 4 ? 3 : cells.length)));
  const images = cells.map(c => (c.length === 1 ? imagesOf(c[0]) : null));
  if (images.every(i => i?.length === 1)) {
    const photos = images.map(i => ({ src: String(i?.[0].properties?.src ?? ''), alt: String(i?.[0].properties?.alt ?? '') })).filter(p => p.src);
    return photos.length > 1 ? el('lenote-photos', { dataCount: String(count), dataPhotos: JSON.stringify(photos) }, []) : null;
  }
  return el('lenote-columns', { dataCount: String(count) }, cells.map(c => el('lenote-cell', {}, c)));
}

function convert(quote: Hast, ctx: Context): Hast | null {
  const body = (quote.children ?? []).filter(n => !isBlank(n));
  const first = body[0];
  const tagText = first?.tagName === 'p' ? first.children?.[0] : undefined;
  const m = tagText?.type === 'text' ? tagText.value?.match(TAG) : null;
  if (!m || !tagText) return null;
  const type = m[1].toUpperCase();

  if (type === 'COLUMNS') return columns(body);
  if (type === 'WHEN') return null; // once every question is known
  if (type === 'LINK') {
    const a = find(body, 'a');
    const href = String(a?.properties?.href ?? '');
    if (!a || !/^(https?:\/\/|\/(?!\/))/i.test(href)) return null;
    const img = find(body, 'img');
    const src = String(img?.properties?.src ?? '');
    const description = clean(textWithout(body, [a, img]).replace(TAG, ''));
    return el('lenote-link', {
      href,
      title: clean(textOf(a)) || href,
      ...(/^(https:\/\/|\/(?!\/))/i.test(src) && { src }),
      ...(description && { dataDescription: description }),
    }, []);
  }

  const title = clean(textOf(first).replace(TAG, ''));
  const { lead, parts } = sections(body.slice(1));
  if (type === 'ASK') {
    const rest = body.slice(1);
    // One question needs no heading: the block's own title asks it.
    const questions = (parts.length ? parts.map(p => question(p.title, p.children)) : [question(title, rest)]).filter(q => q !== null);
    if (!questions.length) return null;
    ctx.questions.push(...questions);
    const ask = el('lenote-ask', { ...(parts.length && title && { title }), dataQuestions: JSON.stringify(questions) },
      parts.length ? lead : rest.filter(n => n.tagName !== 'ul' && n.tagName !== 'ol'));
    ctx.asks.push(ask);
    return ask;
  }
  // Still being written, no option or step yet: leave it as the quote it is.
  if (!parts.length) return null;

  const seen = new Map<string, number>();
  const items = parts.map((p, i) => {
    const base = p.title ? slugify(p.title) : `muc-${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return el('lenote-section', { title: p.title || `Mục ${i + 1}`, dataSlug: n > 1 ? `${base}-${n}` : base }, p.children);
  });
  return el(type === 'TABS' ? 'lenote-tabs' : 'lenote-steps', { title }, [
    ...(lead.length ? [el('lenote-lead', {}, lead)] : []),
    ...items,
  ]);
}

export function rehypeLenoteBlocks() {
  const walk = (node: Hast, ctx: Context, turn: typeof convert) => {
    node.children = node.children?.map(child => {
      // Inside first, so steps can hold a choice and the other way round.
      walk(child, ctx, turn);
      return (child.tagName === 'blockquote' && turn(child, ctx)) || child;
    });
  };
  return (tree: unknown) => {
    const ctx: Context = { questions: [], asks: [], tests: [] };
    walk(tree as Hast, ctx, convert);
    walk(tree as Hast, ctx, convertWhen);
    // The questions say how much of the article they put away.
    for (const ask of ctx.asks) ask.properties = { ...ask.properties, dataTests: JSON.stringify(ctx.tests) };
  };
}

/* ---------- what the editors insert ---------- */

export const TABS_TEMPLATE = [
  '> [!TABS] Bạn muốn dùng AI nào?', '>',
  '> #### Claude Code', '>', '> Hướng dẫn cho Claude Code', '>',
  '> #### Codex', '>', '> Hướng dẫn cho Codex',
].join('\n');

export const STEPS_TEMPLATE = [
  '> [!STEPS] Các bước thực hiện', '>',
  '> #### Tên bước 1', '>', '> Nội dung bước 1', '>',
  '> #### Tên bước 2', '>', '> Nội dung bước 2',
].join('\n');

export const COLUMNS_TEMPLATE = [
  '> [!COLUMNS] 2', '>', '> Nội dung cột 1', '>', '> ---', '>', '> Nội dung cột 2',
].join('\n');

/** Images as one block: a carousel, or side by side. */
export function imagesBlock(kind: 'CAROUSEL' | 'COLUMNS', images: { name: string; url: string }[]): string {
  const lines = images.map(({ name, url }) => `![${name.replace(/\.[a-z0-9]+$/i, '').replace(/[[\]|]/g, '') || 'ảnh'}](${url})`);
  if (kind === 'COLUMNS' && lines.length === 1) return lines[0];
  const tag = kind === 'CAROUSEL' ? '[!CAROUSEL]' : `[!COLUMNS] ${lines.length > 4 ? 3 : lines.length}`;
  return [tag, ...lines].map(l => `> ${l}`).join('\n');
}

export const ASK_TEMPLATE = [
  '> [!ASK] Bạn dùng máy gì?', '>',
  '> - Mac', '> - Windows',
].join('\n');

/** A part for some readers only, for the first answer the article offers so far. */
export function whenTemplate(article: string): string {
  const answer = article.match(/^ {0,3}> ?\[!ASK\][^\n]*\n(?: {0,3}>[^\n]*\n)*? {0,3}> ?[-*+] +([^\n]+)/im)?.[1].trim() || 'Mac';
  return `> [!WHEN] ${answer}\n>\n> ${WHEN_BODY}`;
}
export const WHEN_BODY = 'Phần này chỉ hiện với người chọn câu trả lời ở trên.';

/** Is `pos` inside a choice, steps or a part for some readers? A block inserted there belongs to that option or step. */
export function inSections(text: string, pos: number): boolean {
  let start = text.lastIndexOf('\n', pos - 1) + 1;
  let top = '';
  while (true) {
    const end = text.indexOf('\n', start);
    const line = text.slice(start, end === -1 ? undefined : end);
    if (!/^ {0,3}>/.test(line)) break;
    top = line;
    if (start === 0) break;
    start = text.lastIndexOf('\n', start - 2) + 1;
  }
  return /^ {0,3}> ?\[!(TABS|STEPS|WHEN|COLUMNS)\]/i.test(top);
}

/** The block as part of a quote. */
export const quoted = (block: string) => block.split('\n').map(l => (l ? `> ${l}` : '>')).join('\n');

export type LinkCard = { url: string; title: string; description?: string; image?: string };

const escapeText = (s: string) => clean(s).replace(/[\\`*_[\]<>&~|]/g, '\\$&');
const escapeUrl = (s: string) => s.replace(/[\s()<>\\]/g, c => (c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c)));

/** The Markdown of a link card. */
export function linkCardBlock({ url, title, description, image }: LinkCard): string {
  return [
    '[!LINK]',
    ...(image ? [`![](${escapeUrl(image)})`] : []),
    `[${escapeText(title)}](${escapeUrl(url)})`,
    ...(description ? [escapeText(description)] : []),
  ].map(l => `> ${l}`).join('\n>\n');
}
