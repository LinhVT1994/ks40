/**
 * The board's picture library: hand-drawn shapes to put on a free board, as big as one likes. Each is drawn in a
 * 100 × 100 box, in strokes (`s`) and fills (`f`) of its own colours; given an ink instead, it is drawn in that, its
 * fills a light wash of it.
 */
export type StickerPath = { d: string; s?: string; f?: string; w?: number };
export type Sticker = { key: string; name: string; group: string; paths: StickerPath[] };

const SKY = '#3b82f6', SKY_F = '#dbeafe', GREY = '#64748b', SUN = '#f59e0b', SUN_F = '#fde68a', LEAF = '#16a34a', LEAF_F = '#bbf7d0';
const WOOD = '#92400e', WOOD_F = '#fcd9a8', ROSE = '#e11d48', ROSE_F = '#fecdd3', INK = '#334155', SNOW = '#0ea5e9', VIOLET = '#7c3aed';

export const STICKER_GROUPS = [
  { key: 'sky', name: 'Trời' },
  { key: 'nature', name: 'Cây cỏ' },
  { key: 'things', name: 'Đồ vật' },
  { key: 'marks', name: 'Ký hiệu' },
] as const;

export const STICKERS: Sticker[] = [
  { key: 'cloud', name: 'Mây', group: 'sky', paths: [
    { d: 'M24 72c-13 .5-17-17-4-21-3-14 13-22 23-13 4-14 25-16 30-2 13-3 21 12 13 21 5 9-4 16-12 15z', s: SKY, f: SKY_F },
    { d: 'M33 58c3 3 8 3 11 0', s: SKY, w: 2.4 },
  ] },
  { key: 'rain', name: 'Mây mưa', group: 'sky', paths: [
    { d: 'M24 58c-12 .5-15-15-3-18-2-12 12-19 21-11 4-13 23-14 27-2 12-2 19 11 12 19 4 8-4 13-11 12z', s: GREY, f: '#e2e8f0' },
    { d: 'M32 68l-4 10M48 68l-4 12M64 68l-4 10M40 84l-2 5M56 84l-2 6', s: SKY },
  ] },
  { key: 'wind', name: 'Gió', group: 'sky', paths: [
    { d: 'M8 38h52c12 0 15-15 3-17-8-1-11 7-7 11', s: GREY },
    { d: 'M14 54h64c12 0 15 16 3 18-8 1-10-7-6-10', s: GREY },
    { d: 'M20 70h30', s: GREY },
    { d: 'M6 46h18', s: GREY, w: 2.4 },
  ] },
  { key: 'sun', name: 'Mặt trời', group: 'sky', paths: [
    { d: 'M50 31c11-1 19 8 19 19s-9 19-20 19-18-9-18-19 8-18 19-19z', s: SUN, f: SUN_F },
    { d: 'M50 8v11M50 81v11M8 50h11M81 50h11M20 20l8 8M72 72l8 8M80 20l-8 8M28 72l-8 8', s: SUN },
    { d: 'M43 47v1M57 47v1M43 56c4 4 10 4 14 0', s: WOOD, w: 2.6 },
  ] },
  { key: 'moon', name: 'Trăng sao', group: 'sky', paths: [
    { d: 'M58 14c-18 4-28 22-22 39s25 26 42 18c-18-2-30-18-27-34 1-9 3-16 7-23z', s: VIOLET, f: '#ede9fe' },
    { d: 'M78 22l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM80 52l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z', s: SUN, f: SUN_F, w: 2.2 },
  ] },
  { key: 'rainbow', name: 'Cầu vồng', group: 'sky', paths: [
    { d: 'M10 74c0-24 18-42 40-42s40 18 40 42', s: '#ef4444', w: 5 },
    { d: 'M20 74c0-18 13-32 30-32s30 14 30 32', s: '#f59e0b', w: 5 },
    { d: 'M30 74c0-12 9-22 20-22s20 10 20 22', s: '#22c55e', w: 5 },
    { d: 'M40 74c0-6 4-11 10-11s10 5 10 11', s: SKY, w: 5 },
  ] },
  { key: 'snow', name: 'Bông tuyết', group: 'sky', paths: [
    { d: 'M50 10v80M15 30l70 40M85 30L15 70', s: SNOW },
    { d: 'M42 16l8 8 8-8M42 84l8-8 8 8M18 40l11-3-3-11M82 60l-11 3 3 11M82 40l-11-3 3-11M18 60l11 3-3 11', s: SNOW, w: 2.6 },
  ] },
  { key: 'bolt', name: 'Tia chớp', group: 'sky', paths: [
    { d: 'M56 8L26 54h20l-8 38 34-50H52z', s: SUN, f: SUN_F },
  ] },
  { key: 'tree', name: 'Cây to', group: 'nature', paths: [
    { d: 'M44 92c2-12 2-24 1-34M56 92c-2-12-2-24-1-34M38 92h24', s: WOOD, f: WOOD_F },
    { d: 'M50 8c13 0 22 9 21 19 11 3 15 16 8 24 3 11-8 19-19 16-5 6-15 6-20 0-11 3-22-5-19-16-7-8-3-21 8-24-1-10 8-19 21-19z', s: LEAF, f: LEAF_F },
    { d: 'M40 34c3-3 7-3 9 0M56 44c3-3 7-3 9 0M34 52c3-3 7-3 9 0', s: LEAF, w: 2.4 },
  ] },
  { key: 'pine', name: 'Cây thông', group: 'nature', paths: [
    { d: 'M46 80v12M54 80v12', s: WOOD },
    { d: 'M50 6L32 34h10L24 58h12L16 82h68L64 58h12L58 34h10z', s: LEAF, f: LEAF_F },
  ] },
  { key: 'flower', name: 'Hoa', group: 'nature', paths: [
    { d: 'M50 54c-1 14 0 26 2 38M52 76c6-8 14-10 20-8-4 8-12 11-20 8z', s: LEAF, f: LEAF_F },
    { d: 'M50 34c-6-14 10-22 12-8 12-6 18 10 5 13 10 9-2 21-11 11-3 13-21 8-15-4-13-1-11-18 2-15-3-12 13-14 7 3z', s: ROSE, f: ROSE_F },
    { d: 'M50 33c4 0 7 3 7 7s-3 7-7 7-7-3-7-7 3-7 7-7z', s: SUN, f: SUN_F },
  ] },
  { key: 'leaf', name: 'Lá', group: 'nature', paths: [
    { d: 'M18 82C14 44 40 16 84 14c2 42-24 70-66 68z', s: LEAF, f: LEAF_F },
    { d: 'M18 82C38 62 54 46 72 28M40 62l-4-14M52 50l-2-16M40 62l14 2M52 50l16 2', s: LEAF, w: 2.4 },
  ] },
  { key: 'grass', name: 'Cỏ', group: 'nature', paths: [
    { d: 'M14 86c2-14 6-24 12-30M26 86c0-20 2-36 8-46M40 86c2-18 6-30 14-38M52 86c0-14 4-26 12-32M64 86c2-20 8-34 18-42M8 86h84', s: LEAF },
  ] },
  { key: 'mountain', name: 'Núi', group: 'nature', paths: [
    { d: 'M6 84L36 30l14 22 12-18 32 50z', s: GREY, f: '#e2e8f0' },
    { d: 'M28 44l8-14 8 13-5-2-4 5-3-4zM56 42l6-8 9 13-5-2-4 3z', s: SNOW, f: '#ffffff', w: 2.4 },
  ] },
  { key: 'waves', name: 'Sóng', group: 'nature', paths: [
    { d: 'M6 40c8-8 14-8 22 0s14 8 22 0 14-8 22 0 14 8 22 0', s: SKY },
    { d: 'M6 58c8-8 14-8 22 0s14 8 22 0 14-8 22 0 14 8 22 0', s: SKY },
    { d: 'M6 76c8-8 14-8 22 0s14 8 22 0 14-8 22 0 14 8 22 0', s: SKY },
  ] },
  { key: 'bird', name: 'Chim', group: 'nature', paths: [
    { d: 'M10 46c8-10 16-10 22 2 6-12 14-12 22-2M46 30c6-8 12-8 17 1 5-9 11-9 17-1M58 68c6-7 11-7 15 1 4-8 9-8 15-1', s: INK },
  ] },
  { key: 'house', name: 'Nhà', group: 'things', paths: [
    { d: 'M18 46v40h64V46', s: WOOD, f: WOOD_F },
    { d: 'M10 50L50 14l40 36', s: ROSE },
    { d: 'M42 86V64h16v22M26 56h12v10H26z', s: WOOD },
  ] },
  { key: 'bulb', name: 'Bóng đèn', group: 'things', paths: [
    { d: 'M50 10c16 0 26 12 26 25 0 10-6 16-11 22-3 4-4 8-4 12H39c0-4-1-8-4-12-5-6-11-12-11-22 0-13 10-25 26-25z', s: SUN, f: SUN_F },
    { d: 'M39 76h22M41 84h18M45 91h10', s: INK },
    { d: 'M44 50l6-12 6 12', s: SUN, w: 2.4 },
  ] },
  { key: 'book', name: 'Sách', group: 'things', paths: [
    { d: 'M50 24c-10-8-24-10-38-8v62c14-2 28 0 38 8 10-8 24-10 38-8V16c-14-2-28 0-38 8z', s: SKY, f: SKY_F },
    { d: 'M50 24v62M22 32c8 0 14 1 20 4M22 44c8 0 14 1 20 4M58 36c6-3 12-4 20-4M58 48c6-3 12-4 20-4', s: SKY, w: 2.4 },
  ] },
  { key: 'cup', name: 'Cốc cà phê', group: 'things', paths: [
    { d: 'M20 40h48v24c0 14-10 24-24 24S20 78 20 64z', s: WOOD, f: WOOD_F },
    { d: 'M68 46c12-2 16 16 0 18', s: WOOD },
    { d: 'M34 30c-4-6 4-8 0-16M48 30c-4-6 4-8 0-16', s: GREY, w: 2.4 },
  ] },
  { key: 'heart', name: 'Tim', group: 'marks', paths: [
    { d: 'M50 84C22 64 10 48 14 32c4-14 24-18 36-2 12-16 32-12 36 2 4 16-8 32-36 52z', s: ROSE, f: ROSE_F },
  ] },
  { key: 'star', name: 'Ngôi sao', group: 'marks', paths: [
    { d: 'M50 8l12 26 28 3-21 19 6 28-25-15-25 15 6-28-21-19 28-3z', s: SUN, f: SUN_F },
  ] },
  { key: 'sparkle', name: 'Lấp lánh', group: 'marks', paths: [
    { d: 'M42 14c2 18 8 24 26 26-18 2-24 8-26 26-2-18-8-24-26-26 18-2 24-8 26-26z', s: SUN, f: SUN_F },
    { d: 'M76 58c1 9 4 12 13 13-9 1-12 4-13 13-1-9-4-12-13-13 9-1 12-4 13-13z', s: SUN, f: SUN_F, w: 2.4 },
  ] },
  { key: 'arrow', name: 'Mũi tên', group: 'marks', paths: [
    { d: 'M10 52c20-2 50-2 76-2M66 32l20 18-20 18', s: INK },
  ] },
  { key: 'curve', name: 'Mũi tên cong', group: 'marks', paths: [
    { d: 'M14 78c4-34 30-56 66-56M64 10l18 12-14 16', s: INK },
  ] },
  { key: 'bubble', name: 'Bong bóng thoại', group: 'marks', paths: [
    { d: 'M50 14c22 0 38 12 38 28S72 70 50 70c-5 0-9 0-13-2L18 84l6-20c-8-6-12-14-12-22 0-16 16-28 38-28z', s: INK, f: '#ffffff' },
  ] },
  { key: 'check', name: 'Dấu tích', group: 'marks', paths: [
    { d: 'M14 52l22 24 50-52', s: LEAF, w: 6 },
  ] },
  { key: 'question', name: 'Dấu hỏi', group: 'marks', paths: [
    { d: 'M32 32c0-12 9-20 19-20s19 8 19 18c0 14-19 16-19 32', s: VIOLET, w: 6 },
    { d: 'M51 82v2', s: VIOLET, w: 8 },
  ] },
];

export const STICKER_KEYS = new Set(STICKERS.map(s => s.key));
export const stickerOf = (key: string) => STICKERS.find(s => s.key === key);
