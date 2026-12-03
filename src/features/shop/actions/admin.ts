'use server';

import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/authorization';
import { revalidatePath } from 'next/cache';
import type { Prisma, ProductStatus } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { sendConsultationEmail } from '@/lib/email';
import { SITE_URL } from '@/lib/seo';
import { formatVnd } from '@/features/consultations/lib/payment';
import { notifySellers, releaseStaleOrders } from '../server/core';

type Result = { success: true } | { success: false; error: string };

const refresh = () => { revalidatePath('/admin/payments'); revalidatePath('/orders'); revalidatePath('/admin/products'); };

/* ── Orders ────────────────────────────────────────────────── */

export type OrderQueue = 'awaiting' | 'all';

export type AdminOrderRow = {
  id: string; code: string | null; total: number; status: string; createdAt: string;
  reportedAt: string | null; paidAt: string | null; refundedAt: string | null; note: string | null;
  buyer: { name: string; email: string | null };
  items: { title: string; price: number; sellerName: string }[];
};

/** Orders waiting for the transfer to be matched (reported first, including late ones), or all paid-flow orders. */
export async function getAdminOrdersAction({ queue, q }: { queue: OrderQueue; q?: string }) {
  await requireAdmin();
  await releaseStaleOrders();
  const search = q?.trim();
  const awaiting: Prisma.OrderWhereInput = { OR: [{ status: 'AWAITING_PAYMENT' }, { status: 'CANCELLED', paymentReportedAt: { not: null }, paidAt: null }] };
  const where: Prisma.OrderWhereInput = {
    total: { gt: 0 },
    ...(queue === 'awaiting' && awaiting),
    ...(search && {
      AND: [{ OR: [
        { paymentCode: { contains: search.toUpperCase() } },
        { buyer: { name: { contains: search, mode: 'insensitive' } } },
        { buyer: { email: { contains: search, mode: 'insensitive' } } },
      ] }],
    }),
  };
  const [rows, awaitingCount] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: queue === 'awaiting' ? [{ paymentReportedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] : { createdAt: 'desc' },
      take: 100,
      include: { buyer: { select: { name: true, email: true } }, items: { select: { title: true, price: true, product: { select: { seller: { select: { name: true } } } } } } },
    }),
    db.order.count({ where: { total: { gt: 0 }, ...awaiting } }),
  ]);
  return {
    awaitingCount,
    rows: rows.map((o): AdminOrderRow => ({
      id: o.id, code: o.paymentCode, total: o.total, status: o.status, createdAt: o.createdAt.toISOString(),
      reportedAt: o.paymentReportedAt?.toISOString() ?? null, paidAt: o.paidAt?.toISOString() ?? null, refundedAt: o.refundedAt?.toISOString() ?? null,
      note: o.cancelReason, buyer: o.buyer,
      items: o.items.map(i => ({ title: i.title, price: i.price, sellerName: i.product.seller.name })),
    })),
  };
}

async function loadOrder(id: string) {
  return db.order.findUnique({ where: { id }, include: { buyer: { select: { id: true, email: true } } } });
}

/** The transfer arrived: unlock the products (also for an order that expired before the money came in). */
export async function confirmOrderPaymentAction(id: string): Promise<Result> {
  const admin = await requireAdmin();
  const o = await loadOrder(id);
  if (!o || o.total <= 0) return { success: false, error: 'Không tìm thấy đơn hàng' };
  const updated = await db.order.updateMany({
    where: { id, paidAt: null, status: { in: ['AWAITING_PAYMENT', 'CANCELLED'] } },
    data: { status: 'PAID', paidAt: new Date(), paymentConfirmedById: admin.id, cancelReason: null },
  });
  if (updated.count === 0) return { success: false, error: 'Đơn hàng đã được xử lý' };
  void createNotificationAction(o.buyerId, 'SYSTEM', 'Đơn hàng đã được thanh toán', { message: `${o.paymentCode} · sản phẩm đã sẵn sàng`, link: '/orders' });
  if (o.buyer.email) void sendConsultationEmail({
    to: o.buyer.email, subject: `Đơn hàng ${o.paymentCode} đã được xác nhận`, heading: 'Sản phẩm đã sẵn sàng',
    lines: [`Chúng tôi đã nhận **${formatVnd(o.total)}** cho đơn **${o.paymentCode}**.`, 'Bạn có thể tải file và xem hướng dẫn cài đặt trong trang **Đơn hàng**.'],
    ctaUrl: `${SITE_URL}/orders`, ctaLabel: 'Xem đơn hàng',
  });
  void notifySellers(id);
  refresh();
  return { success: true };
}

/** No matching transfer: cancel the order and tell the buyer. */
export async function rejectOrderPaymentAction(id: string, reason?: string): Promise<Result> {
  await requireAdmin();
  const note = (reason ?? '').trim().slice(0, 300) || 'Không tìm thấy giao dịch chuyển khoản';
  const o = await loadOrder(id);
  if (!o) return { success: false, error: 'Không tìm thấy đơn hàng' };
  const updated = await db.order.updateMany({ where: { id, paidAt: null, status: { in: ['AWAITING_PAYMENT', 'CANCELLED'] } }, data: { status: 'CANCELLED', cancelReason: note } });
  if (updated.count === 0) return { success: false, error: 'Đơn hàng đã được xử lý' };
  void createNotificationAction(o.buyerId, 'SYSTEM', 'Chưa nhận được thanh toán đơn hàng', { message: `${o.paymentCode} · ${note}`, link: '/orders' });
  refresh();
  return { success: true };
}

/** Money sent back to the buyer (outside the system): access is revoked and sellers lose the earnings. */
export async function refundOrderAction(id: string, reason?: string): Promise<Result> {
  await requireAdmin();
  const note = (reason ?? '').trim().slice(0, 300) || 'Đã hoàn tiền';
  const o = await loadOrder(id);
  if (!o) return { success: false, error: 'Không tìm thấy đơn hàng' };
  const updated = await db.order.updateMany({ where: { id, status: 'PAID', total: { gt: 0 } }, data: { status: 'REFUNDED', refundedAt: new Date(), cancelReason: note } });
  if (updated.count === 0) return { success: false, error: 'Chỉ hoàn được đơn đã thanh toán' };
  void createNotificationAction(o.buyerId, 'SYSTEM', `Đã hoàn ${formatVnd(o.total)} cho đơn ${o.paymentCode}`, { message: note, link: '/orders' });
  refresh();
  return { success: true };
}

/* ── Products ──────────────────────────────────────────────── */

export type AdminProductRow = {
  id: string; slug: string; title: string; price: number; status: ProductStatus; sales: number; updatedAt: string;
  seller: { name: string; email: string | null };
};

export async function getAdminProductsAction(q?: string): Promise<AdminProductRow[]> {
  await requireAdmin();
  const search = q?.trim();
  const rows = await db.product.findMany({
    where: search ? { OR: [{ title: { contains: search, mode: 'insensitive' } }, { seller: { name: { contains: search, mode: 'insensitive' } } }] } : {},
    orderBy: { updatedAt: 'desc' },
    take: 200,
    select: { id: true, slug: true, title: true, price: true, status: true, updatedAt: true, seller: { select: { name: true, email: true } }, _count: { select: { orderItems: { where: { order: { status: 'PAID' } } } } } },
  });
  return rows.map(({ _count, updatedAt, ...r }) => ({ ...r, sales: _count.orderItems, updatedAt: updatedAt.toISOString() }));
}

/** Hide a product from the shop (buyers keep access), or give it back to its seller as a draft. */
export async function setProductHiddenAction(id: string, hidden: boolean): Promise<Result> {
  await requireAdmin();
  const p = await db.product.findUnique({ where: { id }, select: { sellerId: true, title: true, slug: true, status: true } });
  if (!p) return { success: false, error: 'Không tìm thấy sản phẩm' };
  await db.product.update({ where: { id }, data: { status: hidden ? 'HIDDEN' : 'DRAFT' } });
  void createNotificationAction(p.sellerId, 'SYSTEM', hidden ? `Sản phẩm “${p.title}” đã bị ẩn khỏi cửa hàng` : `Sản phẩm “${p.title}” đã được mở lại`, {
    message: hidden ? 'Liên hệ quản trị viên nếu bạn cần biết lý do.' : 'Sản phẩm đang ở bản nháp, bạn có thể đăng bán lại.',
    link: '/shop/manage',
  });
  revalidatePath('/shop');
  revalidatePath(`/shop/${p.slug}`);
  refresh();
  return { success: true };
}
