'use server';

import type { EmailDeliveryStatus, Prisma } from '@prisma/client';
import { auth } from '@/auth';
import { db } from '@/lib/db';

const CAMPAIGNS = 20, PEOPLE = 50;

export type CampaignRow = {
  id: string; subject: string; everyone: boolean; createdAt: Date; sentBy: string | null;
  sent: number; failed: number; pending: number;
  /** People who opened at least one link. */
  clicked: number;
};
export type CampaignDetail = CampaignRow & {
  content: string; ctaLabel: string | null; ctaUrl: string | null;
  /** Links by the number of people who opened them, most first. */
  links: { url: string; people: number; clicks: number }[];
};
export type RecipientFilter = 'all' | 'clicked' | 'unclicked' | 'failed';
export type RecipientRow = {
  id: string; name: string; email: string; status: EmailDeliveryStatus; clicks: number; lastClickAt: Date | null; urls: string[];
  /** They no longer get these emails (now, for whatever reason). */
  unsubscribed: boolean;
};

async function requireAdmin() {
  const user = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!user?.id || user.role !== 'ADMIN') throw new Error('Unauthorized');
}

const rowSelect = { id: true, subject: true, everyone: true, createdAt: true, sentBy: { select: { name: true } } } satisfies Prisma.EmailCampaignSelect;

/** How many copies went out, failed or never went, and how many people clicked, by campaign. */
async function countsOf(ids: string[]) {
  const [byStatus, clicked] = await Promise.all([
    db.emailDelivery.groupBy({ by: ['campaignId', 'status'], where: { campaignId: { in: ids } }, _count: { _all: true } }),
    db.emailDelivery.groupBy({ by: ['campaignId'], where: { campaignId: { in: ids }, clicks: { some: {} } }, _count: { _all: true } }),
  ]);
  const n = (id: string, status: EmailDeliveryStatus) => byStatus.find(r => r.campaignId === id && r.status === status)?._count._all ?? 0;
  return (id: string) => ({ sent: n(id, 'SENT'), failed: n(id, 'FAILED'), pending: n(id, 'PENDING'), clicked: clicked.find(r => r.campaignId === id)?._count._all ?? 0 });
}

const pageNo = (page: number) => Math.max(1, Math.floor(Number(page)) || 1);

export async function listCampaignsAction(page = 1): Promise<{ rows: CampaignRow[]; total: number; pages: number }> {
  await requireAdmin();
  const [found, total] = await Promise.all([
    db.emailCampaign.findMany({ select: rowSelect, orderBy: { createdAt: 'desc' }, skip: (pageNo(page) - 1) * CAMPAIGNS, take: CAMPAIGNS }),
    db.emailCampaign.count(),
  ]);
  const counts = await countsOf(found.map(c => c.id));
  return { rows: found.map(({ sentBy, ...c }) => ({ ...c, sentBy: sentBy?.name ?? null, ...counts(c.id) })), total, pages: Math.max(1, Math.ceil(total / CAMPAIGNS)) };
}

export async function getCampaignAction(id: string): Promise<CampaignDetail | null> {
  await requireAdmin();
  const c = await db.emailCampaign.findUnique({ where: { id: String(id) }, select: { ...rowSelect, content: true, ctaLabel: true, ctaUrl: true } });
  if (!c) return null;
  const [counts, links] = await Promise.all([
    countsOf([c.id]),
    db.emailClick.groupBy({ by: ['url'], where: { delivery: { campaignId: c.id } }, _count: { _all: true }, _sum: { count: true } }),
  ]);
  return {
    ...c, sentBy: c.sentBy?.name ?? null, ...counts(c.id),
    links: links.map(l => ({ url: l.url, people: l._count._all, clicks: l._sum.count ?? 0 })).sort((a, b) => b.people - a.people || b.clicks - a.clicks),
  };
}

const FILTERS: Record<RecipientFilter, Prisma.EmailDeliveryWhereInput> = {
  all: {},
  clicked: { clicks: { some: {} } },
  unclicked: { status: 'SENT', clicks: { none: {} } },
  failed: { status: { not: 'SENT' } },
};

export async function listRecipientsAction(campaignId: string, filter: RecipientFilter, page = 1): Promise<{ rows: RecipientRow[]; total: number; pages: number }> {
  await requireAdmin();
  const where = { campaignId: String(campaignId), ...(Object.hasOwn(FILTERS, filter) ? FILTERS[filter] : {}) };
  const [found, total] = await Promise.all([
    db.emailDelivery.findMany({
      where, orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }], skip: (pageNo(page) - 1) * PEOPLE, take: PEOPLE,
      select: {
        id: true, status: true, clicks: { select: { url: true, count: true, lastAt: true }, orderBy: { lastAt: 'desc' } },
        user: { select: { name: true, email: true, notificationPrefs: { select: { emailNews: true } } } },
      },
    }),
    db.emailDelivery.count({ where }),
  ]);
  return {
    rows: found.map(({ id, status, clicks, user }) => ({
      id, status, name: user.name, email: user.email, unsubscribed: user.notificationPrefs?.emailNews === false,
      clicks: clicks.reduce((n, c) => n + c.count, 0), lastClickAt: clicks[0]?.lastAt ?? null, urls: clicks.map(c => c.url),
    })),
    total, pages: Math.max(1, Math.ceil(total / PEOPLE)),
  };
}
