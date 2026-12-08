import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { isLatexPicture, PAGE_W, PAGE_H, type ConnectorElement, type DesignElement, type DesignPage, type Fill, type MathElement, type ShapeElement, type TextElement, type TextFont } from './types';
import { Tex } from './tex';
import { connectorPath, headShape } from './connector';

/**
 * One designed page, drawn at whatever width its box has: everything is measured in page units (600 across) turned
 * into container-query widths, so the page keeps its layout from a phone to a wide screen.
 */

/** Page units to CSS: 600 units are the page's full width. */
const u = (n: number) => `${(n / PAGE_W) * 100}cqw`;

export const FONTS: Record<TextFont, string> = {
  serif: 'ui-serif, "New York", "Noto Serif", Georgia, Cambria, serif',
  sans: 'var(--font-reading), ui-sans-serif, system-ui, sans-serif',
  display: 'var(--font-display)',
  mono: 'ui-monospace, "SF Mono", Menlo, monospace',
};

export function fillStyle(fill: Fill | undefined): CSSProperties {
  if (!fill) return {};
  const layers: string[] = [];
  if (fill.gradient) {
    const g = fill.gradient;
    layers.push(`linear-gradient(${g.angle ?? 135}deg, ${[g.from, g.via, g.to].filter(Boolean).join(', ')})`);
  }
  return { backgroundColor: fill.color, backgroundImage: layers.length ? layers.join(', ') : undefined };
}

/** **bold**, *italic* and $formula$ inside a line, as React nodes (never as the author's HTML). */
function inline(line: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  // A formula hugs its dollars ("$x^2$"), so prices such as "$5 and $6" stay words.
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\$(?=\S)([^$\n]*?\S)\$/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    out.push(m[1] ? <strong key={`${key}b${i++}`} style={{ fontWeight: 700 }}>{m[1]}</strong>
      : m[2] ? <em key={`${key}i${i++}`}>{m[2]}</em>
      : <Tex key={`${key}m${i++}`} tex={m[3]} />);
    last = re.lastIndex;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

/** Paragraphs split by a blank line; lines starting "- " make a list; single line breaks are kept. */
function richText(text: string, gap: string): ReactNode {
  return text.split(/\n\s*\n/).map((para, pi) => {
    const lines = para.split('\n');
    if (lines.every(l => /^\s*[-•]\s+/.test(l))) {
      return (
        <ul key={pi} style={{ margin: pi ? `${gap} 0 0` : 0, padding: 0, listStyle: 'none' }}>
          {lines.map((l, li) => (
            <li key={li} style={{ display: 'flex', gap: '0.55em', marginTop: li ? '0.35em' : 0 }}>
              <span aria-hidden style={{ flex: 'none', opacity: 0.7 }}>•</span>
              <span>{inline(l.replace(/^\s*[-•]\s+/, ''), `${pi}-${li}`)}</span>
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={pi} style={{ margin: pi ? `${gap} 0 0` : 0 }}>
        {lines.map((l, li) => <Fragment key={li}>{li > 0 && <br />}{inline(l, `${pi}-${li}`)}</Fragment>)}
      </p>
    );
  });
}

function textStyle(e: TextElement): CSSProperties {
  return {
    fontFamily: FONTS[e.font ?? 'sans'],
    fontSize: u(e.size ?? 16),
    fontWeight: e.weight ?? 400,
    fontStyle: e.italic ? 'italic' : undefined,
    textTransform: e.uppercase ? 'uppercase' : undefined,
    letterSpacing: e.letterSpacing !== undefined ? `${e.letterSpacing}em` : undefined,
    lineHeight: e.lineHeight ?? ((e.size ?? 16) >= 32 ? 1.15 : 1.5),
    color: e.color ?? 'inherit',
    textAlign: e.align ?? 'left',
    background: e.bg,
    padding: e.padding !== undefined ? u(e.padding) : undefined,
    borderRadius: e.radius !== undefined ? u(e.radius) : undefined,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: e.valign === 'middle' ? 'center' : e.valign === 'bottom' ? 'flex-end' : 'flex-start',
    overflow: 'hidden',
    overflowWrap: 'break-word',
  };
}

/** The words in a diagram's box, centred. */
function ShapeLabel({ e }: { e: ShapeElement }) {
  if (!e.text) return null;
  const inset = e.shape === 'diamond' ? '18%' : e.shape === 'circle' ? '12%' : u(10);
  return (
    <div style={{ position: 'absolute', inset, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
      fontFamily: FONTS[e.font ?? 'sans'], fontSize: u(e.textSize ?? 16), fontWeight: e.textWeight ?? 600, lineHeight: 1.3,
      color: e.textColor ?? '#1d1d1f', overflow: 'hidden', overflowWrap: 'break-word' }}>
      <div>{e.text.split('\n').map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l, `s${i}`)}</Fragment>)}</div>
    </div>
  );
}

/** A diagram's link, drawn over the whole page in page units so it scales with it. */
function Connector({ e, els }: { e: ConnectorElement; els: DesignElement[] }) {
  const p = connectorPath(e, els);
  const sw = e.strokeWidth ?? 2;
  const color = e.stroke ?? '#1d1d1f';
  const heads = ([['start', e.startHead ?? 'none', p.start, { x: -p.outDir.x, y: -p.outDir.y }], ['end', e.endHead ?? 'arrow', p.end, p.inDir]] as const)
    .filter(([, kind]) => kind !== 'none')
    .map(([key, kind, tip, dir]) => {
      const h = headShape(kind as 'arrow' | 'dot', tip, dir, sw);
      return h.kind === 'circle'
        ? <circle key={key} cx={h.cx} cy={h.cy} r={h.r} fill={color} />
        : <polygon key={key} points={h.points} fill={color} stroke={color} strokeWidth={sw * 0.4} strokeLinejoin="round" />;
    });
  return (
    <div data-el={e.id} aria-hidden style={{ position: 'absolute', inset: 0, opacity: e.opacity, pointerEvents: 'none' }}>
      <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
        <path d={p.d} fill="none" stroke={color} strokeWidth={sw} strokeLinecap={e.dashed ? 'butt' : 'round'} strokeLinejoin="round"
          strokeDasharray={e.dashed ? `${sw * 3} ${sw * 2.2}` : undefined} />
        {heads}
      </svg>
      {e.label && (
        <span style={{ position: 'absolute', left: u(p.mid.x), top: u(p.mid.y), transform: 'translate(-50%, -50%)', whiteSpace: 'nowrap',
          padding: `${u(2)} ${u(7)}`, borderRadius: u(6), background: 'rgba(255,255,255,0.92)', color,
          fontFamily: FONTS.sans, fontSize: u(12), fontWeight: 600, lineHeight: 1.3 }}>{e.label}</span>
      )}
    </div>
  );
}

/** LaTeX on the page: a formula set as text, or a drawing compiled into a picture. */
function MathBox({ e, box }: { e: MathElement; box: CSSProperties }) {
  const justify = e.align === 'left' ? 'flex-start' : e.align === 'right' ? 'flex-end' : 'center';
  if (isLatexPicture(e.tex)) {
    return (
      <div data-el={e.id} style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: justify }}>
        {e.src
          // eslint-disable-next-line @next/next/no-img-element -- a drawing the server compiled, drawn at the page's scale
          ? <img src={e.src} alt={e.alt ?? ''} draggable={false} style={{ display: 'block', maxWidth: '100%', maxHeight: '100%', width: '100%', height: '100%', objectFit: 'contain', objectPosition: e.align ?? 'center' }} />
          : <span style={{ fontFamily: FONTS.sans, fontSize: u(12), opacity: 0.55, border: '1px dashed currentColor', borderRadius: u(6), padding: `${u(6)} ${u(10)}` }}>Hình LaTeX chưa dịch</span>}
      </div>
    );
  }
  return (
    <div data-el={e.id} className="lenote-math" style={{ ...box, display: 'flex', alignItems: 'center', justifyContent: justify, textAlign: e.align ?? 'center',
      fontSize: u(e.size ?? 22), color: e.color ?? 'inherit', overflow: 'hidden' }}>
      <Tex tex={e.tex} display />
    </div>
  );
}

function Element({ e, els }: { e: DesignElement; els: DesignElement[] }) {
  if (e.type === 'connector') return <Connector e={e} els={els} />;
  const box: CSSProperties = {
    position: 'absolute',
    left: u(e.x), top: u(e.y), width: u(e.w), height: u(e.h),
    transform: e.rotate ? `rotate(${e.rotate}deg)` : undefined,
    opacity: e.opacity,
  };
  if (e.type === 'text') {
    return <div data-el={e.id} style={{ ...box, ...textStyle(e) }}><div>{richText(e.text, '0.7em')}</div></div>;
  }
  if (e.type === 'math') return <MathBox e={e} box={box} />;
  if (e.type === 'image') {
    const radius = e.radius !== undefined ? u(e.radius) : undefined;
    return (
      <figure data-el={e.id} style={{ ...box, margin: 0, display: 'flex', flexDirection: 'column' }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- authors' pictures, any host, drawn at the page's scale */}
        <img src={e.src} alt={e.alt ?? ''} draggable={false} loading="lazy"
          style={{ display: 'block', width: '100%', minHeight: 0, flex: 1, objectFit: e.fit ?? 'cover', borderRadius: radius,
            boxShadow: e.shadow ? `0 ${u(10)} ${u(30)} rgba(0,0,0,0.18)` : undefined }} />
        {e.caption && <figcaption style={{ marginTop: u(8), fontSize: u(12), lineHeight: 1.4, opacity: 0.7, fontFamily: FONTS.sans }}>{e.caption}</figcaption>}
      </figure>
    );
  }
  if (e.shape === 'line') {
    return <div data-el={e.id} aria-hidden style={{ ...box, height: 0, top: u(e.y + e.h / 2), borderTop: `${u(e.strokeWidth ?? 2)} solid ${e.stroke ?? e.fill ?? 'currentColor'}` }} />;
  }
  if (e.shape === 'diamond') {
    const sw = e.stroke ? e.strokeWidth ?? 2 : 0;
    return (
      <div data-el={e.id} style={box}>
        <svg viewBox={`0 0 ${e.w} ${e.h}`} preserveAspectRatio="none" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
          <polygon points={`${e.w / 2},${sw / 2} ${e.w - sw / 2},${e.h / 2} ${e.w / 2},${e.h - sw / 2} ${sw / 2},${e.h / 2}`}
            fill={e.fill ?? 'none'} stroke={e.stroke} strokeWidth={sw || undefined} strokeLinejoin="round" />
        </svg>
        <ShapeLabel e={e} />
      </div>
    );
  }
  return (
    <div data-el={e.id} style={{
      ...box, background: e.fill, boxSizing: 'border-box',
      border: e.stroke ? `${u(e.strokeWidth ?? 2)} solid ${e.stroke}` : undefined,
      borderRadius: e.shape === 'circle' ? '50%' : e.radius !== undefined ? u(e.radius) : undefined,
    }}><ShapeLabel e={e} /></div>
  );
}

/** A page at the width of its box (the height follows, three by four). */
export default function DesignedPage({ page, className, style, label }: {
  page: DesignPage; className?: string; style?: CSSProperties; label?: string;
}) {
  return (
    <div className={className} aria-label={label}
      style={{ position: 'relative', aspectRatio: `${PAGE_W} / ${PAGE_H}`, containerType: 'inline-size', overflow: 'hidden',
        background: '#ffffff', color: '#1d1d1f', ...fillStyle(page.bg), ...style }}>
      {page.bg?.image && (
        // eslint-disable-next-line @next/next/no-img-element -- a page's background picture
        <img src={page.bg.image.src} alt="" aria-hidden draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: page.bg.image.fit ?? 'cover',
            objectPosition: page.bg.image.position, opacity: page.bg.image.opacity ?? 1 }} />
      )}
      {page.elements.map(e => <Element key={e.id} e={e} els={page.elements} />)}
    </div>
  );
}
