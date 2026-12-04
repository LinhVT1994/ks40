'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { UserPlus } from 'lucide-react';
import { toggleFollowAction } from '@/features/member/actions/follow';
import FollowPill from './FollowPill';

/** Small follow toggle for author cards; sends guests to sign in. */
export default function AuthorFollowButton({ authorId, initialFollowing, signedIn }: { authorId: string; initialFollowing: boolean; signedIn: boolean }) {
  const [following, setFollowing] = useState(initialFollowing);
  const [pending, start] = useTransition();

  if (!signedIn) {
    return <Link href="/login" className="ui-follow" data-following="false"><span className="ui-follow-main"><UserPlus /> Theo dõi</span></Link>;
  }
  return (
    <FollowPill following={following} pending={pending}
      onClick={e => {
        e.preventDefault();
        start(async () => {
          const r = await toggleFollowAction(authorId);
          if (r.success) setFollowing(r.isFollowing);
        });
      }} />
  );
}
