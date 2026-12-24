import 'server-only';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { createNotificationAction } from '@/lib/notifications';
import { formatVnd } from '@/features/consultations/lib/payment';
import { sendConsultationEmail } from '@/lib/email';
import { SITE_URL } from '@/lib/seo';
import { ORDER_HOLD_HOURS, trialState } from '../lib/product';

/* Server-only helpers shared by the shop actions and routes (not callable from the client). */

export const STALE_REASON = 'Quá hạn chuyển khoản';

/** Cancel unpaid orders whose buyer never reported a transfer in time. Cheap enough to run on every read. */
export async function releaseStaleOrders() {
  await db.order.updateMany({
    where: { status: 'AWAITING_PAYMENT', paymentReportedAt: null, createdAt: { lt: new Date(Date.now() - ORDER_HOLD_HOURS * 3600_000) } },
    data: { status: 'CANCELLED', cancelReason: STALE_REASON },
  });
}

/**
 * What a buyer owns: FULL gets every file, including later updates. STANDARD gets the files that
 * existed when they ordered (`since`); `paid` is what that cost, for the upgrade price.
 */
export type Entitlement = { tier: 'FULL' } | { tier: 'STANDARD'; since: Date; paid: number };

/** This user's paid (not refunded) purchases, among `productIds` when given. */
export async function entitlements(userId: string | undefined, productIds?: string[]) {
  const map = new Map<string, Entitlement>();
  if (!userId) return map;
  const rows = await db.orderItem.findMany({
    where: { order: { buyerId: userId, status: 'PAID' }, ...(productIds && { productId: { in: productIds } }) },
    select: { productId: true, tier: true, price: true, order: { select: { createdAt: true } } },
    orderBy: { order: { createdAt: 'asc' } },
  });
  for (const r of rows) {
    const had = map.get(r.productId);
    if (r.tier === 'FULL') map.set(r.productId, { tier: 'FULL' });
    else if (!had) map.set(r.productId, { tier: 'STANDARD', since: r.order.createdAt, paid: r.price });
  }
  return map;
}

/** Products this user has bought in any tier. */
export async function ownedProductIds(userId: string | undefined, productIds?: string[]) {
  return new Set((await entitlements(userId, productIds)).keys());
}

/** Whether this purchase covers the file: Full covers all, Standard only files uploaded before the order. */
export const coversFile = (e: Entitlement, f: { createdAt: Date }) => e.tier === 'FULL' || f.createdAt <= e.since;

/** The file set a Standard buyer got: what was in the latest set when they ordered. */
export const inStandardSnapshot = (since: Date, f: { createdAt: Date; removedAt: Date | null }) =>
  f.createdAt <= since && (!f.removedAt || f.removedAt > since);

type Sellable = { status: string; seller: { status: string; canSell: boolean } };
/** Listed and buyable right now. */
export const isOnSale = (p: Sellable) => p.status === 'PUBLISHED' && p.seller.status === 'ACTIVE' && p.seller.canSell;

/** A viewer's trial of a product they have not bought. The product itself locks when it ends (see /api/shop/license). */
export async function viewerTrial(userId: string | undefined, p: Sellable & { id: string; trialDays: number | null }) {
  const onSale = isOnSale(p);
  const row = userId && p.trialDays && onSale
    ? await db.productTrial.findUnique({ where: { productId_userId: { productId: p.id, userId } }, select: { endsAt: true } })
    : null;
  const state = trialState({ trialDays: p.trialDays, onSale }, !!userId, row?.endsAt ?? null);
  return state && { state, endsAt: row?.endsAt ?? null };
}

/** Whether a trial lets its viewer download: before the first run and until the days are over. */
export const trialUnlocks = (t: Awaited<ReturnType<typeof viewerTrial>>) => t?.state === 'ready' || t?.state === 'active';

type DownloadableFile = { createdAt: Date; removedAt: Date | null; product: Sellable & { id: string; sellerId: string; trialDays: number | null } };

/** Whether this user may download a product's file: its seller, a buyer, or a member trying it (current files only). */
export async function canDownloadFile(user: { id?: string } | null | undefined, file: DownloadableFile) {
  if (!user?.id) return false;
  // Admins buy like everyone else; moderation (hide) does not need the files.
  if (user.id === file.product.sellerId) return true;
  const e = (await entitlements(user.id, [file.product.id])).get(file.product.id);
  if (e) return coversFile(e, file);
  return !file.removedAt && trialUnlocks(await viewerTrial(user.id, file.product));
}

/** For the download route: the file when the current user may download it. */
export async function authorizeProductFile(fileId: string) {
  const session = await auth();
  const file = await db.productFile.findUnique({ where: { id: fileId }, include: { product: { select: { id: true, sellerId: true, status: true, trialDays: true, seller: { select: { status: true, canSell: true } } } } } });
  if (!file || !(await canDownloadFile(session?.user, file))) return null;
  return file;
}

/** "You sold …" notifications once an order is paid. */
export async function notifySellers(orderId: string) {
  const items = await db.orderItem.findMany({ where: { orderId }, select: { sellerId: true, title: true, price: true, platformFee: true } });
  for (const i of items) {
    void createNotificationAction(i.sellerId, 'SYSTEM', `Bạn vừa bán “${i.title}”`, {
      message: i.price > 0 ? `+${formatVnd(i.price - i.platformFee)} thu nhập` : 'Một người vừa nhận sản phẩm miễn phí của bạn',
      link: '/earnings',
    });
  }
}

/** Buyers whose purchase includes updates (Full, or any purchase of a single-tier product). */
const updateBuyersWhere = (productId: string, sellerId: string) =>
  ({ id: { not: sellerId }, orders: { some: { status: 'PAID' as const, items: { some: { productId, tier: 'FULL' as const } } } } });

/** "Version X is out" to everyone whose purchase includes updates, one email at a time (Resend rate limits bursts). */
export async function notifyBuyersOfRelease(product: { id: string; slug: string; title: string; sellerId: string }, version: string, notes: string) {
  const buyers = await db.user.findMany({
    where: { ...updateBuyersWhere(product.id, product.sellerId), status: 'ACTIVE' },
    select: { id: true, email: true },
  });
  const link = `/shop/${product.slug}#library`;
  const firstLines = notes.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 5);
  for (const b of buyers) {
    await createNotificationAction(b.id, 'SYSTEM', `“${product.title}” có bản ${version}`, { message: firstLines[0]?.slice(0, 140) ?? 'Bản cập nhật mới đã sẵn sàng để tải', link });
    if (b.email) {
      await sendConsultationEmail({
        to: b.email,
        subject: `${product.title} ${version} đã phát hành`,
        heading: `${product.title} có bản ${version}`,
        lines: ['Sản phẩm bạn đã mua vừa có bản cập nhật. Bạn tải bản mới **miễn phí**.', ...firstLines],
        ctaUrl: `${SITE_URL}${link}`,
        ctaLabel: 'Tải bản mới',
      });
      await new Promise(r => setTimeout(r, 600));
    }
  }
  return buyers.length;
}

/** People a release reaches: owners whose purchase includes updates, excluding the seller. */
export const countUpdateBuyers = (productId: string, sellerId: string) => db.user.count({ where: updateBuyersWhere(productId, sellerId) });

/** Anyone who owns the product in any tier. */
export const countBuyers = (productId: string, sellerId: string) =>
  db.user.count({ where: { id: { not: sellerId }, orders: { some: { status: 'PAID', items: { some: { productId } } } } } });
