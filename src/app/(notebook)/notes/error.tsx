'use client';

import NotesError from '@/features/notes/NotesError';

/** A page of Sổ note failed: Sổ note's own 500, in its frame. */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <NotesError error={error} retry={retry} />;
}
