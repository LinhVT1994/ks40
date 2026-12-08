'use client';

import { signOut } from 'next-auth/react';

/** Sign out and come back to the same consent screen through the login page, as another account. */
export default function SwitchAccount({ back }: { back: string }) {
  return (
    <button type="button" onClick={() => signOut({ callbackUrl: `/login?callbackUrl=${encodeURIComponent(back)}` })}
      className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white">
      Đổi tài khoản
    </button>
  );
}
