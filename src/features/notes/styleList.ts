/*
 * The looks notes can take (see styles.ts), and the script that puts the chosen one on the page before it paints.
 * Plain data, for the root layout (a server component) as well as the browser.
 */
export const NOTE_STYLES = [
  { key: 'paper', name: 'Giấy dán', emoji: '🌼', hint: 'Giấy màu pastel, băng dính washi' },
  { key: 'cork', name: 'Bảng bần', emoji: '📌', hint: 'Bảng gỗ bần, ghim đinh đỏ' },
  { key: 'notebook', name: 'Sổ tay', emoji: '📓', hint: 'Giấy kẻ dòng, thẻ trắng ngay ngắn' },
  { key: 'chalk', name: 'Bảng phấn', emoji: '🖍️', hint: 'Bảng đen xanh, chữ phấn trắng' },
  { key: 'minimal', name: 'Tối giản', emoji: '◽️', hint: 'Thẻ phẳng, chữ thường, không nghiêng' },
  { key: 'sketch', name: 'Vẽ tay', emoji: '✏️', hint: 'Nét bút chì run run trên giấy vẽ' },
  { key: 'excalidraw', name: 'Excalidraw', emoji: '🖊️', hint: 'Nét vẽ nguệch ngoạc, tô gạch chéo' },
  { key: 'cute', name: 'Ngộ nghĩnh', emoji: '🐻', hint: 'Tròn trịa, hồng phấn, có mặt cười' },
  { key: 'blueprint', name: 'Bản vẽ', emoji: '📐', hint: 'Giấy than xanh, nét kỹ thuật trắng' },
  { key: 'pixel', name: 'Pixel', emoji: '👾', hint: 'Ô vuông 8-bit như game cũ' },
] as const;
export type NoteStyle = (typeof NOTE_STYLES)[number]['key'];

/** Where the chosen look is kept in the browser. */
export const NOTE_STYLE_KEY = 'lenote:note-style';

/** Runs before the page paints (an inline script), so a chosen look shows without a flash of the default. */
export const NOTE_STYLE_BOOT = `try{var s=localStorage.getItem('${NOTE_STYLE_KEY}');if(s&&s!=='paper'&&${JSON.stringify(NOTE_STYLES.map(s => s.key))}.indexOf(s)>-1)document.documentElement.dataset.noteStyle=s}catch(e){}`;
