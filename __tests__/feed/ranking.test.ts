import { hotScore, BOOST_FOLLOWED } from '@/features/community/lib/ranking';
import { test, expect } from 'vitest';

const now = Date.parse('2026-12-07T12:00:00Z');
const ago = (h: number) => new Date(now - h * 3_600_000);

test('engagement lifts a post, age sinks it', () => {
  expect(hotScore({ likes: 5, comments: 2, createdAt: ago(3) }, now)).toBeGreaterThan(hotScore({ likes: 0, comments: 0, createdAt: ago(3) }, now));
  expect(hotScore({ likes: 5, comments: 0, createdAt: ago(1) }, now)).toBeGreaterThan(hotScore({ likes: 5, comments: 0, createdAt: ago(48) }, now));
  // A comment weighs twice a like.
  expect(hotScore({ likes: 0, comments: 1, createdAt: ago(5) }, now)).toBe(hotScore({ likes: 2, comments: 0, createdAt: ago(5) }, now));
  // A busy day-old post still beats a fresh one nobody has touched.
  expect(hotScore({ likes: 20, comments: 8, createdAt: ago(24) }, now)).toBeGreaterThan(hotScore({ likes: 0, comments: 0, createdAt: ago(0.5) }, now));
});

test('boost for people the reader follows', () => {
  const p = { likes: 3, comments: 1, createdAt: ago(6) };
  expect(hotScore(p, now, BOOST_FOLLOWED)).toBeCloseTo(hotScore(p, now) * BOOST_FOLLOWED);
});
