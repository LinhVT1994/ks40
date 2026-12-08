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
