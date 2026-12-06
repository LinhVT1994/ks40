import type { Metadata } from 'next';
import BrainShell from '@/features/brain/components/BrainShell';

export const metadata: Metadata = {
  title: { default: 'Lenote Brain', template: '%s · Lenote Brain' },
  robots: { index: false, follow: false },
};

/** Brain has its own frame (brain.lenote.dev), not the site's header and footer. */
export default function BrainLayout({ children }: { children: React.ReactNode }) {
  return <BrainShell>{children}</BrainShell>;
}
