'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { getCartCountAction } from '../actions/cart';

export const CART_EVENT = 'cart:changed';

/** Tell the header cart badge the new item count (after add/remove/checkout). */
export const announceCart = (count: number) => window.dispatchEvent(new CustomEvent<number>(CART_EVENT, { detail: count }));

/** Header cart icon with the number of items. */
export default function CartButton() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    getCartCountAction().then(n => { if (alive) setCount(n); }).catch(() => {});
    const onChange = (e: Event) => setCount((e as CustomEvent<number>).detail);
    window.addEventListener(CART_EVENT, onChange);
    return () => { alive = false; window.removeEventListener(CART_EVENT, onChange); };
  }, []);
  return (
    <Link href="/cart" className="ui-icon-button relative" aria-label={count ? `Giỏ hàng (${count} sản phẩm)` : 'Giỏ hàng'}>
      <ShoppingCart size={18} />
      {count > 0 && (
        <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-brand text-white text-[10px] font-bold leading-4 text-center tabular-nums">{count > 9 ? '9+' : count}</span>
      )}
    </Link>
  );
}
