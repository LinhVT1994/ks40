import { extractMentions } from '@/features/community/lib/mentions';
import { test, expect } from 'vitest';

test('mentions', () => {
  expect(extractMentions('@LinhVu xem giúp, cả @tran_bao và @linhvu nữa')).toEqual(['linhvu', 'tran_bao']);
  expect(extractMentions('mail a@abc.com, `@code`, @ab quá ngắn\n```\n@x_y_z\n```')).toEqual([]);
});
