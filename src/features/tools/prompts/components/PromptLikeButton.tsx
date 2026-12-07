'use client';

import { useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { togglePromptLikeAction } from '../actions/like';

/** The heart on a prompt page: shows the like count; signed-out readers are sent to sign in. */
export default function PromptLikeButton({ promptId, initialLiked, initialCount, signedIn }: {
  promptId: string; initialLiked: boolean; initialCount: number; signedIn: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [liked, setLiked] = useState(initialLiked);
  const [count, setCount] = useState(initialCount);
  const [pending, start] = useTransition();

  const toggle = () => {
    if (!signedIn) { router.push(`/login?callbackUrl=${encodeURIComponent(pathname)}`); return; }
    // Show the change at once, then settle on what the server says (or go back on an error).
    const before = { liked, count };
    setLiked(!liked);
    setCount(count + (liked ? -1 : 1));
    start(async () => {
      const res = await togglePromptLikeAction(promptId);
      if (res.success) { setLiked(res.liked); setCount(res.count); }
      else { setLiked(before.liked); setCount(before.count); toast.error(res.error); }
    });
  };

  return (
    <button type="button" onClick={toggle} disabled={pending} aria-pressed={liked} aria-label={liked ? 'Bỏ thích' : 'Thích prompt này'}
      className={`ui-pill ui-pill-glass inline-flex items-center gap-2 tabular-nums transition ${liked ? '!text-rose-600' : ''}`}>
      <Heart size={16} className={liked ? 'fill-current' : ''} />{count > 0 ? count : 'Thích'}
    </button>
  );
}
