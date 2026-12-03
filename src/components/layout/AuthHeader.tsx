import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import BrandLogo from '@/components/shared/BrandLogo';

/** On phones and tablets the home link sits here; on laptops it moves below the form (see AuthLayout). */
export default function AuthHeader() {
  return (
    <header className="relative z-20 flex w-full items-center justify-between gap-4 py-6 px-5 sm:px-10">
      <Link href="/" className="flex items-center gap-2" aria-label="Lenote — Trang chủ">
        <BrandLogo size={32} /><span className="ui-wordmark">Lenote<span>.dev</span></span>
      </Link>
      <Link href="/" className="ui-glass group inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full pl-3 pr-4 text-sm font-medium text-ink transition-colors hover:text-primary lg:hidden">
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        Trang chủ
      </Link>
    </header>
  );
}
