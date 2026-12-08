'use client';

import { signOut } from 'next-auth/react';

/** Sign out and come back to the same consent screen through the login page, as another account. */
export default function SwitchAccount({ back }: { back: string }) {
  return (
    <button type="button" onClick={() => signOut({ callbackUrl: `/login?callbackUrl=${encodeURIComponent(back)}` })}
      className="font-semibold text-primary hover:underline">
      Dùng tài khoản khác
    </button>
  );
}
