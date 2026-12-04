import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { getPreferencesAction } from '@/features/onboarding/actions/onboarding';
import SettingsLayoutClient from '@/features/member/components/SettingsLayoutClient';
import { getEnabledTopicsAction } from '@/features/admin/actions/topic';
import { db } from '@/lib/db';
import type { Metadata } from 'next';
import { getApiKeysAction } from '@/features/mcp/actions/keys';
import { SITE_URL } from '@/lib/seo';
import { getEmailPrefsAction } from '@/features/notifications/actions/prefs';
import { parsePaymentAccount } from '@/features/consultations/lib/payment';

export const metadata: Metadata = {
  title:  'Cài đặt',
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const [prefs, dbUser, availableTopics, followedTopics, apiKeys, emailPrefs] = await Promise.all([
    getPreferencesAction(),
    db.user.findUnique({ where: { id: session.user.id }, select: { canWrite: true, canConsult: true, canSell: true, consultationSettings: { select: { payoutAccount: true } }, name: true, bio: true, username: true, coverImage: true, websiteUrl: true, facebookUrl: true, instagramUrl: true, twitterUrl: true, linkedinUrl: true, githubUrl: true, youtubeUrl: true } }),
    getEnabledTopicsAction(),
    db.topicFollow.findMany({ where: { userId: session.user.id }, select: { topicId: true } }),
    getApiKeysAction(),
    getEmailPrefsAction(),
  ]);

  const user = {
    ...session.user,
    name: dbUser?.name ?? session.user.name,
    bio: dbUser?.bio ?? null,
    username: dbUser?.username ?? null,
    websiteUrl: dbUser?.websiteUrl ?? null,
    facebookUrl: dbUser?.facebookUrl ?? null,
    instagramUrl: dbUser?.instagramUrl ?? null,
    twitterUrl: dbUser?.twitterUrl ?? null,
    linkedinUrl: dbUser?.linkedinUrl ?? null,
    githubUrl: dbUser?.githubUrl ?? null,
    youtubeUrl: dbUser?.youtubeUrl ?? null,
    coverImage: dbUser?.coverImage ?? null,
  };

  const initialTopics = followedTopics.map(f => f.topicId);
  // Writers, hosts and sellers get paid (and can receive donations), so they manage the bank account here too.
  const parsedAccount = parsePaymentAccount(dbUser?.consultationSettings?.payoutAccount);
  const payout = dbUser && (dbUser.canWrite || dbUser.canConsult || dbUser.canSell)
    ? { account: parsedAccount.ok ? parsedAccount.account : null }
    : null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-10 w-full animate-in fade-in duration-500">
      <div>
        <h1 className="text-3xl font-display font-bold text-zinc-800 dark:text-white tracking-tight">Cài đặt</h1>
        <p className="text-zinc-500 mt-2 text-sm leading-relaxed">Quản lý trang hồ sơ cá nhân, các tùy chỉnh thuật toán<br />và thiết lập bảo mật truy cập hệ thống dành cho bạn.</p>
      </div>

      <SettingsLayoutClient
        user={user}
        initialOccupation={prefs?.occupation ?? null}
        initialCodeTheme={(prefs as any)?.codeTheme ?? 'dracula'}
        initialTopics={initialTopics}
        availableTopics={availableTopics}
        apiKeys={apiKeys && { ...apiKeys, endpoint: `${SITE_URL}/api/mcp` }}
        emailPrefs={emailPrefs}
        payout={payout}
      />
    </div>
  );
}
