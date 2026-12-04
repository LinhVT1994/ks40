'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { HandHeart } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import DonateDialog from './DonateDialog';

type Props = { recipientId: string; recipientName: string; articleId?: string; className?: string };

/** Opens the donate dialog; signed-out readers are sent to log in first and come back here. */
export default function DonateButton({ recipientId, recipientName, articleId, className = 'ui-pill ui-pill-glass', children }: Props & { children?: React.ReactNode }) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const label = children ?? <><HandHeart className="h-4 w-4" /> Ủng hộ</>;

  if (session?.user?.id === recipientId) return null;
  if (!session?.user) return <Link href={`/login?callbackUrl=${encodeURIComponent(pathname)}`} className={className}>{label}</Link>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>{label}</button>
      {open && <DonateDialog recipientId={recipientId} recipientName={recipientName} articleId={articleId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** End-of-article card: the author, a short thank-you line and the donate button. */
export function DonateCard({ author, articleId }: { author: { id: string; name: string; image: string | null }; articleId: string }) {
  const { data: session } = useSession();
  if (session?.user?.id === author.id) return null;
  return (
    <section aria-label="Ủng hộ tác giả" className="ui-panel my-8 flex flex-col sm:flex-row items-center gap-4 p-5 text-center sm:text-left">
      <Avatar src={author.image} name={author.name} size={48} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-zinc-800 dark:text-white">Bài viết có ích với bạn?</p>
        <p className="mt-0.5 text-sm text-zinc-500 dark:text-slate-400">Ủng hộ {author.name} một ly cà phê để có thêm nhiều bài hay.</p>
      </div>
      <DonateButton recipientId={author.id} recipientName={author.name} articleId={articleId} className="ui-pill ui-pill-primary shrink-0" />
    </section>
  );
}
