'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check } from 'lucide-react';
import BrandLogo from '@/components/shared/BrandLogo';

/**
 * Last onboarding screen, full-screen like the "personalising" one before it: the Lenote mark
 * (tilted as on the loading screen) gets a check badge, then a short confirmation and the way home.
 * Goes home by itself after 8s unless autoRedirect is off.
 */
export default function SuccessScreen({ userName, autoRedirect = true, applied = false }: {
  userName?: string;
  autoRedirect?: boolean;
  /** They asked to become a contributor: say what happens next. */
  applied?: boolean;
}) {
  const router = useRouter();
  const firstName = userName?.trim().split(/\s+/).at(-1);

  useEffect(() => {
    if (!autoRedirect) return;
    const t = setTimeout(() => router.push('/'), 8000);
    return () => clearTimeout(t);
  }, [router, autoRedirect]);

  return (
    <div className="ui-onboard-done">
      <div className="ui-loader-mesh" aria-hidden="true"><i /><i /><i /></div>
      <div className="ui-onboard-done-body">
        <div className="ui-onboard-done-art" aria-hidden="true">
          <BrandLogo size={64} className="ui-onboard-done-logo" />
          <span className="ui-onboard-done-badge"><Check className="h-4 w-4" strokeWidth={3.5} /></span>
        </div>
        <h1 className="ui-onboard-title mt-7">Xong rồi{firstName ? `, ${firstName}` : ''}!</h1>
        <p className="ui-onboard-lead mx-auto">Trang chủ sẽ ưu tiên bài viết thuộc các chủ đề bạn vừa chọn. Bạn có thể đổi lại trong Cài đặt bất cứ lúc nào.</p>
        {applied && <p className="ui-onboard-note">✍️ Đã gửi đăng ký cộng tác viên. Bạn sẽ nhận thông báo khi được cấp quyền viết bài.</p>}
        <button type="button" onClick={() => router.push('/')} className="ui-pill ui-pill-primary mt-8 min-w-[12rem]">
          Bắt đầu khám phá <ArrowRight className="h-4 w-4" />
        </button>
        {autoRedirect && <p className="mt-4 text-[13px] text-muted">Tự chuyển về trang chủ sau vài giây</p>}
      </div>
    </div>
  );
}
