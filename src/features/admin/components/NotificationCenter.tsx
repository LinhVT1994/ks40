'use client';

import React, { useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import type { SentRow } from '@/features/admin/actions/notification-history';
import { SentNotification, SentNotifications } from './NotificationHistory';
import NotificationSendForm, { type NotificationDraft } from './NotificationSendForm';

/** Notifications to members: those already sent, with a button to write one. The twin of EmailCenter. */
export default function NotificationCenter({ users, onSent }: { users: { id: string; name: string; email: string }[]; onSent: () => void }) {
  const [view, setView] = useState<'list' | 'write' | SentRow>('list');
  /** An earlier one to write again from; `n` starts the form afresh, even from the same one. */
  const [draft, setDraft] = useState<{ n: number; from: NotificationDraft | null }>({ n: 0, from: null });
  const go = (to: typeof view) => { setView(to); document.getElementById('notification-center')?.scrollIntoView({ block: 'start' }); };

  return (
    <div id="notification-center" className="scroll-mt-24">
      {view === 'list' && (
        <SentNotifications onOpen={go}
          action={<button type="button" onClick={() => go('write')} className="ui-btn ui-btn-primary"><Plus className="h-4 w-4" /> Tạo thông báo</button>} />
      )}
      {typeof view === 'object' && <SentNotification c={view} onBack={() => go('list')} onReuse={from => { setDraft(d => ({ n: d.n + 1, from })); go('write'); }} />}
      {/* Only hidden: one half written is still there on the way back. */}
      <div hidden={view !== 'write'} className="space-y-5">
        <button type="button" onClick={() => go('list')} className="ui-btn ui-btn-ghost"><ArrowLeft className="h-4 w-4" /> Danh sách thông báo</button>
        <NotificationSendForm key={draft.n} users={users} initial={draft.from} alwaysOpen onSent={() => { onSent(); go('list'); }} />
      </div>
    </div>
  );
}
