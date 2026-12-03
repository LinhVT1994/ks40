import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import AuthHeader from "./AuthHeader";
import AuthFooter from "./AuthFooter";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ui-auth">
      <AuthHeader />
      
      <main className="ui-auth-main relative z-10">
        <aside className="ui-auth-story">
          <p className="ui-eyebrow">Không gian tri thức của bạn</p>
          <h2 className="text-ink">Những điều hay,<br />xứng đáng được<br /><span className="text-primary">lưu giữ.</span></h2>
          <p>Đọc những góc nhìn mới, ghi lại điều tâm đắc và xây dựng kho tri thức của riêng bạn cùng Lenote.</p>
          <blockquote>“Mỗi ngày, thêm một điều đáng nhớ.”</blockquote>
        </aside>
        <div className="flex w-full justify-center">{children}</div>
      </main>

      {/* Laptops: back to home, centred on the whole page below the form */}
      <div className="relative z-10 -mt-8 mb-8 hidden justify-center lg:flex">
        <Link href="/" className="ui-glass group inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full pl-3 pr-4 text-sm font-medium text-ink transition-colors hover:text-primary">
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          Trang chủ
        </Link>
      </div>
      
      <AuthFooter />
    </div>
  );
}
