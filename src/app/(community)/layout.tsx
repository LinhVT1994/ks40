import { notFound } from 'next/navigation';
import MemberLayout from '@/components/layout/MemberLayout';
import { communityEnabled } from '@/features/community/lib/enabled';

/** Cộng đồng is part of Lenote: the site's own header, sidebar and footer around it, like any other page. */
export default function CommunityRouteLayout({ children }: { children: React.ReactNode }) {
  // Hidden for now (lib/enabled.ts): the pages answer 404.
  if (!communityEnabled()) notFound();
  return (
    <MemberLayout>
      {children}
    </MemberLayout>
  );
}
