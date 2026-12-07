import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { inviteInfo } from '@/features/community/server/spaces';
import JoinGroupButton from '@/features/community/components/JoinGroupButton';
import { db } from '@/lib/db';

export const metadata: Metadata = { title: 'Lời mời vào nhóm', robots: { index: false, follow: false } };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const session = await auth();
  const group = await inviteInfo(code);
  if (!group) {
    return (
      <div className="mx-auto max-w-md rounded-3xl border border-line p-8 text-center">
        <p className="text-4xl">🔒</p>
        <h1 className="mt-3 text-xl font-semibold text-ink">Link mời không còn dùng được</h1>
        <p className="mt-2 text-sm text-muted">Có thể chủ nhóm đã tạo link mới. Hỏi họ link mới nhất nhé.</p>
        <Link href="/community" className="ui-pill ui-pill-glass mt-6 inline-flex">Về Feed</Link>
      </div>
    );
  }
  const userId = session?.user?.id;
  if (userId && await db.feedMember.findUnique({ where: { spaceId_userId: { spaceId: group.id, userId } }, select: { userId: true } })) {
    redirect(`/community/${group.slug}`);
  }
  return (
    <div className="mx-auto max-w-md overflow-hidden rounded-[32px] border border-line bg-gradient-to-br from-primary/[0.06] to-violet-500/[0.06] p-8 text-center">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-white text-3xl shadow-sm dark:bg-white/10">{group.icon ?? '👥'}</span>
      <p className="mt-5 text-sm text-muted">{group.owner?.name ?? 'Một thành viên'} mời bạn vào nhóm</p>
      <h1 className="mt-1 text-2xl font-display font-medium tracking-tight text-ink">{group.name}</h1>
      {group.description && <p className="mt-2 text-[15px] text-muted">{group.description}</p>}
      <p className="mt-3 text-xs text-muted">{group._count.members} thành viên · Nhóm riêng</p>
      <div className="mt-7">
        {userId
          ? <JoinGroupButton code={code} />
          : <Link href={`/login?callbackUrl=${encodeURIComponent(`/community/join/${code}`)}`} className="ui-pill ui-pill-primary inline-flex">Đăng nhập để vào nhóm</Link>}
      </div>
    </div>
  );
}
