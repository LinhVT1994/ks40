'use client';

/*
 * The look of one sheet, picked in its Aa panel: how it is held up and where, how far it leans, its lines, its
 * folded corner and its shadow. Each choice is a small picture of itself, saved at once.
 */
import { ATTACHES, ATTACH_SPOTS, DEFAULT_LOOK, LINES, isCornerSpot, SHADOWS, TILTS, type NoteLook } from './lib';

const BTN = 'flex h-8 items-center justify-center rounded-lg text-[11.5px] transition';
const on = (yes: boolean) => (yes ? 'bg-zinc-900 text-white' : 'hover:bg-black/5');

/** A tiny sheet, to show a choice on. */
function Mini({ children, tilt = 0, className = '' }: { children?: React.ReactNode; tilt?: number; className?: string }) {
  return (
    <span className={`relative block h-[15px] w-[17px] rounded-[2px] border-[1.5px] border-current ${className}`} style={{ rotate: `${tilt}deg` }}>
      {children}
    </span>
  );
}

export default function LookSettings({ look, onPick }: { look: NoteLook; onPick: (p: Partial<NoteLook>) => void }) {
  const usual = Object.keys(DEFAULT_LOOK).every(k => look[k as keyof NoteLook] === DEFAULT_LOOK[k as keyof NoteLook]);
  return (
    <div className="space-y-2.5 border-t border-black/10 pt-2.5">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Kiểu giấy</p>
        {!usual && <button type="button" onClick={() => onPick(DEFAULT_LOOK)} className="text-[11px] text-zinc-500 underline-offset-2 hover:text-zinc-900 hover:underline">Như cũ</button>}
      </div>

      <div>
        <p className="mb-1 text-[11px] font-medium text-zinc-500">Gắn bằng</p>
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Gắn bằng">
          {ATTACHES.map(a => (
            <button key={a.key} type="button" role="radio" aria-checked={look.attach === a.key} title={a.name} aria-label={a.name}
              onClick={() => onPick({ attach: a.key, ...(a.key !== 'tape' && isCornerSpot(look.at) && { at: 'center' as const }) })}
              className={`${BTN} text-[15px] ${on(look.attach === a.key)}`}>
              <span aria-hidden className={a.key === 'none' ? 'text-[13px] font-semibold' : ''}>{a.emoji}</span>
            </button>
          ))}
        </div>
      </div>

      {look.attach !== 'none' && (
        <div>
          <p className="mb-1 text-[11px] font-medium text-zinc-500">Chỗ gắn</p>
          <div className="grid grid-cols-6 gap-1" role="radiogroup" aria-label="Chỗ gắn">
            {ATTACH_SPOTS.map(p => {
              const can = !isCornerSpot(p.key) || look.attach === 'tape';
              return (
                <button key={p.key} type="button" role="radio" aria-checked={look.at === p.key} title={can ? p.name : `${p.name} (chỉ với băng dính)`} aria-label={p.name}
                  disabled={!can} onClick={() => onPick({ at: p.key })}
                  className={`${BTN} ${on(look.at === p.key)} disabled:opacity-30`}>
                  <Mini>
                    {isCornerSpot(p.key) ? (
                      <>
                        {p.key !== 'tr' && <span className="absolute -left-[3px] -top-[2px] h-[3px] w-[8px] -rotate-45 rounded-[1px] bg-current opacity-70" />}
                        {p.key !== 'tl' && <span className="absolute -right-[3px] -top-[2px] h-[3px] w-[8px] rotate-45 rounded-[1px] bg-current opacity-70" />}
                      </>
                    ) : (
                      <span className="absolute -top-[3px] h-[4px] w-[7px] -translate-x-1/2 rounded-[1px] bg-current opacity-70"
                        style={{ left: p.key === 'left' ? '25%' : p.key === 'right' ? '75%' : '50%' }} />
                    )}
                  </Mini>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <p className="mb-1 text-[11px] font-medium text-zinc-500">Độ nghiêng</p>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Độ nghiêng">
          {TILTS.map((t, i) => (
            <button key={t.key} type="button" role="radio" aria-checked={look.tilt === t.key} title={t.name} aria-label={t.name}
              onClick={() => onPick({ tilt: t.key })} className={`${BTN} gap-1.5 ${on(look.tilt === t.key)}`}>
              <Mini tilt={[0, -6, -14][i]} />{t.name.replace('Hơi nghiêng', 'Hơi').replace('Nghiêng nhiều', 'Nhiều')}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1 text-[11px] font-medium text-zinc-500">Dòng kẻ</p>
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Dòng kẻ">
          {LINES.map(l => (
            <button key={l.key} type="button" role="radio" aria-checked={look.lines === l.key} title={l.name} aria-label={l.name}
              onClick={() => onPick({ lines: l.key })} className={`${BTN} ${on(look.lines === l.key)}`}>
              <Mini className="overflow-hidden"><span className="absolute inset-0" style={LINE_PREVIEW[l.key]} /></Mini>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5">
        <p className="text-[11px] font-medium text-zinc-500">Góc gấp</p>
        <div className="grid grid-cols-2 gap-1" role="radiogroup" aria-label="Góc gấp">
          {([[true, 'Có'], [false, 'Không']] as const).map(([v, name]) => (
            <button key={name} type="button" role="radio" aria-checked={look.fold === v} onClick={() => onPick({ fold: v })}
              className={`${BTN} !h-7 ${on(look.fold === v)}`}>{name}</button>
          ))}
        </div>
        <p className="text-[11px] font-medium text-zinc-500">Bóng</p>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Bóng">
          {SHADOWS.map(sh => (
            <button key={sh.key} type="button" role="radio" aria-checked={look.shadow === sh.key} onClick={() => onPick({ shadow: sh.key })}
              className={`${BTN} !h-7 ${on(look.shadow === sh.key)}`}>{sh.name}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The lines, drawn small in currentColor. */
const LINE_PREVIEW: Record<NoteLook['lines'], React.CSSProperties> = {
  plain: {},
  ruled: { backgroundImage: 'repeating-linear-gradient(to bottom, transparent 0 3px, currentColor 3px 4px)', opacity: 0.45 },
  grid: { backgroundImage: 'linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)', backgroundSize: '4px 4px', opacity: 0.35 },
  dots: { backgroundImage: 'radial-gradient(currentColor 0.8px, transparent 1px)', backgroundSize: '4px 4px', opacity: 0.6 },
};
