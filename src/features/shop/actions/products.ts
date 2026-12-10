'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { Prisma, type ProductStatus } from '@prisma/client';
import { getPaymentAccount } from '@/features/consultations/server/core';
import { isCategorySlug, parseProductInput, parseReleaseInput, publishBlocker, type ProductInput } from '../lib/product';
import { getCategoryLookup, getVisibleCategories } from '../server/categories';
import { countUpdateBuyers, notifyBuyersOfRelease } from '../server/core';
import { cardSelect, getProductDetail, toCard, type ProductCard, type ProductDetail } from '../server/catalog';
import { createProduct } from '../server/seller';

export type { ProductCard, ProductDetail };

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
      price: p.price, fullPrice: p.fullPrice, trialDays: p.trialDays, coverImage: p.coverImage, version: p.version ?? '', installGuide: p.installGuide ?? '', privateLink: p.privateLink ?? '', files: p.files,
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

  if (!id) return createProduct(user!.id, input);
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

export async function getProductBySlugAction(slug: string): Promise<ProductDetail | null> {
  const session = await auth();
  return getProductDetail(slug, session?.user?.id);
}

