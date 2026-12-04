'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import type { Tier } from '../lib/product';
import * as cart from '../server/cart';
import type { CartLine, MyOrder, OrderPayment } from '../server/cart';

export type { CartLine, MyOrder, OrderPayment };

/* The signed-in visitor's cart and orders; the rules live in ../server/cart (shared with the MCP connector). */

async function activeUserId() {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id }, select: { status: true } });
  return user?.status === 'ACTIVE' ? id : null;
}

export async function getCartAction(): Promise<CartLine[]> {
  const userId = await activeUserId();
  return userId ? cart.getCart(userId) : [];
}

export async function getCartCountAction(): Promise<number> {
  const session = await auth();
  return session?.user?.id ? cart.getCartCount(session.user.id) : 0;
}

/** Add (or switch the tier of) a product in the cart. A Standard owner adding Full gets the upgrade price. */
export async function addToCartAction(productId: string, wantedTier: Tier = 'FULL') {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập để mua sản phẩm' };
  return cart.addToCart(userId, productId, wantedTier);
}

export async function removeFromCartAction(productId: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return cart.removeFromCart(userId, productId);
}

/** Turn the buyable part of the cart into one order. Free-only orders are paid right away. */
export async function checkoutAction() {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return cart.checkout(userId);
}

/** Get a free product without going through the cart. */
export async function claimFreeProductAction(productId: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return cart.claimFreeProduct(userId, productId);
}

export async function getMyOrdersAction(): Promise<MyOrder[]> {
  const userId = await activeUserId();
  return userId ? cart.getMyOrders(userId) : [];
}

export async function getOrderPaymentAction(orderId: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return cart.getOrderPayment(userId, orderId);
}

/** Buyer says they've transferred: the order no longer expires and admins are asked to check. */
export async function reportOrderPaymentAction(orderId: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return cart.reportOrderPayment(userId, orderId);
}

/** Only unpaid orders the buyer hasn't reported a transfer for can be cancelled. */
export async function cancelOrderAction(orderId: string) {
  const userId = await activeUserId();
  if (!userId) return { success: false as const, error: 'Bạn cần đăng nhập' };
  return cart.cancelOrder(userId, orderId);
}
