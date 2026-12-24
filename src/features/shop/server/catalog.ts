import 'server-only';

import type { Prisma, ProductStatus } from '@prisma/client';
import { db } from '@/lib/db';
import { upgradePrice, type TrialState } from '../lib/product';
import { getCategoryLookup } from './categories';
import { entitlements, inStandardSnapshot, isOnSale, trialUnlocks, viewerTrial } from './core';

/* Product cards and the product page's data for a given viewer, shared by the shop actions (signed in by
   session) and the MCP connector (signed in by key or OAuth). */

export type ProductCard = {
  id: string; slug: string; title: string; summary: string; category: string; price: number; fullPrice: number | null;
  coverImage: string | null; seller: { name: string; username: string | null; image: string | null }; sales: number;
  /** Free trial length for products that check their license; null = none. */
  trialDays: number | null;
  /** Listed within the last two weeks. */
  isNew: boolean;
  categoryLabel: string;
  /** CATEGORY_COLORS key. */
  categoryColor: string;
};

export const cardSelect = {
  id: true, slug: true, title: true, summary: true, category: true, price: true, fullPrice: true, trialDays: true, coverImage: true, publishedAt: true,
  seller: { select: { name: true, username: true, image: true } },
  _count: { select: { orderItems: { where: { order: { status: 'PAID' as const } } } } },
} satisfies Prisma.ProductSelect;

const NEW_FOR_MS = 14 * 24 * 60 * 60 * 1000;
type Lookup = Awaited<ReturnType<typeof getCategoryLookup>>;
export const toCard = ({ _count, publishedAt, ...p }: Prisma.ProductGetPayload<{ select: typeof cardSelect }>, lookup: Lookup): ProductCard => {
  const cat = lookup(p.category);
  return { ...p, sales: _count.orderItems, isNew: !!publishedAt && Date.now() - publishedAt.getTime() < NEW_FOR_MS, categoryLabel: cat.label, categoryColor: cat.color };
};

export type ProductDetail = ProductCard & {
  description: string; version: string | null; updatedAt: string; sellerId: string;
  status: ProductStatus;
  /** Listed and buyable right now. */
  onSale: boolean;
  /** Viewer bought it or is its seller. */
  access: 'owner' | 'buyer' | 'none';
  /** The viewer's tier when they bought it; Standard buyers of a tiered product can upgrade for `upgradePrice`. */
  tier: 'STANDARD' | 'FULL' | null;
  upgradePrice: number | null;
  /** Standard buyer and the latest files or releases are newer than their purchase. */
  hasNewerForFull: boolean;
  /** For a viewer without access, when the product offers a trial. `ready` and `active` may download the current files. */
  trial: { state: TrialState; endsAt: string | null } | null;
  inCart: boolean;
  inCartTier: 'STANDARD' | 'FULL' | null;
  hasGuide: boolean;
  hasPrivateLink: boolean;
  /** Present only with access; the guide also while trying. */
  installGuide: string | null;
  privateLink: string | null;
  files: { id: string; name: string; size: number }[];
  /** Newest first. File lists only when the viewer's purchase covers that release; `locked` = needs Full. */
  releases: { id: string; version: string; notes: string; createdAt: string; locked: boolean; files: { id: string; name: string; size: number }[] }[];
};

/** A product page's data as `viewerId` sees it (null when they may not see it). */
export async function getProductDetail(slug: string, viewerId?: string | null): Promise<ProductDetail | null> {
  const viewer = viewerId ? { id: viewerId } : null;
  const fileSelect = { id: true, name: true, size: true, createdAt: true, removedAt: true } as const;
  const p = await db.product.findUnique({
    where: { slug },
    select: {
      ...cardSelect, description: true, version: true, updatedAt: true, sellerId: true, status: true, installGuide: true, privateLink: true,
      // Every file, removed ones too: a Standard buyer's set is whatever was current when they ordered.
      files: { orderBy: { createdAt: 'asc' }, select: fileSelect },
      seller: { select: { name: true, username: true, image: true, status: true, canSell: true } },
      releases: { orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, version: true, notes: true, createdAt: true, files: { orderBy: { createdAt: 'asc' }, select: fileSelect } } },
    },
  });
  if (!p) return null;
  const isOwner = !!viewer?.id && viewer.id === p.sellerId;
  const ent = isOwner ? undefined : (await entitlements(viewer?.id, [p.id])).get(p.id);
  // Unpublished products stay visible to their seller and past buyers only.
  const onSale = isOnSale(p);
  if (!onSale && !isOwner && !ent) return null;
  const access = isOwner ? 'owner' : ent ? 'buyer' : 'none';
  const full = isOwner || ent?.tier === 'FULL';
  const since = ent?.tier === 'STANDARD' ? ent.since : null;
  const cartItem = viewer?.id ? await db.cartItem.findUnique({ where: { userId_productId: { userId: viewer.id, productId: p.id } }, select: { tier: true } }) : null;

  const trial = access === 'none' ? await viewerTrial(viewer?.id, p) : null;

  const latest = p.files.filter(f => !f.removedAt);
  const mine = since ? p.files.filter(f => inStandardSnapshot(since, f)) : latest;
  const strip = (fs: typeof p.files) => fs.map(({ id, name, size }) => ({ id, name, size }));
  const { installGuide, privateLink, files: _files, releases, description, version, updatedAt, sellerId, status, ...card } = p;
  void _files;
  return {
    ...toCard({ ...card, seller: { name: p.seller.name, username: p.seller.username, image: p.seller.image } }, await getCategoryLookup()),
    description, version, updatedAt: updatedAt.toISOString(), sellerId, status, onSale, access,
    tier: isOwner ? null : ent?.tier ?? null,
    upgradePrice: since && p.fullPrice ? upgradePrice(p.fullPrice, (ent as { paid: number }).paid) : null,
    hasNewerForFull: !!since && (latest.some(f => f.createdAt > since) || releases.some(r => r.createdAt > since)),
    trial: trial && { state: trial.state, endsAt: trial.endsAt?.toISOString() ?? null },
    inCart: !!cartItem, inCartTier: cartItem?.tier ?? null,
    hasGuide: !!installGuide, hasPrivateLink: !!privateLink,
    installGuide: access === 'none' && !trialUnlocks(trial) ? null : installGuide,
    // The link always points at the newest material, so on a two-tier product it is part of Full.
    privateLink: full || (ent && !p.fullPrice) ? privateLink : null,
    // Buyers see the set they own; everyone else sees the latest names and sizes so they know what they get.
    files: strip(access === 'buyer' ? mine : latest),
    releases: releases.map(r => {
      const locked = access === 'none' || (!!since && r.createdAt > since);
      return { id: r.id, version: r.version, notes: r.notes, createdAt: r.createdAt.toISOString(), locked: access !== 'none' && locked, files: locked ? [] : strip(r.files) };
    }),
  };
}
