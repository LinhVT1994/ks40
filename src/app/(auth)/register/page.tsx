import RegisterForm from "@/features/auth/components/RegisterForm";
import Link from "next/link";

export default function RegisterPage() {
  return (
    <div className="ui-auth-card relative z-10">
      <div className="mb-8 text-left">
        <h2 className="text-3xl font-semibold mb-3 tracking-tight text-zinc-900 dark:text-white font-display">Tạo tài khoản mới</h2>
        <p className="text-zinc-500 dark:text-slate-400 text-sm leading-relaxed max-w-[320px] font-medium">Bắt đầu hành trình chinh phục tri thức tại <span className="font-bold text-zinc-900 dark:text-white">Lenote</span><span className="text-primary font-bold">.dev</span></p>
      </div>
      
      <RegisterForm />
      
      <div className="mt-6 text-center text-sm text-muted">
        Đã có tài khoản? <Link href="/login" className="text-primary hover:text-primary/80 font-medium transition-colors">Đăng nhập ngay</Link>
      </div>
    </div>
  );
}
