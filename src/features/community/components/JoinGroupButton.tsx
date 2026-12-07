'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { joinGroupAction } from '../actions/community';

export default function JoinGroupButton({ code }: { code: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const join = () => start(async () => {
    const r = await joinGroupAction(code);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success('Đã vào nhóm!');
    router.push(`/community/${r.slug}`);
  });
  return (
    <button type="button" onClick={join} disabled={pending} className="ui-pill ui-pill-primary inline-flex items-center gap-2">
      {pending && <Loader2 className="h-4 w-4 animate-spin" />}Vào nhóm
    </button>
  );
}
