import type { BookFormat } from '@prisma/client';
import { BOOK_FORMATS } from './BookFormatPicker';

/** Soft cover colours for a book with no cover of its own, picked from its title so it keeps the same one. */
const SWATCHES = ['#D7845F', '#CDCBDD', '#BCD3CA', '#8C87C9', '#EECBB6', '#6E9F8D', '#E8D9B5'];
export const bookSwatch = (title: string) => SWATCHES[[...title].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % SWATCHES.length];

/** A plain cover: the title on a soft colour, with the book's way of writing. Fills its box. */
export default function BookCoverPlaceholder({ title, format, empty = 'Tên sách' }: { title: string; format: BookFormat; empty?: string }) {
  const f = BOOK_FORMATS.find(x => x.id === format) ?? BOOK_FORMATS[0];
  return (
    <div className="flex h-full flex-col justify-end gap-3 p-4 pt-12 transition-colors duration-500" style={{ background: bookSwatch(title.trim() || empty) }}>
      <p className={`font-display text-lg font-semibold leading-snug line-clamp-4 ${title.trim() ? 'text-black/80' : 'text-black/35'}`}>{title.trim() || empty}</p>
      <f.icon className="h-4 w-4 text-black/40" strokeWidth={1.8} />
    </div>
  );
}
