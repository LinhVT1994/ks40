/** Short lines shown after the wordmark, one turn each. */
const SLOGANS = ['Kiến thức lập trình, AI', 'Tri thức & công nghệ'];

/** What takes turns under the mark: the wordmark letter by letter, then each slogan word by word. */
const TURNS: { pieces: { text: string; dev?: boolean }[]; className: string; step: number }[] = [
  {
    pieces: [...'Lenote'.split('').map(text => ({ text })), ...'.dev'.split('').map(text => ({ text, dev: true }))],
    className: 'ui-loader-word', step: 70,
  },
  ...SLOGANS.map(line => ({ pieces: line.split(' ').map(text => ({ text })), className: 'ui-loader-word is-slogan', step: 60 })),
];
/** Each turn's share of the 9s cycle in design-system.css (ui-loader-letter): three turns of 3s. */
const WORD_TURN_MS = 3000;

/**
 * The line under the loading mark: "Lenote.dev" and the slogans take turns, each fading in
 * piece by piece, resting, fading out, then the next. Decorative (hidden from screen readers).
 */
export default function LoaderWordmark() {
  return (
    <p className="ui-loader-wordmark" aria-hidden="true">
      {TURNS.map((turn, t) => (
        <span key={t} className={turn.className}>
          {turn.pieces.map((p, i) => (
            <span key={i} className={p.dev ? 'is-dev' : undefined}
              style={{ animationDelay: `${300 + t * WORD_TURN_MS + i * turn.step}ms` }}>{p.text}</span>
          ))}
        </span>
      ))}
    </p>
  );
}
