/*
 * The board one finds the first time (anonymous, in the browser; a member, on their first board, once): a few notes,
 * tied with threads, each showing one thing the board does, in a different paper and thread each, and a drawing
 * around them. Real notes, theirs to write on, move or throw away.
 *
 * It is laid out in a frame SAMPLE_FRAME pixels wide, `left` and `y` in pixels in it, and put in the middle of the
 * board's span: sampleNotes and sampleDrawing turn it into the board's own measures (`x` a fraction of its span, see
 * BOARD_SPAN), the same for any screen.
 */
import type { NoteLook, PageNoteColor, TextSize, ThreadStyle } from './lib';
import { BOARD_SPAN, type Mark } from './drawing';

/** How wide the sample is laid out, in pixels. */
export const SAMPLE_FRAME = 980;

/** How tall the frame is, in pixels: from the sky at its top to the ground at its foot. */
export const SAMPLE_HEIGHT = 790;
/**
 * How far down the board the frame starts: in the middle of what shows of a board `view` pixels tall, a little lower
 * (LOWER: it looks better weighted to the ground than hung from the top).
 */
const LOWER = 48;
export const sampleDrop = (view: number) => Math.round(Math.min(288, Math.max(16, (view - SAMPLE_HEIGHT) / 2 + LOWER)));
/**
 * A member's sample is laid on the server, which can't see their screen: a board as tall as one shows in a browser
 * on a usual screen (1080 pixels, less the browser's own bars).
 */
const DROP = sampleDrop(950);

/** Where `left` pixels into the frame is on a board's span (BOARD_SPAN): the frame in the middle of it. */
function fx(left: number): number {
  return Math.round(((BOARD_SPAN - SAMPLE_FRAME) / 2 + left) / BOARD_SPAN * 10000) / 10000;
}

type SampleSpec = {
  key: string; content: string; color: PageNoteColor;
  /** Where in the frame, in pixels. */
  left: number; y: number; width: number; textSize?: TextSize; look: Partial<NoteLook>;
  /** Days from today to its deadline. */
  dueIn?: number;
};
/** A sample note as laid on a board: `x` a fraction of its width, `y` pixels. */
export type SampleNote = Omit<SampleSpec, 'left'> & { x: number };
export type SampleThread = { from: string; to: string; style: Partial<ThreadStyle> };

const NOTES: SampleSpec[] = [
  {
    key: 'hello', color: 'yellow', left: 0, y: 172, width: 284, textSize: 'l',
    look: { attach: 'tape', at: 'center', tilt: 'soft', lines: 'plain', shadow: 'deep' },
    content: '<b>👋 Chào bạn!</b>\nĐây là bảng dán đầu tiên của bạn. Viết gì cũng được, <mark data-c="pink">tự lưu</mark> vào tài khoản.',
  },
  {
    key: 'move', color: 'pink', left: 358, y: 158, width: 272,
    look: { attach: 'pin', at: 'center', tilt: 'more', lines: 'ruled' },
    content: '✋ <b>Kéo mép trên</b> để dời tờ note.\n↘ <b>Kéo góc dưới</b> để đổi cỡ.',
  },
  {
    key: 'thread', color: 'blue', left: 704, y: 180, width: 270,
    look: { attach: 'clip', at: 'right', tilt: 'soft', lines: 'grid' },
    content: '🧵 Rê chuột sát cạnh một tờ, kéo <span data-t="red">chấm đỏ</span> sang tờ khác để <b>nối chỉ</b>.\nBấm vào sợi chỉ để đổi màu, nét, mũi tên.',
  },
  {
    key: 'look', color: 'green', left: 366, y: 478, width: 248, dueIn: 3,
    look: { attach: 'tape', at: 'corners', tilt: 'none', lines: 'dots' },
    content: '🎨 Bấm vào một tờ: bảng bên phải đổi <b>màu</b>, <b>kiểu giấy</b>, đặt <b>hạn chót</b>.',
  },
  {
    key: 'pick', color: 'purple', left: 716, y: 498, width: 244,
    look: { attach: 'tape', at: 'tl', tilt: 'soft', lines: 'plain' },
    content: '👆 Kéo một khung trên nền trống để <b>chọn nhiều tờ</b>, rồi <i>Delete</i> để xoá.',
  },
  {
    key: 'draw', color: 'yellow', left: 24, y: 498, width: 264,
    look: { attach: 'none', tilt: 'none', lines: 'ruled', shadow: 'deep', fold: false },
    content: '🗂 Thêm <b>bảng mới</b> ở menu trái: bảng tự do, bảng trạng thái, lịch.\n🎨 Bấm <b>Trang trí</b> để vẽ, viết chữ ngay trên bảng.',
  },
];

/** The sample notes on a board `w` wide: the same for someone anonymous and for a member. */
export function sampleNotes(drop = DROP): SampleNote[] {
  return NOTES.map(({ left, ...n }) => ({ ...n, x: fx(left), y: n.y + drop }));
}

export const SAMPLE_THREADS: SampleThread[] = [
  { from: 'hello', to: 'move', style: { kind: 'curve', color: 'red', end: 'triangle', from: 'right', to: 'left' } },
  { from: 'move', to: 'thread', style: { kind: 'curve', color: 'blue', line: 'dash', end: 'open', from: 'right', to: 'left' } },
  { from: 'move', to: 'look', style: { kind: 'elbow', color: 'green', width: 'thick', end: 'dot', from: 'bottom', to: 'top' } },
  { from: 'thread', to: 'pick', style: { kind: 'straight', color: 'amber', line: 'dot', start: 'dot', end: 'diamond', from: 'bottom', to: 'top' } },
  { from: 'hello', to: 'draw', style: { kind: 'curve', color: 'ink', width: 'thin', start: 'dot', end: 'triangle', from: 'bottom', to: 'top' } },
];

/** A line along `y`, waving `amp` pixels up and down `turns` times from `l0` to `l1` (pixels in the frame). */
function wave(l0: number, l1: number, y: number, amp: number, turns: number): number[] {
  const p: number[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    p.push(l0 + (l1 - l0) * t, Math.round((y + Math.sin(t * Math.PI * 2 * turns) * amp) * 10) / 10);
  }
  return p;
}

/**
 * What is drawn on the board behind the notes, in the frame: words of its own (a title in the middle, a hint by a
 * thread, a nudge to start), pictures from the library (the sky over it, flowers and a light bulb below), a
 * highlighter under the title and a line waving along the bottom. Kept to the top band, the gap between the rows and
 * the bottom, clear of the notes. Strokes' points are [left, y, left, y, …].
 */
type DrawSpec =
  | { stroke: { c: string; w: number; h?: true; p: number[] } }
  | { label: { c: string; s: number; left: number; y: number; t: string; b?: string; bs?: 'round' | 'box' | 'dashed' } }
  | { pic: { k: string; left: number; y: number; z: number } };
const DRAWING: DrawSpec[] = [
  // The title in the middle, underlined with the highlighter, and a line under it on what the board is for.
  { stroke: { c: 'yellow', w: 18, h: true, p: [334, 76, 420, 73, 540, 77, 640, 74] } },
  { label: { c: 'ink', s: 44, left: 330, y: 18, t: 'Bảng của mình ✨' } },
  { label: { c: 'ink', s: 20, left: 314, y: 104, t: 'dán ý tưởng · nối chúng lại · vẽ thêm vài nét' } },
  // The sky: a cloud on the left, the sun on the right (clear of the buttons in the board's top right corner).
  { pic: { k: 'cloud', left: 24, y: 18, z: 70 } },
  { pic: { k: 'sun', left: 704, y: 0, z: 78 } },
  // Where to start: a word, and an arrow curling down to the first note.
  { label: { c: 'red', s: 20, left: 112, y: 92, t: 'bắt đầu từ đây!' } },
  { stroke: { c: 'red', w: 2, p: [246, 104, 262, 116, 266, 132, 258, 148, 244, 162] } },
  { stroke: { c: 'red', w: 2, p: [240, 148, 243, 163, 258, 160] } },
  // A word by the elbow thread between the rows.
  { label: { c: 'red', s: 20, left: 508, y: 392, t: '← bấm vào sợi chỉ để đổi kiểu' } },
  // Along the bottom, a little garden on either side of the nudge to start, on a waving line of ground.
  { pic: { k: 'flower', left: 0, y: 690, z: 76 } },
  { pic: { k: 'grass', left: 62, y: 724, z: 54 } },
  { pic: { k: 'flower', left: 108, y: 708, z: 56 } },
  { pic: { k: 'bulb', left: 196, y: 692, z: 62 } },
  { label: { c: 'orange', s: 30, left: 282, y: 712, t: 'Giờ tới lượt bạn: bấm Dán note ✍️', b: 'orange', bs: 'dashed' } },
  { pic: { k: 'heart', left: 760, y: 704, z: 52 } },
  { pic: { k: 'star', left: 826, y: 680, z: 40 } },
  { pic: { k: 'grass', left: 860, y: 724, z: 54 } },
  { pic: { k: 'flower', left: 912, y: 698, z: 68 } },
  { stroke: { c: 'green', w: 2, p: wave(-30, 1010, 784, 5, 7) } },
];

/** The sample drawing on a board `w` wide. */
export function sampleDrawing(drop = DROP): Mark[] {
  return DRAWING.map(d => {
    if ('stroke' in d) return { ...d.stroke, p: d.stroke.p.map((v, i) => (i % 2 ? v + drop : fx(v))) };
    if ('label' in d) { const { left, ...l } = d.label; return { ...l, x: fx(left), y: l.y + drop }; }
    const { left, ...pic } = d.pic; return { ...pic, x: fx(left), y: pic.y + drop };
  });
}
