'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { UserCheck, UserPlus } from 'lucide-react';
import { toggleFollowAction } from '@/features/member/actions/follow';
import { cn } from '@/lib/utils';

/** Small follow toggle for author cards; sends guests to sign in. */
export default function AuthorFollowButton({ authorId, initialFollowing, signedIn }: { authorId: string; initialFollowing: boolean; signedIn: boolean }) {
  const [following, setFollowing] = useState(initialFollowing);
  const [pending, start] = useTransition();

  if (!signedIn) {
    return <Link href="/login" className="ui-pill ui-pill-primary !h-8 !px-3.5 !text-[13px]"><UserPlus className="h-3.5 w-3.5" /> Theo dõi</Link>;
  }
  return (
    <button type="button" disabled={pending} aria-pressed={following}
      onClick={e => {
        e.preventDefault();
        start(async () => {
          const r = await toggleFollowAction(authorId);
          if (r.success) setFollowing(r.isFollowing);
        });
      }}
      className={cn('ui-pill !h-8 !px-3.5 !text-[13px]', following ? 'ui-pill-glass' : 'ui-pill-primary')}>
      {following ? <><UserCheck className="h-3.5 w-3.5" /> Đang theo dõi</> : <><UserPlus className="h-3.5 w-3.5" /> Theo dõi</>}
    </button>
  );
}
