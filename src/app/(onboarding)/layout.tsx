import type { ReactNode } from 'react';
import Link from 'next/link';
import BrandLogo from '@/components/shared/BrandLogo';

export const metadata = { robots: { index: false, follow: false } };

/** Onboarding: the wordmark at the top-left (as on the sign-in pages) and one glass card in the middle. */
export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="ui-onboarding flex min-h-dvh flex-col">
      <header className="flex w-full items-center px-5 py-6 sm:px-10">
        <Link href="/" className="flex items-center gap-2" aria-label="Lenote — Trang chủ">
          <BrandLogo size={32} /><span className="ui-wordmark">Lenote<span>.dev</span></span>
        </Link>
      </header>
      <main className="flex flex-1 justify-center px-4 pb-12 sm:items-center sm:pb-20">{children}</main>
    </div>
  );
}
