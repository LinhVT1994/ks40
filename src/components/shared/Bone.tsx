import { cn } from '@/lib/utils';

/** A grey bar or block that pulses: the building block of loading skeletons. */
export default function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={cn('block animate-pulse rounded-md bg-zinc-500/[0.12] dark:bg-white/[0.07]', className)} />;
}
