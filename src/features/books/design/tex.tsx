import katex from 'katex';
import 'katex/dist/katex.min.css';

/*
 * Formulas set by KaTeX, in the page as real text (selectable, sharp, read out by screen readers through its MathML).
 * KaTeX's output is its own markup, built without `trust`, so source written by an author or an AI can't add links,
 * scripts or styles to the page; a formula it can't read shows its source in red rather than breaking the page.
 */

const cache = new Map<string, string>();

export function texHtml(tex: string, display: boolean): string {
  const key = `${display ? 'D' : 'i'}${tex}`;
  let html = cache.get(key);
  if (html === undefined) {
    html = katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, maxExpand: 300, maxSize: 30, output: 'htmlAndMathml' });
    if (cache.size > 500) cache.clear();
    cache.set(key, html);
  }
  return html;
}

export function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  return <span dangerouslySetInnerHTML={{ __html: texHtml(tex, display) }} />;
}
