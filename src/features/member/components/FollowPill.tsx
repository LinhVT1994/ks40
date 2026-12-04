'use client';

import type { MouseEventHandler } from 'react';
import { UserCheck, UserMinus, UserPlus } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Follow / following / unfollow pill. Both states share one grid cell so the
 * button keeps its width when the label swaps to "Hủy theo dõi" on hover.
 */
export default function FollowPill({ following, pending, onClick, size = 'sm', block, className }: {
  following: boolean;
  pending?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  size?: 'xs' | 'sm';
  block?: boolean;
  className?: string;
}) {
  return (
    <button type="button" onClick={onClick} disabled={pending} aria-pressed={following}
      aria-label={following ? 'Đang theo dõi, bấm để hủy theo dõi' : 'Theo dõi'}
      data-following={following} data-size={size}
      className={cn('ui-follow', block && 'w-full', className)}>
      {following ? (
        <span className="ui-follow-swap" aria-hidden>
          <span className="ui-follow-main"><UserCheck /> Đang theo dõi</span>
          <span className="ui-follow-alt"><UserMinus /> Hủy theo dõi</span>
        </span>
      ) : (
        <span className="ui-follow-main" aria-hidden><UserPlus /> Theo dõi</span>
      )}
    </button>
  );
}
