/**
 * Writers put their drafts into their own series: ownership is checked and a newly added article goes last.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/notifications', () => ({ createNotificationAction: vi.fn() }));
vi.mock('@/lib/events/bus', () => ({ eventBus: { emit: vi.fn() }, EVENTS: {} }));
vi.mock('@/lib/db', () => ({
  db: {
    article: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), aggregate: vi.fn() },
    series: { findUnique: vi.fn() },
    topic: { findUnique: vi.fn() },
    tag: { upsert: vi.fn() },
    articleTag: { deleteMany: vi.fn(), createMany: vi.fn() },
  },
}));

import { db } from '@/lib/db';
import { createDraft, updateDraft } from '@/features/member/server/articles';

const writer = { id: 'u1', name: 'Writer', username: 'writer' };
const mocked = db as unknown as {
  article: Record<'findUnique' | 'create' | 'update' | 'aggregate', ReturnType<typeof vi.fn>>;
  series: { findUnique: ReturnType<typeof vi.fn> };
  topic: { findUnique: ReturnType<typeof vi.fn> };
};
const draft = { title: 'Bài 1', slug: 'bai-1', content: 'x', topicId: 't1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocked.topic.findUnique.mockResolvedValue({ id: 't1' });
  mocked.article.create.mockResolvedValue({ id: 'a1' });
  mocked.article.update.mockResolvedValue({});
});

describe('series on drafts', () => {
  it('puts a new draft last in the writer’s own series', async () => {
    mocked.article.findUnique.mockResolvedValue(null);
    mocked.series.findUnique.mockResolvedValue({ authorId: 'u1' });
    mocked.article.aggregate.mockResolvedValue({ _max: { seriesOrder: 3 } });

    const res = await createDraft(writer, { ...draft, seriesId: 's1' });

    expect(res).toEqual({ success: true, id: 'a1' });
    expect(mocked.article.create.mock.calls[0][0].data).toMatchObject({ seriesId: 's1', seriesOrder: 4 });
  });

  it('refuses someone else’s series', async () => {
    mocked.article.findUnique.mockResolvedValue(null);
    mocked.series.findUnique.mockResolvedValue({ authorId: 'someone-else' });

    const res = await createDraft(writer, { ...draft, seriesId: 's2' });

    expect(res.success).toBe(false);
    expect(mocked.article.create).not.toHaveBeenCalled();
  });

  it('refuses admin-curated series (no owner)', async () => {
    mocked.article.findUnique.mockResolvedValue(null);
    mocked.series.findUnique.mockResolvedValue({ authorId: null });

    expect((await createDraft(writer, { ...draft, seriesId: 's3' })).success).toBe(false);
  });

  it('keeps the position when the series does not change', async () => {
    mocked.article.findUnique.mockResolvedValue({ id: 'a1', authorId: 'u1', status: 'DRAFT', seriesId: 's1' });

    await updateDraft(writer, 'a1', { title: 'Mới', seriesId: 's1' });

    expect(mocked.series.findUnique).not.toHaveBeenCalled();
    expect(mocked.article.update.mock.calls[0][0].data).not.toHaveProperty('seriesOrder');
  });

  it('takes the article out of its series', async () => {
    mocked.article.findUnique.mockResolvedValue({ id: 'a1', authorId: 'u1', status: 'DRAFT', seriesId: 's1' });

    await updateDraft(writer, 'a1', { seriesId: null });

    expect(mocked.article.update.mock.calls[0][0].data).toMatchObject({ seriesId: null, seriesOrder: null });
  });
});
