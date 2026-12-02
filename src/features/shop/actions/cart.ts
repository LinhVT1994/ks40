'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { Prisma, type OrderStatus } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { generatePaymentCode, formatVnd, type PaymentAccount } from '@/features/consultations/lib/payment';
import { platformFee } from '@/features/consultations/lib/packages';
import { getFeePercent, getPaymentAccount } from '@/features/consultations/server/core';
import { MAX_CART_ITEMS, ORDER_HOLD_HOURS, tierTitle, upgradePrice, type Tier } from '../lib/product';
import { entitlements, notifySellers, ownedProductIds, releaseStaleOrders } from '../server/core';
import { getCategoryLookup } from '../server/categories';

type Result<T = object> = ({ success: true } & T) | { success: false; error: string };

const MAX_OPEN_ORDERS = 3;

async function activeUserId() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id }, select: { status: true } });
  return user?.status === 'ACTIVE' ? id : null;
}

const refresh = () => { revalidatePath('/cart'); revalidatePath('/orders'); };

/* ── Cart ──────────────────────────────────────────────────── */

export type CartLine = {
  productId: string; slug: string; title: string; price: number; coverImage: string | null; category: string; categoryLabel: string; sellerName: string;
  /** Tiered products say which tier; `upgrade` = Standard owner paying the difference for Full. */
  tiered: boolean; tier: Tier; upgrade: boolean;
  /** Why it can't be bought right now (already owned, unpublished, your own product), or null. */
  blocked: string | null;
};

export async function getCartAction(): Promise<CartLine[]> {
  const userId = await activeUserId();
  if (!userId) return [];
  const items = await db.cartItem.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    include: { product: { select: { id: true, slug: true, title: true, price: true, fullPrice: true, coverImage: true, category: true, status: true, sellerId: true, seller: { select: { name: true, status: true, canSell: true } } } } },
  });
  const owned = await entitlements(userId, items.map(i => i.productId));
  const categoryOf = await getCategoryLookup();
  return items.map(({ product: p, tier: wanted }) => {
    const tiered = p.fullPrice !== null;
    const tier: Tier = tiered ? wanted : 'FULL';
    const e = owned.get(p.id);
    const upgrade = tiered && tier === 'FULL' && e?.tier === 'STANDARD';
    const price = !tiered ? p.price : tier === 'STANDARD' ? p.price : upgrade ? upgradePrice(p.fullPrice!, (e as { paid: number }).paid) : p.fullPrice!;
    const blocked =
      p.sellerId === userId ? 'Sản phẩm của bạn'
      : e && !upgrade ? (tiered && e.tier === 'STANDARD' ? 'Bạn đã có gói Thường' : 'Bạn đã sở hữu')
      : p.status !== 'PUBLISHED' || p.seller.status !== 'ACTIVE' || !p.seller.canSell ? 'Đã ngừng bán'
      : null;
    return { productId: p.id, slug: p.slug, title: p.title, price, coverImage: p.coverImage, category: p.category, categoryLabel: categoryOf(p.category).label, sellerName: p.seller.name, tiered, tier, upgrade, blocked };
  });
}

export async function getCartCountAction(): Promise<number> {
  const session = await auth();
  if (!session?.user?.id) return 0;
  return db.cartItem.count({ where: { userId: session.user.id } });
}

/** Add (or switch the tier of) a product in the cart. A Standard owner adding Full gets the upgrade price. */
export async function addToCartAction(productId: string, wantedTier: Tier = 'FULL'): Promise<Result<{ count: number }>> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập để mua sản phẩm' };
  const p = await db.product.findUnique({ where: { id: productId }, select: { status: true, sellerId: true, fullPrice: true, seller: { select: { status: true, canSell: true } } } });
  if (!p || p.status !== 'PUBLISHED' || p.seller.status !== 'ACTIVE' || !p.seller.canSell) return { success: false, error: 'Sản phẩm không còn bán' };
  if (p.sellerId === userId) return { success: false, error: 'Đây là sản phẩm của bạn' };
  const tier: Tier = p.fullPrice !== null && wantedTier === 'STANDARD' ? 'STANDARD' : 'FULL';
  const e = (await entitlements(userId, [productId])).get(productId);
  if (e?.tier === 'FULL' || (e && (tier === 'STANDARD' || p.fullPrice === null))) return { success: false, error: e.tier === 'STANDARD' && p.fullPrice !== null ? 'Bạn đã có gói Thường. Chọn gói Full để nâng cấp.' : 'Bạn đã sở hữu sản phẩm này' };
  const count = await db.cartItem.count({ where: { userId } });
  if (count >= MAX_CART_ITEMS) return { success: false, error: `Giỏ hàng tối đa ${MAX_CART_ITEMS} sản phẩm` };
  await db.cartItem.upsert({ where: { userId_productId: { userId, productId } }, update: { tier }, create: { userId, productId, tier } });
  refresh();
  return { success: true, count: await db.cartItem.count({ where: { userId } }) };
}

export async function removeFromCartAction(productId: string): Promise<Result<{ count: number }>> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  await db.cartItem.deleteMany({ where: { userId, productId } });
  refresh();
  return { success: true, count: await db.cartItem.count({ where: { userId } }) };
}

/* ── Checkout ──────────────────────────────────────────────── */

export type OrderPayment = { code: string; amount: number; account: PaymentAccount; holdUntil: string | null; reported: boolean };

/** Turn the buyable part of the cart into one order. Free-only orders are paid right away. */
export async function checkoutAction(): Promise<Result<{ orderId: string; payment: OrderPayment | null }>> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  await releaseStaleOrders();
  const lines = (await getCartAction()).filter(l => !l.blocked);
  if (lines.length === 0) return { success: false, error: 'Giỏ hàng không có sản phẩm nào mua được' };

  const total = lines.reduce((n, l) => n + l.price, 0);
  const account = total > 0 ? await getPaymentAccount() : null;
  if (total > 0 && !account) return { success: false, error: 'Hệ thống tạm thời chưa nhận thanh toán. Hãy thử lại sau.' };
  if (total > 0) {
    const open = await db.order.count({ where: { buyerId: userId, status: 'AWAITING_PAYMENT' } });
    if (open >= MAX_OPEN_ORDERS) return { success: false, error: `Bạn đang có ${open} đơn chờ thanh toán. Hãy thanh toán hoặc hủy bớt trước.` };
  }

  const feePercent = await getFeePercent();
  const sellers = new Map((await db.product.findMany({ where: { id: { in: lines.map(l => l.productId) } }, select: { id: true, sellerId: true } })).map(p => [p.id, p.sellerId]));
  const items = lines.map(l => ({
    productId: l.productId, sellerId: sellers.get(l.productId)!, title: tierTitle(l.title, l.tiered, l.tier, l.upgrade),
    price: l.price, platformFee: platformFee(l.price, feePercent), tier: l.tier, upgrade: l.upgrade,
  }));

  let order: { id: string; paymentCode: string | null; createdAt: Date } | null = null;
  for (let attempt = 0; attempt < 3 && !order; attempt++) {
    try {
      order = await db.$transaction(async tx => {
        const created = await tx.order.create({
          data: {
            buyerId: userId, total,
            ...(total > 0 ? { paymentCode: generatePaymentCode(randomInt, 'LS') } : { status: 'PAID', paidAt: new Date() }),
            items: { create: items },
          },
          select: { id: true, paymentCode: true, createdAt: true },
        });
        await tx.cartItem.deleteMany({ where: { userId, productId: { in: items.map(i => i.productId) } } });
        return created;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
      throw err;
    }
  }
  if (!order) return { success: false, error: 'Không tạo được đơn hàng, hãy thử lại' };

  if (total === 0) void notifySellers(order.id);
  refresh();
  revalidatePath('/shop');
  return {
    success: true,
    orderId: order.id,
    payment: account && order.paymentCode ? { code: order.paymentCode, amount: total, account, reported: false, holdUntil: holdUntil(order.createdAt) } : null,
  };
}

const holdUntil = (createdAt: Date) => new Date(createdAt.getTime() + ORDER_HOLD_HOURS * 3600_000).toISOString();

/** Get a free product without going through the cart. */
export async function claimFreeProductAction(productId: string): Promise<Result> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  const p = await db.product.findUnique({ where: { id: productId }, select: { title: true, price: true, fullPrice: true, status: true, sellerId: true, seller: { select: { status: true, canSell: true } } } });
  if (!p || p.status !== 'PUBLISHED' || p.seller.status !== 'ACTIVE' || !p.seller.canSell || p.price !== 0) return { success: false, error: 'Sản phẩm không còn miễn phí' };
  if (p.sellerId === userId) return { success: false, error: 'Đây là sản phẩm của bạn' };
  if ((await ownedProductIds(userId, [productId])).has(productId)) return { success: true };
  const order = await db.order.create({
    data: { buyerId: userId, total: 0, status: 'PAID', paidAt: new Date(), items: { create: [{ productId, sellerId: p.sellerId, title: tierTitle(p.title, p.fullPrice !== null, p.fullPrice !== null ? 'STANDARD' : 'FULL', false), price: 0, tier: p.fullPrice !== null ? 'STANDARD' : 'FULL' }] } },
    select: { id: true },
  });
  await db.cartItem.deleteMany({ where: { userId, productId } });
  void notifySellers(order.id);
  refresh();
  return { success: true };
}

/* ── Orders ────────────────────────────────────────────────── */

export type MyOrder = {
  id: string; code: string | null; total: number; status: OrderStatus; createdAt: string; paidAt: string | null;
  reported: boolean; holdUntil: string | null; cancelReason: string | null; refunded: boolean;
  items: { productId: string; slug: string; title: string; price: number; /** Latest version, when released after this order was paid. */ newVersion: string | null; /** Standard purchase: the new version needs Full. */ newVersionNeedsFull: boolean }[];
};

export async function getMyOrdersAction(): Promise<MyOrder[]> {
  const userId = await activeUserId();
  if (!userId) return [];
  await releaseStaleOrders();
  const owned = await entitlements(userId);
  const orders = await db.order.findMany({
    where: { buyerId: userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { items: { select: { productId: true, title: true, price: true, tier: true, product: { select: { slug: true, releases: { orderBy: { createdAt: 'desc' }, take: 1, select: { version: true, createdAt: true } } } } } } },
  });
  return orders.map(o => ({
    id: o.id, code: o.paymentCode, total: o.total, status: o.status, createdAt: o.createdAt.toISOString(), paidAt: o.paidAt?.toISOString() ?? null,
    reported: !!o.paymentReportedAt, cancelReason: o.cancelReason, refunded: !!o.refundedAt,
    holdUntil: o.status === 'AWAITING_PAYMENT' && !o.paymentReportedAt ? holdUntil(o.createdAt) : null,
    items: o.items.map(i => {
      const latest = i.product.releases[0];
      // After an upgrade the badge belongs to the Full order, not the old Standard one.
      const superseded = i.tier === 'STANDARD' && owned.get(i.productId)?.tier === 'FULL';
      const newer = !superseded && o.status === 'PAID' && latest && latest.createdAt > (i.tier === 'STANDARD' ? o.createdAt : o.paidAt ?? o.createdAt);
      return { productId: i.productId, slug: i.product.slug, title: i.title, price: i.price, newVersion: newer ? latest.version : null, newVersionNeedsFull: !!newer && i.tier === 'STANDARD' };
    }),
  }));
}

export async function getOrderPaymentAction(orderId: string): Promise<Result<{ payment: OrderPayment }>> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  await releaseStaleOrders();
  const o = await db.order.findUnique({ where: { id: orderId }, select: { buyerId: true, status: true, total: true, paymentCode: true, paymentReportedAt: true, createdAt: true } });
  if (!o || o.buyerId !== userId) return { success: false, error: 'Không tìm thấy đơn hàng' };
  if (o.status !== 'AWAITING_PAYMENT' || !o.paymentCode) return { success: false, error: 'Đơn hàng này không còn chờ thanh toán' };
  const account = await getPaymentAccount();
  if (!account) return { success: false, error: 'Hệ thống tạm thời chưa nhận thanh toán' };
  return { success: true, payment: { code: o.paymentCode, amount: o.total, account, reported: !!o.paymentReportedAt, holdUntil: o.paymentReportedAt ? null : holdUntil(o.createdAt) } };
}

/** Buyer says they've transferred: the order no longer expires and admins are asked to check. */
export async function reportOrderPaymentAction(orderId: string): Promise<Result<{ late: boolean }>> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  const o = await db.order.findUnique({ where: { id: orderId }, select: { buyerId: true, status: true, paymentCode: true, paymentReportedAt: true, total: true } });
  if (!o || o.buyerId !== userId || !o.paymentCode) return { success: false, error: 'Không tìm thấy đơn hàng' };
  if (o.paymentReportedAt) return { success: true, late: false };
  // Digital goods never run out, so a late transfer on an expired order is still matched and fulfilled.
  if (o.status !== 'AWAITING_PAYMENT' && o.status !== 'CANCELLED') return { success: false, error: 'Đơn hàng này không còn chờ thanh toán' };
  await db.order.updateMany({ where: { id: orderId, paymentReportedAt: null }, data: { paymentReportedAt: new Date() } });
  const admins = await db.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  for (const a of admins) void createNotificationAction(a.id, 'SYSTEM', 'Có đơn hàng báo đã chuyển khoản', { message: `${o.paymentCode} · ${formatVnd(o.total)}`, link: '/admin/payments?queue=orders' });
  refresh();
  revalidatePath('/admin/payments');
  return { success: true, late: o.status === 'CANCELLED' };
}

/** Only unpaid orders the buyer hasn't reported a transfer for can be cancelled. */
export async function cancelOrderAction(orderId: string): Promise<Result> {
  const userId = await activeUserId();
  if (!userId) return { success: false, error: 'Bạn cần đăng nhập' };
  const updated = await db.order.updateMany({
    where: { id: orderId, buyerId: userId, status: 'AWAITING_PAYMENT', paymentReportedAt: null },
    data: { status: 'CANCELLED', cancelReason: 'Bạn đã hủy đơn' },
  });
  if (updated.count === 0) return { success: false, error: 'Đơn hàng này không hủy được' };
  refresh();
  return { success: true };
}
