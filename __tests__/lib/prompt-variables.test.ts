import { describe, expect, it } from 'vitest';
import { fillPrompt, parseVariable, promptFields, promptParts, promptVariables } from '@/features/tools/prompts/lib/variables';
import { cleanTags } from '@/features/tools/prompts/lib/tags';

describe('prompt variables', () => {
  const body = 'Viết về {{Chủ đề}} cho {{ Người đọc }}. Nhắc lại {{Chủ đề}}.';

  it('lists each variable once, in order, trimmed', () => {
    expect(promptVariables(body)).toEqual(['Chủ đề', 'Người đọc']);
  });

  it('fills values and marks empty ones', () => {
    expect(fillPrompt(body, { 'Chủ đề': ' BIM ' })).toBe('Viết về BIM cho [Người đọc]. Nhắc lại BIM.');
  });

  it('ignores single braces and code', () => {
    expect(promptVariables('const a = {b: 1}; {{x}}')).toEqual(['x']);
  });

  it('splits into parts that join back to the body', () => {
    const parts = promptParts(body);
    expect(parts.map(p => p.text).join('')).toBe(body);
    expect(parts.filter(p => p.variable).map(p => p.variable)).toEqual(['Chủ đề', 'Người đọc', 'Chủ đề']);
  });
});

describe('prompt fields: choices and hints', () => {
  it('reads choices after a colon when there is a |', () => {
    expect(parseVariable('Giọng văn: lịch sự | thân mật |  | lịch sự')).toEqual({ name: 'Giọng văn', options: ['lịch sự', 'thân mật'] });
  });
  it('keeps a colon without | in the name', () => {
    expect(parseVariable('Giờ: phút')).toEqual({ name: 'Giờ: phút' });
  });
  it('reads a hint after ?, and ignores a trailing ?', () => {
    expect(parseVariable('Lý do ? ví dụ: việc gia đình')).toEqual({ name: 'Lý do', hint: 'ví dụ: việc gia đình' });
    expect(parseVariable('Bạn muốn gì?')).toEqual({ name: 'Bạn muốn gì?' });
  });
  it('reads choices and a hint together', () => {
    expect(parseVariable('Độ dài: 30s | 60s ? chọn một')).toEqual({ name: 'Độ dài', options: ['30s', '60s'], hint: 'chọn một' });
  });
  it('merges repeats by name and fills every one', () => {
    const body = 'Giọng {{Giọng: vui | nghiêm}}, nhắc lại {{Giọng}}.';
    expect(promptFields(body)).toEqual([{ name: 'Giọng', options: ['vui', 'nghiêm'] }]);
    expect(promptVariables(body)).toEqual(['Giọng']);
    expect(fillPrompt(body, { 'Giọng': 'vui' })).toBe('Giọng vui, nhắc lại vui.');
    expect(promptParts(body).filter(p => p.variable).map(p => p.variable)).toEqual(['Giọng', 'Giọng']);
  });
});

describe('prompt tags', () => {
  it('trims, drops #, removes duplicates by slug and caps the count', () => {
    expect(cleanTags(['#ChatGPT', ' chatgpt ', 'Viết  email', '', '#', 'a', 'b', 'c', 'd'])).toEqual([
      { name: 'ChatGPT', slug: 'chatgpt' },
      { name: 'Viết email', slug: 'viet-email' },
      { name: 'a', slug: 'a' }, { name: 'b', slug: 'b' }, { name: 'c', slug: 'c' },
    ]);
  });
  it('skips over-long tags', () => {
    expect(cleanTags(['x'.repeat(31), 'ok'])).toEqual([{ name: 'ok', slug: 'ok' }]);
  });
});
