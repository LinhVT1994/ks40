import { Suspense } from "react";
import SocialLogin from "@/features/auth/components/SocialLogin";
import LoginForm from "@/features/auth/components/LoginForm";
import Link from "next/link";

export default function LoginPage() {
  return (
    <div className="ui-auth-card relative z-10">

      <div className="text-left mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-3xl font-semibold mb-2 sm:mb-3 tracking-tight text-zinc-900 dark:text-white font-display">Đăng nhập</h1>
        <p className="text-zinc-500 dark:text-slate-400 text-xs sm:text-sm leading-relaxed max-w-[320px] font-medium">
          Tiếp tục hành trình chinh phục tri thức tại <span className="font-bold text-zinc-900 dark:text-white">Lenote</span><span className="text-primary font-bold">.dev</span>
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:gap-3 mb-4 sm:mb-6">
        <Suspense>
          <SocialLogin />
        </Suspense>
      </div>

      <div className="relative flex items-center py-3 sm:py-4">
        <div className="flex-grow border-t border-zinc-100 dark:border-white/5"></div>
        <span className="flex-shrink-0 mx-3 text-[13px] text-muted">hoặc dùng email</span>
        <div className="flex-grow border-t border-zinc-100 dark:border-white/5"></div>
      </div>

      <Suspense>
        <LoginForm />
      </Suspense>

      <div className="mt-6 sm:mt-8 text-center text-sm text-zinc-500 dark:text-slate-400">
        Chưa có tài khoản? <Link href="/register" className="text-primary hover:text-primary/80 font-medium transition-colors">Đăng ký ngay</Link>
      </div>
    </div>
  );
}
