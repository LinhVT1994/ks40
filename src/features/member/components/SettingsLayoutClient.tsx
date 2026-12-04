'use client';

import Link from 'next/link';
import SectionLoader from '@/components/shared/SectionLoader';
import { Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { User } from 'next-auth';
import { UserCircle, SlidersHorizontal, Shield, Bell, Plug, Landmark } from 'lucide-react';
import { PayoutAccountCard } from '@/features/consultations/components/EarningsPanel';
import type { PaymentAccount } from '@/features/consultations/lib/payment';
import SettingsProfile from './SettingsProfile';
import SettingsPreferences from './SettingsPreferences';
import SettingsSecurity from './SettingsSecurity';
import SettingsNotifications from './SettingsNotifications';
import type { TopicItem } from '@/features/admin/actions/topic';
import SettingsApiKeys from '@/features/mcp/components/SettingsApiKeys';
import type { ApiKeyRow } from '@/features/mcp/actions/keys';
import type { EmailPrefs } from '@/features/notifications/actions/prefs';

function SettingsLayoutContent({
  user,
  initialOccupation,
  initialCodeTheme,
  initialTopics,
  availableTopics,
  apiKeys,
  emailPrefs,
  payout,
}: {
  user: User;
  initialOccupation: string | null;
  initialCodeTheme: string;
  initialTopics: string[];
  availableTopics: TopicItem[];
  apiKeys: { keys: ApiKeyRow[]; isWriter: boolean; endpoint: string } | null;
  emailPrefs: EmailPrefs | null;
  /** Creators only: the bank account they are paid into. */
  payout: { account: PaymentAccount | null } | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab');
  const validTabs = ['profile', 'preferences', 'security', 'notifications', 'api', ...(payout ? ['payout'] : [])];
  const activeTab = tabParam && validTabs.includes(tabParam) ? tabParam : 'profile';

  const handleTabChange = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const TABS = [
    { id: 'profile', label: 'Hồ sơ cá nhân', icon: UserCircle, disabled: false },
    { id: 'preferences', label: 'Sở thích & Nội dung', icon: SlidersHorizontal, disabled: false },
    { id: 'security', label: 'Bảo mật', icon: Shield, disabled: false },
    { id: 'notifications', label: 'Thông báo', icon: Bell, disabled: false },
    { id: 'api', label: 'MCP & API', icon: Plug, disabled: false },
    ...(payout ? [{ id: 'payout', label: 'Nhận tiền', icon: Landmark, disabled: false }] : []),
  ];

  return (
    <div className="flex flex-col md:flex-row items-start gap-8 md:gap-12 w-full mt-10">
      {/* Sidebar Navigation */}
      <aside className="w-full md:w-64 shrink-0 md:sticky md:top-[100px]">
        <nav className="flex flex-row md:flex-col gap-1 overflow-x-auto md:overflow-visible pb-2 md:pb-0 scrollbar-hide">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => !tab.disabled && handleTabChange(tab.id as any)}
              disabled={tab.disabled}
              className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-bold transition-all whitespace-nowrap min-w-fit md:min-w-0 ${
                activeTab === tab.id
                  ? 'bg-primary/10 text-primary dark:bg-primary/20 hover:bg-primary/15'
                  : 'text-zinc-600 dark:text-slate-400 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-800 dark:hover:text-white'
              } ${tab.disabled ? 'opacity-40 cursor-not-allowed hidden md:flex' : ''}`}
            >
              <tab.icon className={`w-[18px] h-[18px] transition-transform ${activeTab === tab.id ? 'text-primary scale-110' : 'text-zinc-500'}`} />
              {tab.label}
              {tab.disabled && <span className="ml-auto text-[9px] font-bold uppercase tracking-wider bg-zinc-200 dark:bg-white/10 px-1.5 py-0.5 rounded-md text-zinc-500">Coming</span>}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Form Content */}
      <div className="flex-1 w-full min-w-0 lg:max-w-4xl">
        {activeTab === 'profile' && (
          <div className="ui-panel p-6 sm:p-8">
            <div className="mb-10 pb-6 border-b border-zinc-200 dark:border-white/5">
              <h2 className="text-xl font-display font-bold text-zinc-800 dark:text-white">Hồ sơ cá nhân</h2>
              <p className="text-sm text-zinc-500 mt-2 max-w-lg leading-relaxed">Quản lý cách mà hồ sơ của bạn hiển thị trên nền tảng KS4.0. Thông tin này sẽ công khai tới cộng đồng khi bạn đăng bài viết hoặc bình luận.</p>
            </div>
            <SettingsProfile user={user} />
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="ui-panel p-6 sm:p-8">
            <div className="mb-10 pb-6 border-b border-zinc-200 dark:border-white/5">
              <h2 className="text-xl font-display font-bold text-zinc-800 dark:text-white">Sở thích & Thuật toán</h2>
              <p className="text-sm text-zinc-500 mt-2 max-w-lg leading-relaxed">Bạn cung cấp càng chi tiết, thuật toán của chúng tôi càng dễ dàng đề xuất các bài báo học thuật tốt nhất dành riêng cho cá nhân bạn.</p>
            </div>
            <SettingsPreferences
              key={`${initialOccupation}-${initialCodeTheme}`}
              initialOccupation={initialOccupation}
              initialCodeTheme={initialCodeTheme}
              initialTopics={initialTopics}
              availableTopics={availableTopics}
            />
          </div>
        )}

        {activeTab === 'security' && (
          <div className="ui-panel p-6 sm:p-8">
            <div className="mb-10 pb-6 border-b border-zinc-200 dark:border-white/5">
              <h2 className="text-xl font-display font-bold text-zinc-800 dark:text-white">Bảo mật tài khoản</h2>
              <p className="text-sm text-zinc-500 mt-2 max-w-lg leading-relaxed">Quản lý mật khẩu, xác thực hai lớp (2FA) và theo dõi các thiết bị đang đăng nhập vào nền tảng.</p>
            </div>
            <SettingsSecurity />
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="ui-panel p-6 sm:p-8">
            <div className="mb-10 pb-6 border-b border-zinc-200 dark:border-white/5">
              <h2 className="text-xl font-display font-bold text-zinc-800 dark:text-white">Thông báo</h2>
              <p className="text-sm text-zinc-500 mt-2 max-w-lg leading-relaxed">Chọn những gì Lenote gửi vào hộp thư của bạn.</p>
            </div>
            {emailPrefs && <SettingsNotifications initial={emailPrefs} />}
          </div>
        )}

        {activeTab === 'api' && apiKeys && (
          <div className="ui-panel p-6 sm:p-8">
            <div className="mb-10 pb-6 border-b border-zinc-200 dark:border-white/5">
              <h2 className="text-xl font-display font-bold text-zinc-800 dark:text-white">MCP & API</h2>
              <p className="text-sm text-zinc-500 mt-2 max-w-lg leading-relaxed">Cho trợ lý AI dùng tài khoản Lenote của bạn: đọc bài theo quyền của bạn và (nếu được phép) viết bài. <a href="/mcp" className="text-primary hover:underline">Hướng dẫn kết nối</a>.</p>
            </div>
            <SettingsApiKeys {...apiKeys} />
          </div>
        )}

        {activeTab === 'payout' && payout && (
          <div className="ui-panel p-6 sm:p-8">
            <div className="mb-8 pb-6 border-b border-zinc-200 dark:border-white/5">
              <h2 className="text-xl font-display font-bold text-zinc-800 dark:text-white">Nhận tiền</h2>
              <p className="text-sm text-zinc-500 mt-2 max-w-lg leading-relaxed">Tài khoản ngân hàng nhận thu nhập từ tư vấn, sản phẩm và tiền bạn đọc ủng hộ. Xem số đã nhận trong <Link href="/earnings" className="text-primary hover:underline">Thu nhập</Link>.</p>
            </div>
            <PayoutAccountCard account={payout.account} className="" />
          </div>
        )}
      </div>
    </div>
  );
}

export default function SettingsLayoutClient(props: any) {
  return (
    <Suspense fallback={<SectionLoader label="Đang mở cài đặt" />}>
      <SettingsLayoutContent {...props} />
    </Suspense>
  );
}
