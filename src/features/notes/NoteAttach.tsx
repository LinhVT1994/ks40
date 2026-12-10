/*
 * What holds a sheet up, as its look says: a strip of tape (in the middle, to a side, across a top corner, or two
 * across both), a pin, a paper clip, or nothing. Drawn over the sheet's top edge; the looks restyle the tape.
 */
import type { NoteLook } from './lib';

export default function NoteAttach({ look }: { look: Pick<NoteLook, 'attach' | 'at'> }) {
  if (look.attach === 'none') return null;
  if (look.attach === 'tape' && look.at === 'corners') {
    return (
      <>
        <span className="note-tape note-at-tl" aria-hidden />
        <span className="note-tape note-at-tr" aria-hidden />
      </>
    );
  }
  // One strip across one top corner.
  if (look.attach === 'tape' && (look.at === 'tl' || look.at === 'tr')) return <span className={`note-tape note-at-${look.at}`} aria-hidden />;
  const at = look.at === 'left' || look.at === 'right' ? `note-at-${look.at}` : '';
  if (look.attach === 'pin') return <span className={`note-pin ${at}`} aria-hidden />;
  if (look.attach === 'clip') {
    return (
      <svg className={`note-clip ${at}`} viewBox="0 0 24 48" aria-hidden>
        <path d="M8 30V9a5 5 0 0 1 10 0v26a8 8 0 0 1-16 0V12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  return <span className={`note-tape ${at}`} aria-hidden />;
}
