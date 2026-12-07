import { extractHashtags } from '@/features/community/lib/hashtags';
import { test, expect } from 'vitest';
test('tags', () => {
  expect(extractHashtags('Học #BIM với #Revit và #XâyDựng, #bim lần nữa')).toEqual(['bim', 'revit', 'xaydung']);
  expect(extractHashtags('xem a.com/page#sec, số #1, `#code` và\n```\n#x\n```')).toEqual([]);
});
