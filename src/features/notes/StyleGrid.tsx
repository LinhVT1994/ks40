'use client';

import { Check, Volume2, VolumeX } from 'lucide-react';
import { setSoundOn, useSoundOn } from './sounds';
import { NOTE_STYLES, setNoteStyle, useNoteStyle, type NoteStyle } from './styles';

/*
 * The looks of the notes as tiles to pick from, each a small board with a card on it drawn in that look: in the
 * notebook's "Phong cách" panel and on the landing page.
 */

/* A small picture of each look, drawn on its own (the real looks follow <html>, so they cannot be shown side by side). */
const PREVIEW: Record<NoteStyle, { board: React.CSSProperties; card: React.CSSProperties; pin: React.CSSProperties; ink: string; hand: boolean | string }> = {
  paper: {
    board: { background: '#f5f5f7', backgroundImage: 'radial-gradient(rgb(0 0 0 / .1) 1px, transparent 1.2px)', backgroundSize: '9px 9px' },
    card: { background: '#fff6b3', borderRadius: '2px 2px 9px 2px', rotate: '-3deg', boxShadow: '0 4px 8px -4px rgb(0 0 0 / .4)' },
    pin: { width: 22, height: 7, top: -4, background: 'repeating-linear-gradient(-45deg, rgb(255 255 255 / .4) 0 3px, transparent 3px 6px), #f9a8d4', opacity: .85 }, ink: '#4a3f00', hand: true,
  },
  cork: {
    board: { background: '#c9a37b', backgroundImage: 'radial-gradient(rgb(92 58 22 / .3) 1px, transparent 1.4px)', backgroundSize: '5px 5px' },
    card: { background: '#ffd9e6', borderRadius: '2px 2px 9px 2px', rotate: '2deg', boxShadow: '0 5px 8px -4px rgb(60 30 0 / .6)' },
    pin: { width: 9, height: 9, top: -4, borderRadius: 9, background: 'radial-gradient(circle at 35% 30%, #ff9a9a, #e03131 50%, #8f1515)' }, ink: '#5b1530', hand: true,
  },
  notebook: {
    board: { background: '#fdfaf1', backgroundImage: 'linear-gradient(90deg, transparent 13px, rgb(239 68 68 / .4) 13px 14px, transparent 14px), repeating-linear-gradient(transparent 0 8px, rgb(59 130 246 / .2) 8px 9px)' },
    card: { background: '#fff', borderTop: '4px solid #b5daff', borderRadius: 2, boxShadow: '0 3px 8px -4px rgb(0 0 0 / .3)' },
    pin: { display: 'none' }, ink: '#0f2e52', hand: true,
  },
  chalk: {
    board: { background: '#22332a' },
    card: { background: '#2b3f34', border: '1.5px dashed #d7f5dc', borderRadius: 6, rotate: '-2deg' },
    pin: { display: 'none' }, ink: '#f4f2e8', hand: true,
  },
  minimal: {
    board: { background: '#f5f5f7' },
    card: { background: '#fff', borderRadius: 7, boxShadow: 'inset 3px 0 0 #e9dcff, 0 0 0 1px #e3e3e8' },
    pin: { display: 'none' }, ink: '#1d1d1f', hand: false,
  },
  sketch: {
    board: { background: '#fbfaf6', backgroundImage: 'repeating-linear-gradient(-30deg, rgb(0 0 0 / .025) 0 1px, transparent 1px 5px)' },
    card: { background: '#fff6b3', border: '1.5px solid #2b2b2b', borderRadius: '30px 4px 26px 5px / 5px 24px 5px 30px', rotate: '-2deg', boxShadow: '3px 3px 0 -1px rgb(43 43 43 / .55)' },
    pin: { display: 'none' }, ink: '#2b2b2b', hand: true,
  },
  excalidraw: {
    board: { background: '#fff', backgroundImage: 'linear-gradient(rgb(0 0 0 / .05) 1px, transparent 1px), linear-gradient(90deg, rgb(0 0 0 / .05) 1px, transparent 1px)', backgroundSize: '10px 10px' },
    card: { background: 'repeating-linear-gradient(-55deg, #a5d8ff 0 1.5px, transparent 1.5px 5px), #fff', border: '2px solid #1e1e1e', borderRadius: '12px 5px 10px 4px / 4px 10px 5px 12px' },
    pin: { display: 'none' }, ink: '#1e1e1e', hand: 'var(--font-doodle)',
  },
  cute: {
    board: { background: '#fff3f8', backgroundImage: 'radial-gradient(#ffd1e6 2px, transparent 2.5px)', backgroundSize: '12px 12px' },
    card: { background: '#ffe0ee', border: '2.5px solid #fff', borderRadius: 14, boxShadow: '0 4px 0 #f6b5d1' },
    pin: { width: 14, height: 6, top: -4, borderRadius: 6, background: '#ff8fc0' }, ink: '#8a3a62', hand: 'var(--font-cute)',
  },
  blueprint: {
    board: { background: '#1f4f8a', backgroundImage: 'linear-gradient(rgb(255 255 255 / .12) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / .12) 1px, transparent 1px)', backgroundSize: '8px 8px' },
    card: { background: 'rgb(255 255 255 / .07)', border: '1.5px solid rgb(255 255 255 / .85)', borderRadius: 1 },
    pin: { display: 'none' }, ink: '#fff', hand: true,
  },
  pixel: {
    board: { background: '#e9e6f7', backgroundImage: 'conic-gradient(rgb(0 0 0 / .04) 25%, transparent 0 50%, rgb(0 0 0 / .04) 0 75%, transparent 0)', backgroundSize: '8px 8px' },
    card: { background: '#c3f0ca', boxShadow: '0 -3px 0 #222, 0 3px 0 #222, -3px 0 0 #222, 3px 0 0 #222, 5px 6px 0 rgb(0 0 0 / .25)' },
    pin: { display: 'none' }, ink: '#222', hand: 'var(--font-pixel)',
  },
};

/** The tiles; `className` lays them out (columns, height). Picking one puts it on the page at once, and keeps it. */
export default function StyleGrid({ className = '' }: { className?: string }) {
  const current = useNoteStyle();
  return (
    <div className={`grid gap-2 overflow-y-auto p-0.5 ${className}`}>
      {NOTE_STYLES.map(st => {
        const pv = PREVIEW[st.key];
        const on = st.key === current;
        return (
          <button key={st.key} type="button" onClick={() => setNoteStyle(st.key)} aria-pressed={on}
            className={`group overflow-hidden rounded-xl text-left ring-1 transition hover:-translate-y-0.5 ${on ? 'ring-2 ring-blue-500' : 'ring-black/10 dark:ring-white/10'}`}>
            <span className="relative flex h-16 items-center justify-center" style={pv.board}>
              <span className="relative flex h-9 w-14 items-center justify-center text-[11px] transition group-hover:scale-105"
                style={{ ...pv.card, color: pv.ink, fontFamily: pv.hand ? `${typeof pv.hand === 'string' ? pv.hand : 'var(--font-hand)'}, cursive` : undefined, fontSize: pv.hand === 'var(--font-pixel)' ? 14 : undefined }}>
                <span className="absolute left-1/2 -translate-x-1/2" style={pv.pin} />
                ý hay ✨
              </span>
              {on && <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white"><Check className="h-3 w-3" /></span>}
            </span>
            <span className="block px-2.5 py-1.5">
              <span className="block text-[13px] font-medium">{st.emoji} {st.name}</span>
              <span className="line-clamp-2 block text-[11.5px] leading-snug text-zinc-500">{st.hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The "Phong cách" box's frame: a white card, as the notebook's settings open it (and the landing page shows it). */
export const STYLE_BOX = 'w-[min(440px,calc(100vw-2rem))] rounded-2xl bg-white p-3 text-left text-zinc-800 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.45)] ring-1 ring-black/5 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-white/10';

/** What the box holds: its title, the sounds switch, the tiles. */
export function StyleBoxBody() {
  return (
    <>
      <div className="flex items-center gap-2 px-1 pb-2">
        <p className="text-[13px] font-semibold">Phong cách note <span className="font-normal text-zinc-500">· cho cả note dán, note ở lề</span></p>
        <SoundToggle />
      </div>
      <StyleGrid className="max-h-[min(70vh,560px)] grid-cols-2 sm:grid-cols-3" />
    </>
  );
}

/** Sounds for notes (stuck, crumpled, a thread tied), off unless turned on. */
function SoundToggle() {
  const on = useSoundOn();
  return (
    <button type="button" onClick={() => setSoundOn(!on)} aria-pressed={on} title={on ? 'Tắt âm thanh note' : 'Bật âm thanh note'}
      className={`ml-auto flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[12px] font-medium transition ${on ? 'bg-blue-500 text-white' : 'bg-black/5 text-zinc-600 hover:bg-black/10 dark:bg-white/10 dark:text-zinc-300'}`}>
      {on ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}{on ? 'Có tiếng' : 'Im lặng'}
    </button>
  );
}
