import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import BrandLogo from '@/components/shared/BrandLogo';

export default function AuthHeader() {
  return (
    // Above <main>: the back link sits lower than the header box, over main's top padding.
    <header className="relative z-20 flex w-full items-center py-6 px-5 sm:px-10">
      <Link href="/" className="flex items-center gap-2" aria-label="Lenote — Trang chủ">
        <BrandLogo size={32} /><span className="ui-wordmark hidden sm:inline">Lenote<span>.dev</span></span>
      </Link>
      {/* Back to home: centred on the page, just above the form */}
      <Link href="/" className="group absolute left-1/2 top-[140px] inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap text-sm font-medium text-muted transition-colors hover:text-primary">
        <span className="ui-glass flex h-8 w-8 items-center justify-center rounded-full transition-colors group-hover:text-primary">
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
        </span>
        Quay lại trang chủ
      </Link>
    </header>
  );
}
