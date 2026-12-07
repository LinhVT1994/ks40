/*
 * Search words for the community's knowledge (server/knowledge.ts): a question as people write it ("Nhóm mình dùng
 * Revit bản nào vậy ạ?") becomes the words that carry its meaning, without accents ("revit", "ban"), as Postgres's
 * unaccent writes them, so a search with or without accents finds the same posts. Pure, for tests.
 */

/** Words that say nothing about the subject: question words, pronouns, particles. Without accents. */
const STOPWORDS = new Set([
  'a', 'ah', 'ak', 'oi', 'nhe', 'nha', 'vay', 'the', 'thi', 'la', 'ma', 'va', 'voi', 'cua', 'cho', 'de', 'den', 'tu', 'trong', 'ngoai',
  'tren', 'duoi', 've', 'o', 'tai', 'khi', 'neu', 'nhung', 'cac', 'mot', 'nhieu', 'rat', 'qua', 'lam', 'cung', 'da', 'dang',
  'se', 'co', 'khong', 'ko', 'k', 'chua', 'roi', 'duoc', 'bi', 'nao', 'gi', 'sao', 'nhu', 'bao',
  'minh', 'toi', 'tui', 'em', 'anh', 'moi', 'nguoi', 'ho', 'chung', 'ta', 'nay', 'kia', 'ay', 'hay',
  'hoi', 'giup', 'xin', 'cam', 'on', 'vui', 'long', 'ac', 'ad', 'admin',
  'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'is', 'are', 'how', 'what', 'why', 'which', 'does', 'i', 'you',
]);
// Left out on purpose, as without accents they are also words that matter: ban (bạn / bản), ai (ai / AI), may (mấy / máy),
// chi (chỉ / chi phí), do (đó / độ), dau (đâu / đầu), it (ít / IT).

/** Lowercase, without Vietnamese accents (đ → d), as unaccent() does. */
export function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '').replace(/đ/g, 'd').normalize('NFC');
}

/** At most this many words in one search. */
export const MAX_TERMS = 12;

/** The words of a search worth matching, folded, in order, without repeats. Empty when it has none. */
export function searchTerms(query: string): string[] {
  const out: string[] = [];
  for (const w of fold(query).split(/[^a-z0-9]+/)) {
    if (!w || out.includes(w)) continue;
    if (STOPWORDS.has(w)) continue;
    if (w.length < 2 && !/\d/.test(w)) continue;
    out.push(w);
    if (out.length >= MAX_TERMS) break;
  }
  return out;
}

/** A Postgres tsquery ('simple' config) that matches any of the words; ranking rewards matching more of them. */
export function toTsQuery(terms: string[]): string {
  return terms.join(' | ');
}
