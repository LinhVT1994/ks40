/*
 * The "Nổi bật" order of the feed, as on Hacker News: what people engage with rises, and everything sinks with age.
 *   score = boost × (likes + 2 × comments + 1) / (hours since posted + 2) ^ 1.5
 * A comment counts double a like (it is more effort, and starts a conversation). The +1 lets a fresh post with no
 * reactions yet still be seen; the +2 hours keeps the first minutes from towering over everything.
 * boost: a little more for people the reader follows and for their own groups, so their circle surfaces first.
 */

export const HOT_WINDOW_DAYS = 14;
export const HOT_GRAVITY = 1.5;
export const BOOST_FOLLOWED = 1.5;
export const BOOST_GROUP = 1.2;

export function hotScore(p: { likes: number; comments: number; createdAt: Date }, now = Date.now(), boost = 1): number {
  const hours = Math.max(0, (now - p.createdAt.getTime()) / 3_600_000);
  return (boost * (p.likes + 2 * p.comments + 1)) / Math.pow(hours + 2, HOT_GRAVITY);
}
