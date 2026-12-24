import { describe, expect, it } from 'vitest';
import { formatBytes, parseProductInput, publishBlocker, parseReleaseInput, suggestNextVersion, RELEASE_NOTES_MAX, searchDescription, tierTitle, upgradePrice } from '@/features/shop/lib/product';

const input = (over: Record<string, unknown> = {}) => ({
  title: 'Revit MCP Server', summary: 'Kết nối Claude với Revit qua MCP', description: '## Tính năng', category: 'mcp',
  price: 199_000, fullPrice: null, trialDays: null, coverImage: null, version: '', installGuide: '', privateLink: '', ...over,
});

describe('searchDescription', () => {
  const p = { summary: 'Kết nối Claude với Revit', price: 499_000, fullPrice: 998_000, trialDays: 7 };
  it('adds the price and trial after the summary', () => {
    expect(searchDescription(p)).toMatch(/^Kết nối Claude với Revit\. Giá từ 499\.000\s?đ, dùng thử 7 ngày\.$/);
    expect(searchDescription({ ...p, fullPrice: null, trialDays: null })).toMatch(/Giá 499\.000\s?đ\.$/);
    expect(searchDescription({ ...p, price: 0, fullPrice: null, trialDays: null })).toMatch(/Tải miễn phí\.$/);
  });
  it('drops what does not fit, the trial first', () => {
    expect(searchDescription({ ...p, summary: 'a'.repeat(135) })).toMatch(/a\. Giá từ 499\.000\s?đ\.$/);
    expect(searchDescription({ ...p, summary: 'a'.repeat(200) })).toBe('a'.repeat(200));
  });
});

describe('parseProductInput', () => {
  it('normalizes a valid product', () => {
    const r = parseProductInput(input({ title: '  Revit   MCP ', version: ' 1.0 ', privateLink: 'https://github.com/x/y' }));
    expect(r).toMatchObject({ ok: true, product: { title: 'Revit MCP', version: '1.0', installGuide: null, privateLink: 'https://github.com/x/y', coverImage: null } });
  });

  it('rejects bad fields', () => {
    expect(parseProductInput(input({ title: 'ab' })).ok).toBe(false);
    expect(parseProductInput(input({ summary: 'ngắn' })).ok).toBe(false);
    expect(parseProductInput(input({ category: 'Không hợp lệ' })).ok).toBe(false);
    expect(parseProductInput(input({ price: 5_000 })).ok).toBe(false);
    expect(parseProductInput(input({ price: -1 })).ok).toBe(false);
    expect(parseProductInput(input({ privateLink: 'http://insecure.example' })).ok).toBe(false);
    expect(parseProductInput(input({ privateLink: 'javascript:alert(1)' })).ok).toBe(false);
    expect(parseProductInput(input({ coverImage: 'javascript:alert(1)' })).ok).toBe(false);
  });

  it('accepts free products and uploaded covers', () => {
    expect(parseProductInput(input({ price: 0, coverImage: '/uploads/images/a.webp' })).ok).toBe(true);
  });
});

describe('parseProductInput trialDays', () => {
  it('keeps a trial on paid products only, within limits', () => {
    expect(parseProductInput(input({ trialDays: 7 }))).toMatchObject({ ok: true, product: { trialDays: 7 } });
    expect(parseProductInput(input({ trialDays: 7, price: 0 }))).toMatchObject({ ok: true, product: { trialDays: null } });
    expect(parseProductInput(input({ trialDays: 0 })).ok).toBe(false);
    expect(parseProductInput(input({ trialDays: 91 })).ok).toBe(false);
    expect(parseProductInput(input({ trialDays: 1.5 })).ok).toBe(false);
  });
});

describe('publishBlocker', () => {
  const base = { description: 'Mô tả đủ dài để người mua hiểu sản phẩm làm gì.', price: 199_000, files: 1, installGuide: null, privateLink: null };
  it('requires a description and something to deliver', () => {
    expect(publishBlocker(base, true)).toBeNull();
    expect(publishBlocker({ ...base, description: 'ngắn' }, true)).toMatch(/mô tả/);
    expect(publishBlocker({ ...base, files: 0 }, true)).toMatch(/file/);
    expect(publishBlocker({ ...base, files: 0, privateLink: 'https://x.y' }, true)).toBeNull();
  });
  it('needs the system bank account for paid products only', () => {
    expect(publishBlocker(base, false)).toMatch(/tài khoản nhận tiền/);
    expect(publishBlocker({ ...base, price: 0 }, false)).toBeNull();
  });
});

describe('formatBytes', () => {
  it('reads as KB or MB', () => {
    expect(formatBytes(500)).toBe('1 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2 MB');
  });
});

describe('releases', () => {
  it('accepts a fresh version with notes and strips the leading v', () => {
    expect(parseReleaseInput({ version: ' v1.2.0 ', notes: '  Hỗ trợ Revit 2025  ' }, ['1.1.0'])).toEqual({ ok: true, version: '1.2.0', notes: 'Hỗ trợ Revit 2025' });
  });
  it('rejects a version that was already released, case-insensitively and with or without v', () => {
    expect(parseReleaseInput({ version: 'V1.1.0', notes: 'again again' }, ['1.1.0']).ok).toBe(false);
    expect(parseReleaseInput({ version: '2.0-BETA', notes: 'again again' }, ['2.0-beta']).ok).toBe(false);
  });
  it('requires notes and a sane label', () => {
    expect(parseReleaseInput({ version: '1.0.1', notes: 'fix' }, []).ok).toBe(false);
    expect(parseReleaseInput({ version: '', notes: 'Sửa lỗi kết nối' }, []).ok).toBe(false);
    expect(parseReleaseInput({ version: '<b>1</b>', notes: 'Sửa lỗi kết nối' }, []).ok).toBe(false);
    expect(parseReleaseInput({ version: '1'.repeat(21), notes: 'Sửa lỗi kết nối' }, []).ok).toBe(false);
    expect(parseReleaseInput({ version: '1.0.1', notes: 'x'.repeat(RELEASE_NOTES_MAX + 1) }, []).ok).toBe(false);
  });
  it('suggests the next version', () => {
    expect(suggestNextVersion('1.2.0')).toBe('1.2.1');
    expect(suggestNextVersion('v2')).toBe('3');
    expect(suggestNextVersion('1.0-beta')).toBe('');
    expect(suggestNextVersion(null)).toBe('');
  });
});

describe('tiers', () => {
  it('requires the Full price to be above the Standard one', () => {
    expect(parseProductInput(input({ price: 99000, fullPrice: 199000 }))).toMatchObject({ ok: true, product: { fullPrice: 199000 } });
    expect(parseProductInput(input({ price: 0, fullPrice: 199000 })).ok).toBe(true);
    expect(parseProductInput(input({ price: 199000, fullPrice: 199000 })).ok).toBe(false);
    expect(parseProductInput(input({ price: 99000, fullPrice: 1000 })).ok).toBe(false);
    expect(parseProductInput(input({ price: 99000, fullPrice: 1.5 })).ok).toBe(false);
    expect(parseProductInput(input({ price: 99000 }))).toMatchObject({ ok: true, product: { fullPrice: null } });
  });
  it('needs a payment account when only the Full tier costs money', () => {
    expect(publishBlocker({ description: 'x'.repeat(40), price: 0, fullPrice: 199000, files: 1, installGuide: null, privateLink: null }, false)).toMatch(/tài khoản nhận tiền/);
  });
  it('names the tier on order lines and prices upgrades by the difference', () => {
    expect(tierTitle('Revit MCP', false, 'FULL', false)).toBe('Revit MCP');
    expect(tierTitle('Revit MCP', true, 'STANDARD', false)).toBe('Revit MCP (Thường)');
    expect(tierTitle('Revit MCP', true, 'FULL', true)).toBe('Revit MCP (nâng cấp lên Full)');
    expect(upgradePrice(199000, 99000)).toBe(100000);
    expect(upgradePrice(150000, 199000)).toBe(0);
  });
});

import { categorySlugFrom, categoryTint, isCategoryColor, isCategorySlug } from '@/features/shop/lib/product';

describe('shop categories', () => {
  it('makes ASCII slugs from Vietnamese labels', () => {
    expect(categorySlugFrom('Sách điện tử')).toBe('sach-dien-tu');
    expect(categorySlugFrom('  Đồ họa & Thiết kế!! ')).toBe('do-hoa-thiet-ke');
    expect(categorySlugFrom('Plugin / Add-in')).toBe('plugin-add-in');
    expect(categorySlugFrom('x'.repeat(60))).toHaveLength(40);
  });
  it('validates slugs and colors', () => {
    expect(isCategorySlug('sach-dien-tu')).toBe(true);
    for (const bad of ['', 'Sach', 'sách', 'a--b', '-a', 'a-', 'a b', 'x'.repeat(41)]) expect(isCategorySlug(bad), bad).toBe(false);
    expect(isCategoryColor('sky')).toBe(true);
    expect(isCategoryColor('toString')).toBe(false);
    expect(categoryTint('nope')).toBe(categoryTint('zinc'));
  });
});
