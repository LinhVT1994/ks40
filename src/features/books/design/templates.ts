import type { DesignElement, DesignPage } from './types';

/**
 * Starting points for a new page: a layout with placeholder words and colours the author (or their AI) fills in.
 * Each call makes fresh ids, so a template can be used many times in one chapter.
 */

export const uid = (p = 'e') => `${p}${Math.random().toString(36).slice(2, 9)}`;

type Template = { id: string; label: string; make: () => DesignPage };

type NoId<T> = T extends unknown ? Omit<T, 'id'> : never;
const page = (bg: DesignPage['bg'], elements: NoId<DesignElement>[]): DesignPage =>
  ({ id: uid('p'), bg, elements: elements.map(e => ({ ...e, id: uid() }) as DesignElement) });

export const TEMPLATES: Template[] = [
  {
    id: 'blank', label: 'Trang trắng',
    make: () => page({ color: '#ffffff' }, []),
  },
  {
    id: 'cover', label: 'Bìa chương',
    make: () => page({ gradient: { from: '#ff7a59', via: '#ff9f5a', to: '#ffcf6b', angle: 150 } }, [
      { type: 'text', x: 48, y: 60, w: 504, h: 30, text: 'Chương 1', font: 'sans', size: 15, weight: 700, color: '#ffffff', uppercase: true, letterSpacing: 0.12 },
      { type: 'text', x: 48, y: 100, w: 504, h: 180, text: 'Tên chương\nở đây', font: 'display', size: 64, weight: 800, color: '#ffffff', lineHeight: 1.02, letterSpacing: -0.03 },
      { type: 'text', x: 48, y: 290, w: 440, h: 70, text: 'Một câu giới thiệu ngắn về chương.', font: 'sans', size: 18, color: '#fff7ef', lineHeight: 1.45 },
      { type: 'shape', shape: 'circle', x: 330, y: 470, w: 300, h: 300, fill: '#ffffff', opacity: 0.25 },
      { type: 'shape', shape: 'circle', x: 60, y: 560, w: 160, h: 160, fill: '#ffd166', opacity: 0.9 },
    ]),
  },
  {
    id: 'image-top', label: 'Ảnh trên, chữ dưới',
    make: () => page({ color: '#fffaf3' }, [
      { type: 'shape', shape: 'rect', x: 40, y: 40, w: 520, h: 360, fill: '#ffe1c7', radius: 28 },
      { type: 'text', x: 40, y: 40, w: 520, h: 360, text: 'Bấm vào khung này rồi chọn ảnh ở bảng bên phải', font: 'sans', size: 16, color: '#b0754a', align: 'center', valign: 'middle' },
      { type: 'text', x: 56, y: 430, w: 488, h: 56, text: 'Tiêu đề trang', font: 'serif', size: 32, weight: 700, color: '#2b2d42' },
      { type: 'text', x: 56, y: 496, w: 488, h: 260, text: 'Đoạn văn của trang. Viết vài câu ngắn, mỗi trang một ý chính.\n\nCó thể xuống dòng hai lần để tách đoạn.', font: 'serif', size: 18, color: '#3d3f55', lineHeight: 1.6 },
    ]),
  },
  {
    id: 'full-image', label: 'Ảnh tràn trang',
    make: () => page({ gradient: { from: '#1b1b2f', to: '#3a3a66', angle: 160 } }, [
      { type: 'text', x: 48, y: 56, w: 504, h: 26, text: 'Chủ đề', font: 'sans', size: 14, weight: 700, color: '#ffd166', uppercase: true, letterSpacing: 0.12 },
      { type: 'text', x: 48, y: 88, w: 504, h: 120, text: 'Một câu lớn\nđè lên ảnh', font: 'display', size: 46, weight: 800, color: '#ffffff', lineHeight: 1.05 },
      { type: 'text', x: 48, y: 650, w: 504, h: 110, text: 'Chú thích cho ảnh nền. Chọn ảnh nền ở mục Trang bên phải.', font: 'sans', size: 16, color: '#e9e9f2', bg: 'rgba(27,27,47,0.72)', padding: 18, radius: 18, lineHeight: 1.5 },
    ]),
  },
  {
    id: 'text', label: 'Trang chữ',
    make: () => page({ color: '#ffffff' }, [
      { type: 'text', x: 56, y: 64, w: 400, h: 26, text: 'Mục nhỏ', font: 'sans', size: 14, weight: 700, color: '#3a86ff', uppercase: true, letterSpacing: 0.1 },
      { type: 'text', x: 56, y: 96, w: 488, h: 100, text: 'Tiêu đề của trang', font: 'serif', size: 36, weight: 700, color: '#1f2a44', lineHeight: 1.15 },
      { type: 'text', x: 56, y: 220, w: 488, h: 520, text: 'Đoạn văn đầu tiên.\n\nĐoạn văn thứ hai, có thể **in đậm** hoặc *in nghiêng* vài chữ.\n\n- Một ý trong danh sách\n- Một ý khác', font: 'serif', size: 18, color: '#33415c', lineHeight: 1.65 },
    ]),
  },
  {
    id: 'box', label: 'Hộp màu',
    make: () => page({ color: '#faf6ff' }, [
      { type: 'text', x: 56, y: 64, w: 488, h: 100, text: 'Điều cần nhớ', font: 'serif', size: 36, weight: 700, color: '#3c1f6e' },
      { type: 'text', x: 56, y: 190, w: 488, h: 300, text: '**Ba ý chính**\n\n- Ý thứ nhất\n- Ý thứ hai\n- Ý thứ ba', font: 'sans', size: 18, color: '#3c1f6e', bg: '#ece0ff', padding: 30, radius: 26, lineHeight: 1.55 },
      { type: 'text', x: 56, y: 530, w: 488, h: 200, text: 'Một đoạn giải thích thêm bên dưới hộp.', font: 'serif', size: 18, color: '#4a3a66', lineHeight: 1.6 },
    ]),
  },
  {
    id: 'quote', label: 'Trích dẫn',
    make: () => page({ gradient: { from: '#2b2d42', to: '#1b1b2f', angle: 160 } }, [
      { type: 'text', x: 48, y: 150, w: 140, h: 150, text: '“', font: 'serif', size: 180, weight: 700, color: '#ffd166', lineHeight: 1 },
      { type: 'text', x: 56, y: 300, w: 488, h: 260, text: 'Một câu trích dẫn đáng nhớ, viết nghiêng và đủ lớn để chiếm cả trang.', font: 'serif', size: 30, italic: true, color: '#ffffff', lineHeight: 1.4 },
      { type: 'shape', shape: 'line', x: 56, y: 590, w: 80, h: 4, stroke: '#ffd166', strokeWidth: 4 },
      { type: 'text', x: 56, y: 612, w: 488, h: 30, text: 'Tên người nói', font: 'sans', size: 15, color: '#b9bcd6' },
    ]),
  },
  {
    id: 'swatches', label: 'Lưới ô màu',
    make: () => page({ color: '#ffffff' }, [
      { type: 'text', x: 56, y: 60, w: 488, h: 90, text: 'Tiêu đề lưới', font: 'serif', size: 34, weight: 700, color: '#2b2d42' },
      ...[0, 1, 2, 3].map(i => ({ type: 'shape' as const, shape: 'rect' as const, x: 56 + (i % 2) * 254, y: 180 + Math.floor(i / 2) * 270, w: 234, h: 200, radius: 28, fill: ['#ef476f', '#ffd166', '#06d6a0', '#3a86ff'][i] })),
      ...[0, 1, 2, 3].map(i => ({ type: 'text' as const, x: 56 + (i % 2) * 254, y: 388 + Math.floor(i / 2) * 270, w: 234, h: 50, text: `**Mục ${i + 1}**\nmô tả ngắn`, font: 'sans' as const, size: 14, color: '#3d3f55', lineHeight: 1.4 })),
    ]),
  },
  {
    id: 'flow', label: 'Sơ đồ quy trình',
    make: () => {
      // Boxes first, with their ids, so the arrows can name them.
      const [a, b, c, d, e] = [uid(), uid(), uid(), uid(), uid()];
      const box = { type: 'shape' as const, shape: 'rect' as const, strokeWidth: 2, textSize: 16 };
      const link = (from: string, to: string, extra: object = {}) =>
        ({ id: uid(), type: 'connector' as const, x: 0, y: 0, w: 1, h: 1, from: { id: from, x: 0, y: 0 }, to: { id: to, x: 0, y: 0 }, stroke: '#2b2d42', strokeWidth: 2, ...extra });
      return {
        id: uid('p'), bg: { color: '#fbfbfd' },
        elements: [
          { id: uid(), type: 'text', x: 48, y: 48, w: 504, h: 50, text: 'Quy trình duyệt bài', font: 'serif', size: 32, weight: 700, color: '#1f2a44' },
          { id: uid(), type: 'text', x: 48, y: 100, w: 504, h: 30, text: 'Mỗi hộp là một bước, mũi tên là thứ tự.', font: 'sans', size: 15, color: '#6e6e73' },
          { ...box, id: a, x: 200, y: 160, w: 200, h: 64, radius: 32, fill: '#d8f8ec', stroke: '#06d6a0', text: 'Bắt đầu', textColor: '#03543f' },
          { ...box, id: b, x: 190, y: 284, w: 220, h: 80, radius: 14, fill: '#e3f0ff', stroke: '#3a86ff', text: 'Viết bản nháp', textColor: '#123a7a' },
          { type: 'shape', shape: 'diamond', id: c, x: 200, y: 424, w: 200, h: 140, fill: '#fff1c7', stroke: '#e0a800', strokeWidth: 2, text: 'Đạt yêu cầu?', textSize: 15, textColor: '#6b4d00' },
          { ...box, id: d, x: 450, y: 449, w: 120, h: 90, radius: 14, fill: '#ffe3ea', stroke: '#ef476f', text: 'Sửa lại', textColor: '#7a1631' },
          { ...box, id: e, x: 200, y: 624, w: 200, h: 64, radius: 32, fill: '#d8f8ec', stroke: '#06d6a0', text: 'Đăng bài', textColor: '#03543f' },
          link(a, b), link(b, c),
          link(c, e, { label: 'Có' }),
          link(c, d, { label: 'Không' }),
          link(d, b, { route: 'elbow', dashed: true }),
        ],
      } satisfies DesignPage;
    },
  },
  {
    id: 'tree', label: 'Cây quyết định',
    make: () => decisionTree({
      title: 'Cây quyết định', kicker: 'Chọn thế nào?',
      root: 'Câu hỏi chính?',
      yes: { question: 'Câu hỏi A?', yes: 'Kết quả 1', no: 'Kết quả 2' },
      no: { question: 'Câu hỏi B?', yes: 'Kết quả 3', no: 'Kết quả 4' },
    }),
  },
  {
    id: 'end', label: 'Trang kết',
    make: () => page({ color: '#ffffff' }, [
      { type: 'shape', shape: 'circle', x: 210, y: 210, w: 180, h: 180, fill: '#06d6a0' },
      { type: 'shape', shape: 'circle', x: 160, y: 290, w: 90, h: 90, fill: '#ffd166' },
      { type: 'shape', shape: 'circle', x: 360, y: 180, w: 60, h: 60, fill: '#ef476f' },
      { type: 'text', x: 60, y: 440, w: 480, h: 60, text: 'Hết chương', font: 'display', size: 40, weight: 800, color: '#1d1d1f', align: 'center' },
      { type: 'text', x: 80, y: 510, w: 440, h: 120, text: 'Một lời nhắn ngắn cho người đọc.', font: 'sans', size: 16, color: '#6e6e73', align: 'center', lineHeight: 1.55 },
    ]),
  },
];

/**
 * A two-level decision tree: a question, two follow-up questions, four answers. The links bend once (down, then
 * across), the way a tree is drawn, and carry "Có" and "Không".
 */
export function decisionTree(t: {
  title: string; kicker: string; note?: string; root: string;
  yes: { question: string; yes: string; no: string };
  no: { question: string; yes: string; no: string };
}): DesignPage {
  const id = () => uid();
  const [r, a, b, a1, a2, b1, b2] = [id(), id(), id(), id(), id(), id(), id()];
  const ask = { type: 'shape' as const, shape: 'diamond' as const, fill: '#fff1c7', stroke: '#e0a800', strokeWidth: 1.5, textSize: 12, textColor: '#5c4200' };
  const leaf = (n: number) => ({ type: 'shape' as const, shape: 'rect' as const, radius: 12, strokeWidth: 1.5, textSize: 12, textWeight: 600 as const,
    fill: ['#d8f8ec', '#e3f0ff', '#ece0ff', '#ffe3ea'][n], stroke: ['#06d6a0', '#3a86ff', '#8338ec', '#ef476f'][n], textColor: ['#03543f', '#123a7a', '#3c1f6e', '#7a1631'][n] });
  const link = (from: string, to: string, label: string) => ({ id: id(), type: 'connector' as const, x: 0, y: 0, w: 1, h: 1,
    from: { id: from, x: 0, y: 0 }, to: { id: to, x: 0, y: 0 }, route: 'elbow' as const, stroke: '#2b2d42', strokeWidth: 1.5, label });
  return {
    id: uid('p'), bg: { color: '#fbfbfd' },
    elements: [
      { id: id(), type: 'text', x: 56, y: 56, w: 488, h: 24, text: t.kicker, font: 'sans', size: 13, weight: 700, color: '#3a86ff', uppercase: true, letterSpacing: 0.12 },
      { id: id(), type: 'text', x: 56, y: 84, w: 488, h: 50, text: t.title, font: 'serif', size: 34, weight: 700, color: '#1f2a44' },
      { ...ask, id: r, x: 205, y: 170, w: 190, h: 90, text: t.root },
      { ...ask, id: a, x: 85, y: 310, w: 150, h: 84, text: t.yes.question },
      { ...ask, id: b, x: 365, y: 310, w: 150, h: 84, text: t.no.question },
      { ...leaf(0), id: a1, x: 36, y: 450, w: 104, h: 56, text: t.yes.yes },
      { ...leaf(1), id: a2, x: 176, y: 450, w: 104, h: 56, text: t.yes.no },
      { ...leaf(2), id: b1, x: 316, y: 450, w: 104, h: 56, text: t.no.yes },
      { ...leaf(3), id: b2, x: 456, y: 450, w: 104, h: 56, text: t.no.no },
      link(r, a, 'Có'), link(r, b, 'Không'),
      link(a, a1, 'Có'), link(a, a2, 'Không'),
      link(b, b1, 'Có'), link(b, b2, 'Không'),
      ...(t.note ? [{ id: id(), type: 'text' as const, x: 56, y: 560, w: 488, h: 180, text: t.note, font: 'serif' as const, size: 16, color: '#33415c', lineHeight: 1.6 }] : []),
    ],
  };
}
