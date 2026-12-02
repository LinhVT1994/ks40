'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { Prisma, type ProductStatus } from '@prisma/client';
import { slugify } from '@/lib/slugify';
import { getPaymentAccount } from '@/features/consultations/server/core';
import { isCategorySlug, parseProductInput, parseReleaseInput, publishBlocker, type ProductInput } from '../lib/product';
import { getCategoryLookup, getVisibleCategories } from '../server/categories';
import { countUpdateBuyers, entitlements, inStandardSnapshot, notifyBuyersOfRelease } from '../server/core';
import { upgradePrice } from '../lib/product';

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

async function currentUser() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  return db.user.findUnique({ where: { id }, select: { id: true, role: true, status: true, canSell: true } });
}

const canSell = (u: { canSell: boolean; status: string } | null) => !!u && u.canSell && u.status === 'ACTIVE';

const revalidateShop = (slug?: string) => {
  revalidatePath('/shop');
  revalidatePath('/shop/manage');
  if (slug) revalidatePath(`/shop/${slug}`);
};

async function uniqueSlug(title: string) {
  // "/shop/manage" is the seller dashboard, so that slug is taken.
  const raw = slugify(title).slice(0, 60);
  const base = !raw || raw === 'heading' ? 'san-pham' : raw === 'manage' ? 'manage-tool' : raw;
  for (let i = 0; i < 5; i++) {
    const slug = i === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    if (!(await db.product.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/* ── Seller ────────────────────────────────────────────────── */

export type MyProduct = {
  id: string; slug: string; title: string; price: number; status: ProductStatus; category: string;
  categoryLabel: string; categoryColor: string;
  coverImage: string | null; sales: number; updatedAt: string;
};

export async function getMyProductsAction(): Promise<{ canSell: boolean; products: MyProduct[] } | null> {
  const user = await currentUser();
  if (!user) return null;
  const products = await db.product.findMany({
    where: { sellerId: user.id },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, slug: true, title: true, price: true, status: true, category: true, coverImage: true, updatedAt: true, _count: { select: { orderItems: { where: { order: { status: 'PAID' } } } } } },
  });
  const lookup = await getCategoryLookup();
  return {
    canSell: canSell(user),
    products: products.map(({ _count, ...p }) => ({ ...p, sales: _count.orderItems, updatedAt: p.updatedAt.toISOString(), categoryLabel: lookup(p.category).label, categoryColor: lookup(p.category).color })),
  };
}

export type EditableProduct = ProductInput & {
  id: string; slug: string; status: ProductStatus;
  files: { id: string; name: string; size: number }[];
  releases: { version: string; createdAt: string }[];
  buyers: number;
};

export async function getEditableProductAction(id: string): Promise<{ product: EditableProduct; paymentReady: boolean } | null> {
  const user = await currentUser();
  if (!user) return null;
  const p = await db.product.findUnique({ where: { id }, include: {
    files: { where: { removedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, size: true } },
    releases: { orderBy: { createdAt: 'desc' }, select: { version: true, createdAt: true } },
  } });
  if (!p || p.sellerId !== user.id) return null;
  return {
    product: {
      id: p.id, slug: p.slug, status: p.status, title: p.title, summary: p.summary, description: p.description, category: p.category,
      price: p.price, fullPrice: p.fullPrice, coverImage: p.coverImage, version: p.version ?? '', installGuide: p.installGuide ?? '', privateLink: p.privateLink ?? '', files: p.files,
      releases: p.releases.map(r => ({ version: r.version, createdAt: r.createdAt.toISOString() })),
      buyers: await countUpdateBuyers(p.id, p.sellerId),
    },
    paymentReady: !!(await getPaymentAccount()),
  };
}

/** Create (no id) or update a product. Prices of published products can change; past orders keep theirs. */
export async function saveProductAction(id: string | null, input: ProductInput): Promise<Result<{ id: string; slug: string }>> {
  const user = await currentUser();
  if (!canSell(user)) return { success: false, error: 'Tài khoản của bạn chưa được admin cấp quyền bán sản phẩm' };
  const parsed = parseProductInput(input);
  if (!parsed.ok) return { success: false, error: parsed.error };
  const data = parsed.product;
  const pickable = (await getVisibleCategories()).some(c => c.slug === data.category);

  if (!id) {
    if (!pickable) return { success: false, error: 'Danh mục không tồn tại. Hãy chọn danh mục khác.' };
    const created = await db.product.create({ data: { ...data, sellerId: user!.id, slug: await uniqueSlug(data.title) }, select: { id: true, slug: true } });
    revalidateShop();
    return { success: true, ...created };
  }
  const existing = await db.product.findUnique({ where: { id }, include: { _count: { select: { files: { where: { removedAt: null } }, releases: true } } } });
  if (!existing || existing.sellerId !== user!.id) return { success: false, error: 'Không tìm thấy sản phẩm' };
  // A product may keep a category that has since been hidden, but not move into one.
  if (!pickable && data.category !== existing.category) return { success: false, error: 'Danh mục không tồn tại. Hãy chọn danh mục khác.' };
  if (existing.status === 'PUBLISHED' && (data.price > 0 || !!data.fullPrice) && !(await getPaymentAccount())) return { success: false, error: 'Hệ thống chưa có tài khoản nhận tiền nên chưa bán được sản phẩm có phí.' };
  if (existing.status === 'PUBLISHED') {
    const blocker = publishBlocker({ ...data, files: existing._count.files }, true);
    if (blocker) return { success: false, error: blocker };
  }
  // Once releases exist the version comes from "Phát hành bản mới" only.
  await db.product.update({ where: { id }, data: existing._count.releases > 0 ? { ...data, version: existing.version } : data });
  revalidateShop(existing.slug);
  return { success: true, id, slug: existing.slug };
}

export async function setProductPublishedAction(id: string, published: boolean): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const p = await db.product.findUnique({ where: { id }, include: { _count: { select: { files: { where: { removedAt: null } }, releases: true } } } });
  if (!p || p.sellerId !== user.id) return { success: false, error: 'Không tìm thấy sản phẩm' };
  if (p.status === 'HIDDEN') return { success: false, error: 'Sản phẩm đang bị quản trị viên ẩn' };
  if (published) {
    if (!canSell(user)) return { success: false, error: 'Tài khoản của bạn chưa được admin cấp quyền bán sản phẩm' };
    const blocker = publishBlocker({ ...p, files: p._count.files }, !!(await getPaymentAccount()));
    if (blocker) return { success: false, error: blocker };
  }
  await db.product.update({ where: { id }, data: { status: published ? 'PUBLISHED' : 'DRAFT', ...(published && !p.publishedAt && { publishedAt: new Date() }) } });
  revalidateShop(p.slug);
  return { success: true };
}

/** Only products nobody has ordered can be deleted; others can be unpublished. */
export async function deleteProductAction(id: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const p = await db.product.findUnique({ where: { id }, include: { _count: { select: { orderItems: true } } } });
  if (!p || p.sellerId !== user.id) return { success: false, error: 'Không tìm thấy sản phẩm' };
  if (p._count.orderItems > 0) return { success: false, error: 'Sản phẩm đã có đơn hàng nên không xóa được. Hãy chuyển về bản nháp để ngừng bán.' };
  await db.product.delete({ where: { id } });
  revalidateShop(p.slug);
  return { success: true };
}

export async function deleteProductFileAction(fileId: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return { success: false, error: 'Bạn cần đăng nhập' };
  const file = await db.productFile.findUnique({ where: { id: fileId }, include: { _count: { select: { releases: true } }, product: { select: { sellerId: true, status: true, slug: true, installGuide: true, privateLink: true, _count: { select: { files: { where: { removedAt: null } }, orderItems: true } } } } } });
  if (!file || file.removedAt || file.product.sellerId !== user.id) return { success: false, error: 'Không tìm thấy file' };
  if (file.product.status === 'PUBLISHED' && file.product._count.files === 1 && !file.product.installGuide && !file.product.privateLink) {
    return { success: false, error: 'Sản phẩm đang bán cần ít nhất một file, hướng dẫn hoặc link riêng.' };
  }
  // The stored blob stays: buyers' past downloads never break mid-way, and storage is cheap.
  // Once someone bought the product or a release shipped the file, it only leaves the latest set:
  // Standard buyers keep what they paid for and the release history keeps its files.
  if (file._count.releases > 0 || file.product._count.orderItems > 0) await db.productFile.update({ where: { id: fileId }, data: { removedAt: new Date() } });
  else await db.productFile.delete({ where: { id: fileId } });
  revalidateShop(file.product.slug);
  return { success: true };
}

/** Publish a new version: snapshot the current files, update the shown version and tell every buyer. */
export async function publishReleaseAction(productId: string, input: { version: string; notes: string }): Promise<Result<{ version: string; notified: number }>> {
  const user = await currentUser();
  if (!canSell(user)) return { success: false, error: 'Tài khoản của bạn chưa được admin cấp quyền bán sản phẩm' };
  const p = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, slug: true, title: true, sellerId: true, status: true, installGuide: true, privateLink: true, files: { where: { removedAt: null }, select: { id: true } }, releases: { orderBy: { createdAt: 'desc' }, select: { version: true, createdAt: true } } },
  });
  if (!p || p.sellerId !== user!.id) return { success: false, error: 'Không tìm thấy sản phẩm' };
  if (p.status === 'HIDDEN') return { success: false, error: 'Sản phẩm đang bị quản trị viên ẩn' };
  if (p.files.length === 0 && !p.installGuide && !p.privateLink) return { success: false, error: 'Bản phát hành cần ít nhất một file, hướng dẫn hoặc link riêng.' };
  // A double click or a quick retry must not email every buyer twice.
  if (p.releases[0] && Date.now() - p.releases[0].createdAt.getTime() < 2 * 60_000) return { success: false, error: 'Bạn vừa phát hành một bản. Hãy đợi vài phút rồi thử lại.' };
  const parsed = parseReleaseInput(input, p.releases.map(r => r.version));
  if (!parsed.ok) return { success: false, error: parsed.error };

  try {
    await db.$transaction([
      db.productRelease.create({ data: { productId, version: parsed.version, notes: parsed.notes, files: { connect: p.files } } }),
      db.product.update({ where: { id: productId }, data: { version: parsed.version } }),
    ]);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { success: false, error: `Bản ${parsed.version} đã được phát hành` };
    throw err;
  }
  const notified = await countUpdateBuyers(p.id, p.sellerId);
  after(() => notifyBuyersOfRelease(p, parsed.version, parsed.notes).catch(err => console.error('[publishRelease] notify failed', err)));
  revalidateShop(p.slug);
  return { success: true, version: parsed.version, notified };
}

/* ── Public ────────────────────────────────────────────────── */

export type ProductCard = {
  id: string; slug: string; title: string; summary: string; category: string; price: number; fullPrice: number | null;
  coverImage: string | null; seller: { name: string; username: string | null; image: string | null }; sales: number;
  /** Listed within the last two weeks. */
  isNew: boolean;
  categoryLabel: string;
  /** CATEGORY_COLORS key. */
  categoryColor: string;
};

const cardSelect = {
  id: true, slug: true, title: true, summary: true, category: true, price: true, fullPrice: true, coverImage: true, publishedAt: true,
  seller: { select: { name: true, username: true, image: true } },
  _count: { select: { orderItems: { where: { order: { status: 'PAID' as const } } } } },
} satisfies Prisma.ProductSelect;

const NEW_FOR_MS = 14 * 24 * 60 * 60 * 1000;
type Lookup = Awaited<ReturnType<typeof getCategoryLookup>>;
const toCard = ({ _count, publishedAt, ...p }: Prisma.ProductGetPayload<{ select: typeof cardSelect }>, lookup: Lookup): ProductCard => {
  const cat = lookup(p.category);
  return { ...p, sales: _count.orderItems, isNew: !!publishedAt && Date.now() - publishedAt.getTime() < NEW_FOR_MS, categoryLabel: cat.label, categoryColor: cat.color };
};

export async function getShopProductsAction({ q, category, sellerId }: { q?: string; category?: string; sellerId?: string } = {}) {
  const search = q?.trim().slice(0, 100);
  const products = await db.product.findMany({
    where: {
      status: 'PUBLISHED',
      seller: { status: 'ACTIVE', canSell: true },
      ...(sellerId && { sellerId }),
      ...(category && isCategorySlug(category) && { category }),
      ...(search && { OR: [{ title: { contains: search, mode: 'insensitive' } }, { summary: { contains: search, mode: 'insensitive' } }] }),
    },
    orderBy: { publishedAt: 'desc' },
    take: 60,
    select: cardSelect,
  });
  const lookup = await getCategoryLookup();
  return products.map(p => toCard(p, lookup));
}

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
  inCart: boolean;
  inCartTier: 'STANDARD' | 'FULL' | null;
  hasGuide: boolean;
  hasPrivateLink: boolean;
  /** Present only with access. */
  installGuide: string | null;
  privateLink: string | null;
  files: { id: string; name: string; size: number }[];
  /** Newest first. File lists only when the viewer's purchase covers that release; `locked` = needs Full. */
  releases: { id: string; version: string; notes: string; createdAt: string; locked: boolean; files: { id: string; name: string; size: number }[] }[];
};

export async function getProductBySlugAction(slug: string): Promise<ProductDetail | null> {
  const session = await auth();
  const viewer = session?.user;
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
  const onSale = p.status === 'PUBLISHED' && p.seller.status === 'ACTIVE' && p.seller.canSell;
  if (!onSale && !isOwner && !ent) return null;
  const access = isOwner ? 'owner' : ent ? 'buyer' : 'none';
  const full = isOwner || ent?.tier === 'FULL';
  const since = ent?.tier === 'STANDARD' ? ent.since : null;
  const cartItem = viewer?.id ? await db.cartItem.findUnique({ where: { userId_productId: { userId: viewer.id, productId: p.id } }, select: { tier: true } }) : null;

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
    inCart: !!cartItem, inCartTier: cartItem?.tier ?? null,
    hasGuide: !!installGuide, hasPrivateLink: !!privateLink,
    installGuide: access === 'none' ? null : installGuide,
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

