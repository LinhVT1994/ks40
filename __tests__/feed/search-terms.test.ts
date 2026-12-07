import { describe, expect, it } from 'vitest';
import { fold, searchTerms, toTsQuery, MAX_TERMS } from '@/features/community/lib/search-terms';

describe('feed knowledge: search words', () => {
  it('folds Vietnamese like unaccent does', () => {
    expect(fold('Phiên bản Revit ĐƯỜNG ống')).toBe('phien ban revit duong ong');
  });

  it('keeps the words that carry the meaning of a question', () => {
    expect(searchTerms('Nhóm mình dùng Revit bản nào vậy ạ?')).toEqual(['nhom', 'dung', 'revit', 'ban']);
    expect(searchTerms('Làm sao để biết AI tốn bao nhiêu Token?')).toEqual(['biet', 'ai', 'ton', 'token']);
  });

  it('finds the same words with or without accents', () => {
    expect(searchTerms('tiêu chuẩn móng cọc')).toEqual(searchTerms('tieu chuan mong coc'));
  });

  it('keeps words that only look like particles without accents', () => {
    expect(searchTerms('chi phí máy đầu cọc IT')).toEqual(['chi', 'phi', 'may', 'dau', 'coc', 'it']);
  });

  it('drops repeats, punctuation and lone letters but keeps numbers', () => {
    expect(searchTerms('Revit, revit!! 2024 (R) x 3')).toEqual(['revit', '2024', '3']);
  });

  it('has nothing to search in a question made only of small words', () => {
    expect(searchTerms('cho mình hỏi với ạ?')).toEqual([]);
  });

  it('keeps at most MAX_TERMS words, safe for to_tsquery', () => {
    const terms = searchTerms(Array.from({ length: 30 }, (_, i) => `tu${i}`).join(' '));
    expect(terms).toHaveLength(MAX_TERMS);
    expect(toTsQuery(searchTerms("revit'); drop table x; -- & | !"))).toBe('revit | drop | table');
  });
});
