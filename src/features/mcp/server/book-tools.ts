import 'server-only';

import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { slugify } from '@/lib/slugify';
import { allowApiRequest } from '@/lib/rate-limit';
import { sniffImage, storeImage } from '@/lib/image-store';
import { parseDesign, PAGE_H, PAGE_W, type BookDesign, type DesignPage } from '@/features/books/design/types';
import { saveChapterDesign } from '@/features/books/server/design';
import { ToolInputError, optInt, optString, reqString, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { fetchRemoteImage } from './remote-image';
import { clip } from './format';

/*
 * Books designed page by page, from Claude: the author's AI reads a chapter and lays it out as coloured pages with
 * pictures, text boxes and diagrams; the author then polishes it in the studio. The same design format and checks as
 * the studio (features/books/design), saved through the same function. Pictures from the web are copied to Lenote so
 * a page never loses them. An admin may design any book, other writers their own.
 */

const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
const IMAGES_PER_CALL = 24;
const RATE = { limit: 60, windowMs: 60 * 60_000 };
const CONTENT_MAX = 40_000;

const GUIDE = `# Thiết kế sách theo trang trên Lenote

Mỗi chương thiết kế là một danh sách trang. Mỗi trang có kích thước cố định ${PAGE_W} × ${PAGE_H} đơn vị (ngang × dọc, tỉ lệ 3:4); người đọc thấy trang được phóng to thu nhỏ theo màn hình, bố cục giữ nguyên. Toạ độ x, y tính từ góc trên bên trái, cùng w (rộng), h (cao) theo đơn vị trang.

## Trang
{ "bg": Nền, "elements": [ ...phần tử, vẽ theo thứ tự, phần tử sau nằm trên ] }
Nền: { "color": "#fffaf3" } hoặc { "gradient": { "from": "#ff7a59", "via": "#ff9f5a", "to": "#ffcf6b", "angle": 150 } } hoặc thêm "image": { "src": "https://…", "fit": "cover"|"contain", "opacity": 0.4 }.
Màu: #rgb, #rrggbb, #rrggbbaa, rgb()/rgba()/hsl().

## Phần tử (mọi phần tử có x, y, w, h; tuỳ chọn "id", "rotate" độ, "opacity" 0–1)
- Chữ: { "type": "text", "text": "…", "font": "serif"|"sans"|"display"|"mono", "size": 18, "weight": 400–800, "color", "align": "left"|"center"|"right", "valign": "top"|"middle"|"bottom", "lineHeight": 1.6, "letterSpacing": 0.1 (em), "italic", "uppercase", "bg" (màu hộp), "padding", "radius" }
  Trong "text": dòng trống tách đoạn, dòng bắt đầu "- " thành danh sách, **đậm**, *nghiêng*. Không có HTML.
- Ảnh: { "type": "image", "src": "https://…" hoặc "/uploads/…", "alt": "mô tả", "fit": "cover"|"contain", "radius", "shadow": true, "caption" }
- Hình: { "type": "shape", "shape": "rect"|"circle"|"diamond"|"line", "fill", "stroke", "strokeWidth", "radius", "text" (chữ giữa hình), "textColor", "textSize", "textWeight", "font" }
- Đường nối (sơ đồ): { "type": "connector", "from": { "id": "id-hình-đầu", "x": 0, "y": 0 }, "to": { "id": "id-hình-cuối", "x": 0, "y": 0 }, "route": "straight"|"elbow"|"curve", "stroke", "strokeWidth", "dashed", "startHead"/"endHead": "arrow"|"dot"|"none" (mặc định cuối là mũi tên), "label": "Có" }
  Đầu có "id" thì bám vào hình đó (đặt "id" cho hình, ví dụ "b1"); không có "id" thì là điểm x, y tự do.
- Công thức / hình LaTeX: { "type": "math", "tex": "…", "size": 22, "color", "align": "left"|"center"|"right", "alt": "mô tả" }
  * Công thức (như trong $$…$$, ví dụ "\\sum_{k=1}^n k = \\frac{n(n+1)}{2}", aligned, pmatrix): hiện thành chữ thật, rõ nét. "size" là cỡ chữ.
  * Hình: "tex" có \\begin{tikzpicture}, \\begin{tabular} hoặc \\begin{tcolorbox} — Lenote dịch bằng LaTeX thật khi lưu thành SVG, đặt vừa trong khung (w, h). Lỗi dịch được báo kèm trang và dòng. Chỉ phần vẽ, không \\documentclass; không đọc tệp, không \\input/\\includegraphics.
    Đã nạp sẵn tikz (positioning, arrows.meta, shapes, calc, matrix…), amsmath, booktabs và các kiểu theo màu Lenote: buoc (ô bước, xanh), cauhoi (hình thoi vàng), ketqua (ô xanh lá), ghichu (tím), canhbao (đỏ), noi (mũi tên), nhan (chữ trên đường); màu lnblue, lngreen, lnyellow, lnviolet, lnred, lnline. Dùng các kiểu này để hình khớp phong cách sách.
    Ví dụ: "\\begin{tikzpicture}[node distance=7mm] \\node[buoc] (a) {Ý tưởng}; \\node[ketqua, right=of a] (b) {Xuất bản}; \\draw[noi] (a) -- (b); \\end{tikzpicture}"
  * Trong phần tử chữ, viết $x^2$ để chèn công thức giữa câu.

## Cỡ chữ gợi ý
Thân bài 16–19, tiêu đề trang 30–40, tiêu đề bìa 52–68, nhãn nhỏ 12–14 (IN HOA, letterSpacing 0.1). Chừa lề khoảng 48–56. Một dòng chữ cao khoảng size × lineHeight; hộp chữ phải đủ cao, chữ tràn sẽ bị cắt.

## Cách làm tốt
- Một trang một ý: bìa chương, rồi các trang nội dung xen ảnh, hộp màu, trích dẫn, sơ đồ; kết bằng trang tóm tắt.
- Mỗi trang dưới ~120 chữ thân bài. Bảng màu 2–3 màu chủ đạo, dùng lại xuyên suốt chương.
- Ảnh: dùng link https công khai (Lenote tự sao về) hoặc ảnh đã tải bằng upload_image / create_image_upload_link. Luôn có "alt".
- Sơ đồ: hộp "rect" bo góc cho bước, "diamond" cho câu hỏi, "connector" nối theo id; xếp hộp cách nhau 60–80 đơn vị. Sơ đồ nhiều nhánh, đồ thị hàm số, hình hình học thì dùng hình LaTeX (TikZ).
- Toán: công thức riêng một dòng dùng "math"; công thức ngắn giữa câu viết $…$ trong chữ.

## Ví dụ một trang
{ "bg": { "color": "#ffffff" }, "elements": [
  { "type": "text", "x": 56, "y": 64, "w": 488, "h": 26, "text": "Khoảng cách", "font": "sans", "size": 14, "weight": 700, "color": "#3a86ff", "uppercase": true, "letterSpacing": 0.1 },
  { "type": "text", "x": 56, "y": 96, "w": 488, "h": 90, "text": "Gần thì cùng nhóm", "font": "serif", "size": 36, "weight": 700, "color": "#1f2a44" },
  { "type": "image", "x": 56, "y": 200, "w": 488, "h": 260, "src": "https://…", "alt": "Hai thẻ cách nhau 24", "radius": 20 },
  { "type": "text", "x": 56, "y": 490, "w": 488, "h": 250, "text": "Đoạn văn…\\n\\n- Ý một\\n- Ý hai", "font": "serif", "size": 18, "lineHeight": 1.6, "color": "#33415c" }
] }`;

type BookRef = { id: string; title: string; slug: string; authorId: string };

export function bookTools(viewer: Viewer): Tool[] {
  const isAdmin = viewer.role === 'ADMIN';
  const studioUrl = (bookId: string, chapterId: string) => `${SITE_URL}/admin/books/${bookId}/chapters/${chapterId}/design`;
  const readUrl = (bookSlug: string, chapterSlug: string) => `${SITE_URL}/read/${bookSlug}/${chapterSlug}`;
  const links = (book: BookRef, ch: { id: string; slug: string }) => [
    `- Xem như người đọc: ${readUrl(book.slug, ch.slug)}`,
    isAdmin ? `- Sửa tiếp trong Studio sách: ${studioUrl(book.id, ch.id)}` : null,
  ].filter(Boolean).join('\n');

  const mayEdit = (b: { authorId: string }) => isAdmin || b.authorId === viewer.id;

  async function findBook(ref: string): Promise<BookRef> {
    const key = ref.match(/\/books\/([^/?#]+)/)?.[1] ?? ref.trim();
    const book = await db.book.findFirst({ where: { OR: [{ id: key }, { slug: key }] }, select: { id: true, title: true, slug: true, authorId: true } });
    if (!book || !mayEdit(book)) throw new ToolInputError(`Không tìm thấy sách "${ref}" trong số sách bạn được sửa. Dùng list_my_books để xem.`);
    return book;
  }

  async function findChapter(args: Record<string, unknown>) {
    const ref = reqString(args, 'chapter', 400);
    const m = ref.match(/\/(?:books|read)\/([^/?#]+)\/([^/?#]+)/);
    const byLink = m ? { book: { slug: decodeURIComponent(m[1]) }, slug: decodeURIComponent(m[2]) } : null;
    const bookRef = optString(args, 'book', 400);
    const where = byLink ?? (bookRef
      ? { book: { OR: [{ id: bookRef }, { slug: bookRef }] }, OR: [{ id: ref }, { slug: ref }] }
      : { id: ref });
    const ch = await db.chapter.findFirst({
      where,
      select: { id: true, title: true, slug: true, order: true, content: true, design: true, latex: true, isFree: true, book: { select: { id: true, title: true, slug: true, authorId: true } } },
    });
    if (!ch || !mayEdit(ch.book)) throw new ToolInputError(`Không tìm thấy chương "${ref}" trong sách bạn được sửa. Truyền id chương, hoặc "book" + slug chương, hoặc link chương.`);
    return ch;
  }

  /** Pictures on other sites are copied to Lenote, so a page keeps them if the other site moves or blocks them. */
  async function importImages(pages: unknown[]): Promise<string[]> {
    const notes: string[] = [];
    const own = new URL(SITE_URL).host;
    const seen = new Map<string, string | null>();
    const slots: { holder: Record<string, unknown>; key: string }[] = [];
    for (const p of pages) {
      if (!p || typeof p !== 'object') continue;
      const page = p as Record<string, unknown>;
      const bg = page.bg as Record<string, unknown> | undefined;
      if (bg?.image && typeof bg.image === 'object') slots.push({ holder: bg.image as Record<string, unknown>, key: 'src' });
      if (Array.isArray(page.elements)) for (const e of page.elements) {
        if (e && typeof e === 'object' && (e as Record<string, unknown>).type === 'image') slots.push({ holder: e as Record<string, unknown>, key: 'src' });
      }
    }
    for (const { holder, key } of slots) {
      const src = holder[key];
      if (typeof src !== 'string' || !/^https:\/\//.test(src)) continue;
      try { if (new URL(src).host === own) { holder[key] = new URL(src).pathname; continue; } } catch { continue; }
      if (!seen.has(src)) {
        if (seen.size >= IMAGES_PER_CALL) { notes.push(`Quá ${IMAGES_PER_CALL} ảnh mới trong một lần: ${src} giữ link gốc.`); seen.set(src, null); }
        else if (!(await allowApiRequest('mcp-image', viewer.id, RATE.limit, RATE.windowMs))) { notes.push(`Đã tải quá nhiều ảnh trong một giờ: ${src} giữ link gốc.`); seen.set(src, null); }
        else {
          try {
            const buf = await fetchRemoteImage(src, IMAGE_MAX_BYTES);
            const type = sniffImage(buf);
            if (!type) throw new Error('không phải ảnh JPEG, PNG, WebP hay GIF');
            seen.set(src, await storeImage(buf, type));
          } catch (err) {
            notes.push(`Không sao được ảnh ${src} về Lenote (${(err as Error).message}); trang vẫn dùng link gốc.`);
            seen.set(src, null);
          }
        }
      }
      const stored = seen.get(src);
      if (stored) holder[key] = stored;
    }
    return notes;
  }

  /** What parseDesign left out, so the AI can fix it. */
  function dropped(raw: unknown[], design: BookDesign): string[] {
    const notes: string[] = [];
    raw.forEach((p, i) => {
      const sent = p && typeof p === 'object' && Array.isArray((p as { elements?: unknown }).elements) ? (p as { elements: unknown[] }).elements.length : 0;
      const kept = design.pages[i]?.elements.length ?? 0;
      if (sent > kept) notes.push(`Trang ${i + 1}: bỏ ${sent - kept} phần tử không hợp lệ (thiếu chữ/ảnh, link ảnh không phải https, kiểu lạ, hoặc quá 120 phần tử).`);
    });
    return notes;
  }

  function summary(design: BookDesign) {
    return design.pages.map((p, i) => {
      const words = p.elements.map(e => (e.type === 'text' ? e.text : e.type === 'shape' ? e.text ?? '' : e.type === 'connector' ? e.label ?? '' : e.alt ?? ''))
        .join(' ').replace(/\s+/g, ' ').trim();
      const kinds = p.elements.reduce<Record<string, number>>((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {});
      return `${i + 1}. ${clip(words, 70) || '(không chữ)'} · ${Object.entries(kinds).map(([k, n]) => `${n} ${({ text: 'chữ', image: 'ảnh', shape: 'hình', connector: 'nối', math: 'LaTeX' } as Record<string, string>)[k]}`).join(', ')}`;
    }).join('\n');
  }

  /** `fresh`: the pages sent in this call, whose pictures are copied over (the others were, when they came). */
  async function save(ch: { id: string; slug: string; book: BookRef }, pages: unknown[], fresh: unknown[], before: string[] = []) {
    const notes = [...before, ...(await importImages(fresh))];
    const parsed = parseDesign({ pages });
    if (!parsed) throw new ToolInputError('Thiết kế cần ít nhất một trang hợp lệ. Đọc get_book_design_guide.');
    notes.push(...dropped(pages, parsed));
    const r = await saveChapterDesign(ch.id, parsed);
    if (!r.success) throw new ToolInputError(r.error);
    notes.push(...(r.warnings ?? []).map(w => `${w} — sửa mã rồi gửi lại trang đó.`));
    const design = r.design!;
    return text([
      `Đã lưu ${design.pages.length} trang cho chương "${(ch as { title?: string }).title ?? ch.slug}".`,
      links(ch.book, ch), '',
      '## Các trang', summary(design),
      notes.length ? `\n## Cần xem lại\n${notes.map(n => `- ${n}`).join('\n')}` : '',
    ].join('\n'));
  }

  const pagesOf = (ch: { design: unknown }): DesignPage[] => parseDesign(ch.design)?.pages ?? [];
  const rawPages = (args: Record<string, unknown>, key = 'pages') => {
    const v = args[key];
    if (!Array.isArray(v) || v.length === 0) throw new ToolInputError(`"${key}" phải là mảng trang, ít nhất một trang.`);
    if (v.length > 60) throw new ToolInputError('Mỗi lần gửi tối đa 60 trang; gửi tiếp bằng mode "append".');
    return structuredClone(v) as unknown[];
  };
  const chapterProps = {
    chapter: { type: 'string', description: 'Id chương (từ list_my_books), hoặc link chương (…/books/<sách>/<chương>), hoặc slug chương kèm "book".' },
    book: { type: 'string', description: 'Id hoặc slug sách, khi "chapter" là slug.' },
  };

  const guide: Tool = {
    name: 'get_book_design_guide',
    title: 'Cách thiết kế trang sách',
    annotations: { readOnlyHint: true },
    description: 'Định dạng trang sách thiết kế trên Lenote (kích thước trang, chữ, ảnh, hình, sơ đồ, công thức và hình LaTeX, màu) kèm gợi ý và ví dụ. Đọc một lần trước khi gọi design_chapter hay edit_chapter_page.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() { return text(GUIDE); },
  };

  const listBooks: Tool = {
    name: 'list_my_books',
    title: 'Sách của tôi',
    annotations: { readOnlyHint: true },
    description: isAdmin
      ? 'Mọi cuốn sách trên Lenote (bạn là quản trị viên) và các chương của chúng: chương nào viết bằng Markdown, chương nào đã thiết kế theo trang.'
      : 'Các cuốn sách bạn là tác giả và các chương của chúng: chương nào viết bằng Markdown, chương nào đã thiết kế theo trang.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Lọc theo tên sách.' } }, additionalProperties: false },
    async run(args) {
      const q = optString(args, 'query', 100);
      const books = await db.book.findMany({
        where: { ...(isAdmin ? {} : { authorId: viewer.id }), ...(q ? { title: { contains: q, mode: 'insensitive' as const } } : {}) },
        orderBy: { updatedAt: 'desc' }, take: 30,
        select: { id: true, title: true, slug: true, published: true, chapters: { orderBy: { order: 'asc' }, select: { id: true, title: true, slug: true, order: true, isFree: true, design: true, latex: true, readTime: true } } },
      });
      if (!books.length) return text(q ? `Không có sách nào khớp "${q}".` : 'Bạn chưa có cuốn sách nào.');
      return text(books.map(b => [
        `# ${b.title}${b.published ? '' : ' (chưa xuất bản)'}`,
        `id: ${b.id} · slug: ${b.slug}`,
        ...b.chapters.map(c => {
          const pages = parseDesign(c.design)?.pages.length;
          return `${c.order}. ${c.title} — id: ${c.id} · ${c.latex ? `LaTeX, ${pages ?? 0} trang` : pages ? `thiết kế ${pages} trang` : `Markdown, ~${c.readTime} phút đọc`}${c.isFree ? ' · miễn phí' : ''}`;
        }),
        b.chapters.length ? '' : '(chưa có chương)',
      ].join('\n')).join('\n\n'));
    },
  };

  const getChapter: Tool = {
    name: 'get_book_chapter',
    title: 'Đọc một chương sách',
    annotations: { readOnlyHint: true },
    description: 'Nội dung một chương sách bạn được sửa: văn bản (Markdown) để làm nguồn thiết kế, và thiết kế hiện có (JSON các trang) nếu chương đã được thiết kế.',
    inputSchema: { type: 'object', properties: chapterProps, required: ['chapter'], additionalProperties: false },
    async run(args) {
      const ch = await findChapter(args);
      const design = parseDesign(ch.design);
      return text([
        `# ${ch.title}`,
        `Sách: ${ch.book.title} · chương ${ch.order} · id: ${ch.id}`,
        links(ch.book, ch), '',
        design ? `## Thiết kế hiện có (${design.pages.length} trang)\n\`\`\`json\n${JSON.stringify(design.pages)}\n\`\`\`` : '## Chưa thiết kế theo trang',
        '', '## Văn bản', clip(ch.content || '(trống)', CONTENT_MAX),
      ].join('\n'));
    },
  };

  const designChapter: Tool = {
    name: 'design_chapter',
    title: 'Thiết kế chương theo trang',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    description: 'Lưu thiết kế theo trang cho một chương sách: mode "replace" (mặc định) thay toàn bộ trang cũ, "append" nối thêm vào cuối. Mỗi trang là { bg, elements } theo get_book_design_guide. Ảnh từ link https được tự sao về Lenote. Chương đang viết Markdown sẽ chuyển sang hiển thị theo trang (văn bản cũ được thay bằng chữ trên các trang), nên hỏi người dùng trước khi thay một chương đã có nội dung.',
    inputSchema: {
      type: 'object',
      properties: {
        ...chapterProps,
        pages: { type: 'array', items: { type: 'object' }, description: 'Các trang, theo thứ tự.' },
        mode: { type: 'string', enum: ['replace', 'append'] },
      },
      required: ['chapter', 'pages'],
      additionalProperties: false,
    },
    async run(args) {
      const ch = await findChapter(args);
      const mode = optString(args, 'mode', 10) ?? 'replace';
      if (!['replace', 'append'].includes(mode)) throw new ToolInputError('"mode" là "replace" hoặc "append".');
      const incoming = rawPages(args);
      const pages = mode === 'append' ? [...pagesOf(ch), ...incoming] : incoming;
      const before = mode === 'replace' && !ch.design && ch.content.trim() ? ['Chương này trước là Markdown; văn bản cũ đã được thay bằng chữ trên các trang.'] : [];
      return save(ch, pages, incoming, before);
    },
  };

  const editPage: Tool = {
    name: 'edit_chapter_page',
    title: 'Sửa một trang sách',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    description: 'Sửa một trang của chương đã thiết kế, không gửi lại cả chương: "replace" thay trang số "index", "insert" chèn "page" vào trước trang "index" (index lớn hơn số trang thì thêm cuối), "delete" xoá trang "index", "move" chuyển trang "index" tới vị trí "to". Số trang tính từ 1. Đọc trang hiện có bằng get_book_chapter.',
    inputSchema: {
      type: 'object',
      properties: {
        ...chapterProps,
        action: { type: 'string', enum: ['replace', 'insert', 'delete', 'move'] },
        index: { type: 'integer', minimum: 1 },
        to: { type: 'integer', minimum: 1 },
        page: { type: 'object', description: 'Trang mới { bg, elements }, cho replace và insert.' },
      },
      required: ['chapter', 'action', 'index'],
      additionalProperties: false,
    },
    async run(args) {
      const ch = await findChapter(args);
      const pages: unknown[] = pagesOf(ch);
      const fresh: unknown[] = [];
      const action = reqString(args, 'action', 10);
      const n = pages.length;
      const index = optInt(args, 'index', 1, 1000, 1) - 1;
      const page = () => {
        const p = args.page;
        if (!p || typeof p !== 'object' || Array.isArray(p)) throw new ToolInputError('Thiếu "page" ({ bg, elements }).');
        const copy = structuredClone(p);
        fresh.push(copy);
        return copy;
      };
      if (action !== 'insert' && index >= n) throw new ToolInputError(n ? `Chương có ${n} trang; "index" từ 1 đến ${n}.` : 'Chương chưa có trang nào: dùng design_chapter.');
      if (action === 'replace') pages[index] = page();
      else if (action === 'insert') pages.splice(Math.min(index, n), 0, page());
      else if (action === 'delete') {
        if (n <= 1) throw new ToolInputError('Không xoá trang cuối cùng. Muốn bỏ thiết kế, hãy sửa chương trên web.');
        pages.splice(index, 1);
      } else if (action === 'move') {
        const to = optInt(args, 'to', 1, n, n) - 1;
        const [p] = pages.splice(index, 1);
        pages.splice(to, 0, p);
      } else throw new ToolInputError('"action" là replace, insert, delete hoặc move.');
      return save(ch, pages, fresh);
    },
  };

  const createChapter: Tool = {
    name: 'create_book_chapter',
    title: 'Thêm chương sách',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Thêm một chương mới vào cuối cuốn sách (hoặc ở vị trí "order"), sẵn để thiết kế theo trang: gửi "pages" luôn, hoặc gọi design_chapter sau. Chương mới chỉ dành cho người mua sách, trừ khi is_free.',
    inputSchema: {
      type: 'object',
      properties: {
        book: { type: 'string', description: 'Id, slug hoặc link sách.' },
        title: { type: 'string' },
        order: { type: 'integer', minimum: 1, description: 'Vị trí; bỏ trống để thêm cuối.' },
        is_free: { type: 'boolean', description: 'Ai cũng đọc được.' },
        pages: { type: 'array', items: { type: 'object' }, description: 'Các trang thiết kế, tuỳ chọn.' },
      },
      required: ['book', 'title'],
      additionalProperties: false,
    },
    async run(args) {
      const book = await findBook(reqString(args, 'book', 400));
      const title = reqString(args, 'title', 200);
      const last = await db.chapter.findFirst({ where: { bookId: book.id }, orderBy: { order: 'desc' }, select: { order: true } });
      const end = (last?.order ?? 0) + 1;
      const order = Math.min(optInt(args, 'order', 1, end, end), end);
      const base = slugify(title) || 'chuong';
      let slug = base;
      for (let i = 2; await db.chapter.findUnique({ where: { bookId_slug: { bookId: book.id, slug } }, select: { id: true } }); i++) slug = `${base}-${i}`;
      const ch = await db.$transaction(async tx => {
        // Make room at "order": shift the chapters after it, last first, so (bookId, order) stays unique.
        const after = await tx.chapter.findMany({ where: { bookId: book.id, order: { gte: order } }, orderBy: { order: 'desc' }, select: { id: true, order: true } });
        for (const c of after) await tx.chapter.update({ where: { id: c.id }, data: { order: c.order + 1 } });
        return tx.chapter.create({ data: { bookId: book.id, title, slug, order, content: '', isFree: args.is_free === true, readTime: 1 }, select: { id: true, slug: true, title: true } });
      });
      if (Array.isArray(args.pages) && args.pages.length) { const pages = rawPages(args); return save({ ...ch, book }, pages, pages); }
      return text(`Đã thêm chương "${title}" (chương ${order}, id: ${ch.id}) vào "${book.title}". Gọi design_chapter với chapter "${ch.id}" để thiết kế các trang.\n${links(book, ch)}`);
    },
  };

  return [guide, listBooks, getChapter, designChapter, editPage, createChapter];
}
