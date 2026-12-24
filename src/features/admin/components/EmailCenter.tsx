'use client';

import React, { useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import EmailBroadcastForm from './EmailBroadcastForm';
import { SentEmail, SentEmails, type Draft } from './EmailHistory';

/** Emails to members: those already sent, with a button to write one. */
export default function EmailCenter({ users }: { users: { id: string; name: string; email: string }[] }) {
  /** The list, the form, or one sent email (its id). */
  const [view, setView] = useState<'list' | 'write' | { id: string }>('list');
  /** Changes when an email went out, so the list shows it. */
  const [version, setVersion] = useState(0);
  /** An earlier email to write again from; `n` starts the form afresh, even from the same one. */
  const [draft, setDraft] = useState<{ n: number; from: Draft | null }>({ n: 0, from: null });
  const go = (to: typeof view) => { setView(to); document.getElementById('email-center')?.scrollIntoView({ block: 'start' }); };

  return (
    <div id="email-center" className="scroll-mt-24">
      {view === 'list' && (
        <SentEmails version={version} onOpen={id => go({ id })}
          action={<button type="button" onClick={() => go('write')} className="ui-btn ui-btn-primary"><Plus className="h-4 w-4" /> Tạo email</button>} />
      )}
      {typeof view === 'object' && <SentEmail id={view.id} onBack={() => go('list')} onReuse={from => { setDraft(d => ({ n: d.n + 1, from })); go('write'); }} />}
      {/* Only hidden: an email half written is still there on the way back. */}
      <div hidden={view !== 'write'} className="space-y-5">
        <button type="button" onClick={() => go('list')} className="ui-btn ui-btn-ghost"><ArrowLeft className="h-4 w-4" /> Danh sách email</button>
        <EmailBroadcastForm key={draft.n} users={users} initial={draft.from} onSent={() => setVersion(v => v + 1)} />
      </div>
    </div>
  );
}
