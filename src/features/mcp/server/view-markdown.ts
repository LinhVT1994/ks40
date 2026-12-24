import { SITE_URL } from '@/lib/seo';

/**
 * A small, safe Markdown → HTML renderer for the MCP Apps view (ui.ts), where the article's full text
 * is read inside Claude. Everything is escaped first; only https/http links and images get through,
 * and links are opened by the host (ui/open-link), never inside the frame.
 *
 * It runs on the server: the view receives the finished HTML (`contentHtml`) and only inserts it.
 */
export function renderMarkdown(src: string): string {
  function esc(s: string) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // On already escaped text: only absolute web addresses become links or images.
  function okUrl(u: string) {
    return /^https?:\/\/[^\s]+$/i.test(u);
  }
  // Uploads and internal links are stored as site paths ("/uploads/images/a.png", "/article/x");
  // the view lives on another origin, so they become absolute lenote.dev addresses.
  function abs(u: string) {
    return /^\/(?!\/)[^\s]*$/.test(u) ? SITE_URL + u : u;
  }
  function inline(raw: string) {
    const codes: string[] = [];
    let s = raw.replace(/`([^`]+)`/g, function (_m: string, c: string) {
      codes.push('<code>' + esc(c) + '</code>');
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    s = esc(s);
    s = s.replace(/!\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;.*?&quot;)?\)/g, function (_m: string, alt: string, u: string) {
      u = abs(u);
      alt = alt.split('|')[0]; // "![Mô tả|600]": the width hint is for the site's layout
      return okUrl(u) ? '<img src="' + u + '" alt="' + alt + '" loading="lazy">' : alt;
    });
    s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+&quot;.*?&quot;)?\)/g, function (_m: string, t: string, u: string) {
      u = abs(u);
      return okUrl(u) ? '<a href="' + u + '">' + t + '</a>' : t;
    });
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>');
    s = s.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, function (_m: string, a: string, b: string) { return '<strong>' + (a || b) + '</strong>'; });
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?![*\w])/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^_\w])_([^_\s][^_]*)_(?![_\w])/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    return s.replace(/\u0000(\d+)\u0000/g, function (_m: string, i: string) { return codes[Number(i)]; });
  }
  function cells(line: string) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (c) { return c.trim(); });
  }

  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  const flush = function () {
    if (para.length) {
      // "[!DROP-CAP] text" opens with a large first letter, as on the site.
      const dc = /^\[!DROP-CAP\]\s*/i.exec(para[0]);
      if (dc) {
        const first = para[0].slice(dc[0].length);
        const html = [first].concat(para.slice(1)).map(inline).join('<br>');
        const m = /^((?:<[^>]+>)*)(&[#\w]+;|\S)/.exec(html); // the first letter, after any opening tags
        out.push(m ? '<p class="drop-cap">' + m[1] + '<span class="dc">' + m[2] + '</span>' + html.slice(m[0].length) + '</p>' : '<p>' + html + '</p>');
      } else {
        out.push('<p>' + para.map(inline).join('<br>') + '</p>');
      }
    }
    para = [];
  };
  // Lenote's "> [!TYPE]" blocks, drawn like the site's MarkdownViewer.
  const CALLOUT: Record<string, string> = { NOTE: 'Thông tin', TIP: 'Mẹo nhỏ', IMPORTANT: 'Quan trọng', WARNING: 'Lưu ý', CAUTION: 'Cẩn trọng' };
  function special(quote: string[]): string | null {
    const m = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|DETAILS|CAROUSEL|TABS|STEPS|LINK|ASK|WHEN|COLUMNS)\]\s*(.*)$/i.exec(quote[0] || '');
    if (!m) return null;
    const type = m[1].toUpperCase();
    const body = (m[2] ? [m[2]] : []).concat(quote.slice(1));
    if (type === 'CAROUSEL') {
      const imgs = (renderMarkdown(body.join('\n')).match(/<img [^>]*>/g) || []);
      if (!imgs.length) return '';
      const slides = imgs.map(function (img, k) {
        const alt = (/alt="([^"]*)"/.exec(img) || [])[1] || '';
        return '<figure>' + img + '<figcaption><span>' + (k + 1) + ' / ' + imgs.length + '</span>' + (alt ? ' ' + alt : '') + '</figcaption></figure>';
      });
      return '<div class="carousel">' + slides.join('') + '</div>';
    }
    if (type === 'COLUMNS') return renderMarkdown(quote.slice(1).filter(function (l) { return !/^\s{0,3}-{3,}\s*$/.test(l); }).join('\n'));
    if (type === 'ASK') return ''; // only useful where it can be answered
    if (type === 'WHEN') return '<p><strong>Dành cho: ' + inline(m[2].trim()) + '</strong></p>' + renderMarkdown(quote.slice(1).join('\n'));
    // Nothing to click in this view: every option is shown, one after the other, and steps get their number.
    if (type === 'TABS' || type === 'STEPS') {
      const title = m[2].trim();
      let fenced = false, level = 0, n = 0;
      const rest = quote.slice(1).map(function (l) {
        if (/^\s*(```|~~~)/.test(l)) { fenced = !fenced; return l; }
        const h = fenced ? null : /^\s{0,3}(#{1,6})\s+(.*)$/.exec(l);
        if (!h) return l;
        if (!level) level = h[1].length;
        return type === 'STEPS' && h[1].length === level ? h[1] + ' ' + (++n) + '. ' + h[2] : l;
      });
      return (title ? '<p><strong>' + inline(title) + '</strong></p>' : '') + renderMarkdown(rest.join('\n'));
    }
    if (type === 'LINK') return '<div class="callout cl-note">' + renderMarkdown(body.join('\n')) + '</div>';
    if (type === 'DETAILS') {
      const lines = body.slice();
      while (lines.length && !lines[0].trim()) lines.shift();
      const summary = (lines.shift() || 'Xem chi tiết').trim().replace(/^\*\*(.*)\*\*$/, '$1');
      return '<details class="details"><summary>' + inline(summary) + '</summary><div>' + renderMarkdown(lines.join('\n')) + '</div></details>';
    }
    return '<div class="callout cl-' + type.toLowerCase() + '"><div class="cl">' + CALLOUT[type] + '</div>' + renderMarkdown(body.join('\n')) + '</div>';
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)\s*([\w+#.-]*)/.exec(line);
    if (fence) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim().indexOf(fence[1]) !== 0) code.push(lines[i++]);
      out.push('<pre><code' + (fence[2] ? ' data-lang="' + esc(fence[2]) + '"' : '') + '>' + esc(code.join('\n')) + '</code></pre>');
      continue;
    }
    if (!line.trim()) { flush(); continue; }

    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      flush();
      const n = Math.min(h[1].length + 1, 6); // the article title is the view's only h1
      out.push('<h' + n + '>' + inline(h[2]) + '</h' + n + '>');
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push('<hr>'); continue; }

    if (/^\s{0,3}>/.test(line)) {
      flush();
      const quote: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) quote.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
      i--;
      const block = special(quote);
      out.push(block !== null ? block : '<blockquote>' + renderMarkdown(quote.join('\n')) + '</blockquote>');
      continue;
    }

    const item = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
    if (item.test(line)) {
      flush();
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && ((item.test(lines[i]) && /^\s*\d/.test(lines[i]) === ordered) || (!item.test(lines[i]) && /^\s{2,}\S/.test(lines[i]) && items.length))) {
        const m = item.exec(lines[i]);
        if (m) items.push(m[2]);
        else items[items.length - 1] += ' ' + lines[i].trim();
        i++;
      }
      i--;
      const lis = items.map(function (t) {
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(t);
        return '<li>' + (task ? (task[1] === ' ' ? '☐ ' : '☑ ') + inline(task[2]) : inline(t)) + '</li>';
      });
      const start = ordered ? parseInt(line.trim(), 10) : 1; // a list split by a code block goes on counting
      out.push(ordered ? '<ol' + (start > 1 ? ' start="' + start + '"' : '') + '>' + lis.join('') + '</ol>' : '<ul>' + lis.join('') + '</ul>');
      continue;
    }

    const next = lines[i + 1];
    if (line.indexOf('|') !== -1 && next && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(next)) {
      flush();
      const head = cells(line);
      const rows: string[] = [];
      i += 2;
      while (i < lines.length && lines[i].indexOf('|') !== -1 && lines[i].trim()) {
        rows.push('<tr>' + cells(lines[i]).map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>');
        i++;
      }
      i--;
      out.push('<div class="table"><table><thead><tr>' + head.map(function (c) { return '<th>' + inline(c) + '</th>'; }).join('') +
        '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>');
      continue;
    }

    para.push(line.trim());
  }
  flush();
  return out.join('\n');
}
