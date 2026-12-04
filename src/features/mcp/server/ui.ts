import { createHash } from 'node:crypto';
import { SITE_URL } from '@/lib/seo';
import { EMPTY_ART } from './empty-art';
import type { UiResource } from './protocol';

/*
 * MCP Apps views: hosts that support them (Claude.ai, Claude Desktop, Cowork) show a tool's result in
 * this HTML, in a sandboxed iframe, instead of plain text. The view talks to the host over postMessage
 * (JSON-RPC): it says hello with ui/initialize, gets the result in ui/notifications/tool-result, opens
 * links with ui/open-link and can call this server's tools (to preview an article from a list).
 * The tools' text output is unchanged, so text-only clients work as before.
 */

/** One article as the views show it; built by the article tools as `structuredContent`. */
export type ArticleCard = {
  slug: string;
  title: string;
  summary: string | null;
  url: string;
  topic: string;
  author: string;
  publishedAt: string | null;
  readTime: number;
  /** "Công khai", "Dành cho hội viên"… */
  audience: string;
  /** The reader can't read the full text here (members-only for this connection). */
  locked: boolean;
  image: string | null;
  tags?: string[];
  series?: string | null;
  /** The viewer's own article: its id (for get_my_article) and status ("Bản nháp", "Chờ duyệt"…). */
  id?: string;
  status?: string | null;
  /** Why an admin turned it down, for a rejected article of the viewer's. */
  note?: string | null;
  /** The full text as safe HTML (view-markdown.ts), sent only to the view's own read_article call. */
  contentHtml?: string;
  /** The viewer's own article that they may still change here (draft, pending, rejected, with write access). */
  editable?: boolean;
  /** Its Markdown source, sent only to the view's read_article call, for the editor. */
  markdown?: string;
  /** The viewer's own published article: the view offers its analytics (get_writing_analytics). */
  analytics?: boolean;
  /** The viewer may publish it straight away (an admin's own draft) rather than send it for review. */
  publishable?: boolean;
};
/** Which page of a list this is, and how the view asks for another one (the same tool, with `page`). */
export type Paging = { tool: string; args: Record<string, unknown>; page: number; pages: number; total: number };
export type ArticleView = { kind: 'article'; article: ArticleCard } | { kind: 'articles'; query: string | null; articles: ArticleCard[]; heading?: string; paging?: Paging };

/** Absolute https URL for an image stored as a path or URL; null for anything else. */
export function imageUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  if (src.startsWith('/')) return `${SITE_URL}${src}`;
  return /^https:\/\//.test(src) ? src : null;
}


const CARD_SCHEMA = {
  type: 'object',
  properties: {
    slug: { type: 'string' }, title: { type: 'string' }, summary: { type: ['string', 'null'] }, url: { type: 'string' },
    topic: { type: 'string' }, author: { type: 'string' }, publishedAt: { type: ['string', 'null'] }, readTime: { type: 'number' },
    audience: { type: 'string' }, locked: { type: 'boolean' }, image: { type: ['string', 'null'] },
    tags: { type: 'array', items: { type: 'string' } }, series: { type: ['string', 'null'] },
    id: { type: 'string' }, status: { type: ['string', 'null'] }, note: { type: ['string', 'null'] }, contentHtml: { type: 'string' }, editable: { type: 'boolean' }, markdown: { type: 'string' }, analytics: { type: 'boolean' }, publishable: { type: 'boolean' },
  },
  required: ['slug', 'title', 'url'],
};

/** `outputSchema` of the article tools: the ArticleView they send as `structuredContent`. */
export const ARTICLE_VIEW_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['article', 'articles'] },
    article: CARD_SCHEMA,
    query: { type: ['string', 'null'] },
    articles: { type: 'array', items: CARD_SCHEMA },
    heading: { type: 'string' },
    paging: {
      type: 'object',
      properties: { tool: { type: 'string' }, args: { type: 'object' }, page: { type: 'integer' }, pages: { type: 'integer' }, total: { type: 'integer' } },
      required: ['tool', 'page', 'pages'],
    },
  },
  required: ['kind'],
};

/** The site's empty-state drawings, as <template>s the view clones. */
const emptyArt = (art: keyof typeof EMPTY_ART) => `<template id="art-${art}">${EMPTY_ART[art]}</template>`;

const VIEW_HTML = /* html */ `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lenote</title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #ffffff; --card: #f5f5f7; --ink: #1d1d1f; --muted: #6e6e73; --line: rgb(0 0 0 / 0.08);
    --primary: #0071e3; --chip: rgb(0 113 227 / 0.08); --lock: #b25000; --lock-bg: rgb(255 149 0 / 0.12);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  }
  :root[data-theme="dark"] {
    --bg: #1c1c1e; --card: #2c2c2e; --ink: #f5f5f7; --muted: #a1a1a6; --line: rgb(255 255 255 / 0.1);
    --primary: #2997ff; --chip: rgb(41 151 255 / 0.14); --lock: #ffb340; --lock-bg: rgb(255 179 64 / 0.14);
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: transparent; color: var(--ink); }
  body { padding: 2px; font-size: 14px; line-height: 1.5; -webkit-font-smoothing: antialiased; }
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  /* One fixed height for every screen (list, article, editor, empty), so the frame in the chat doesn't
     jump between them; the screen scrolls inside, under a sticky header. Fullscreen takes the window. */
  :root { --view-h: 560px; }
  /* Inline in the chat the view keeps a fixed height; opened anywhere else (fullscreen, side panel,
     picture-in-picture) the host sizes the frame and the view fills it. */
  :root[data-fill] { --view-h: calc(100vh - 4px); }
  .wrap { background: var(--bg); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; height: var(--view-h); }
  #app > * { height: 100%; overflow-y: auto; overscroll-behavior: contain; }
  .brand { position: sticky; top: 0; z-index: 5; background: color-mix(in srgb, var(--bg) 88%, transparent); -webkit-backdrop-filter: saturate(180%) blur(16px); backdrop-filter: saturate(180%) blur(16px); }
  .brand { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line); font-size: 13px; color: var(--muted); }
  .brand b { color: var(--ink); font-weight: 600; letter-spacing: -0.01em; }
  .brand b span { color: var(--primary); }
  .brand .logo { width: 18px; height: 18px; border-radius: 5px; background: linear-gradient(135deg, #3b9cff, #0060df); position: relative; flex: none; }
  .brand .logo::after { content: ""; position: absolute; right: 0; top: 0; width: 7px; height: 7px; background: #fff; border-bottom-left-radius: 3px; opacity: .9; }
  .brand .slogan.after-back { border-left: 0; padding-left: 2px; color: var(--ink); font-weight: 600; }
  .brand .slogan { padding-left: 8px; border-left: 1px solid var(--line); font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .brand .grow { flex: 1; }
  .back { color: var(--primary); font-size: 13px; font-weight: 500; }
  .nav-back { color: var(--primary); font-size: 13px; font-weight: 500; padding: 4px 10px 4px 8px; margin: -4px 0; border-left: 1px solid var(--line); border-radius: 0 999px 999px 0; white-space: nowrap; }
  .nav-back:hover { background: var(--chip); }
  .nav-acts { display: inline-flex; align-items: center; gap: 4px; flex: none; }
  .nav-acts .tool { padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
  .nav-acts .tool:hover { background: var(--chip); }
  @media (max-width: 480px) { .brand .slogan.after-back, .nav-acts .lbl { display: none; } .nav-acts .tool { font-size: 15px; padding: 2px 8px; } }

  /* one article: laid out like the article page on lenote.dev (cover, kicker, display title, dek, byline, prose) */
  .body { padding: 22px 24px 26px; max-width: 760px; margin: 0 auto; }
  .cover { aspect-ratio: 16 / 9; border-radius: 6px; background: var(--card) center / cover no-repeat; margin-bottom: 26px; }
  .kicker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .chips { display: contents; }
  .chip { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: var(--chip); color: var(--primary); }
  .chip.status, .chip.lock { background: var(--lock-bg); color: var(--lock); }
  h1 { margin: 12px 0 0; font-size: clamp(28px, 5.2vw, 40px); line-height: 1.08; letter-spacing: -0.03em; font-weight: 500; text-wrap: balance;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
  .summary { margin: 14px 0 0; font-size: clamp(17px, 2.6vw, 20px); line-height: 1.5; color: var(--muted); }
  .byline { margin-top: 20px; padding: 12px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 12px; }
  .avatar { width: 38px; height: 38px; border-radius: 999px; flex: none; display: grid; place-items: center; font-weight: 600; font-size: 15px; color: var(--primary); background: var(--chip); }
  .byline .who { font-size: 14px; color: var(--muted); }
  .byline .who b { color: var(--ink); font-weight: 600; }
  .meta { margin-top: 2px; font-size: 13px; color: var(--muted); }
  .tags { margin-top: 14px; display: flex; flex-wrap: wrap; gap: 6px; }
  .tag { font-size: 12px; color: var(--muted); border: 1px solid var(--line); padding: 2px 9px; border-radius: 999px; }
  .note { margin-top: 16px; font-size: 13px; padding: 10px 12px; border-radius: 12px; background: var(--lock-bg); color: var(--ink); }
  /* Draft review (renderDraftReview): the text, then one decision bar pinned to the bottom */
  .review { position: sticky; bottom: 0; margin-top: 8px; padding: 12px 16px 10px; border-top: 1px solid var(--line); background: var(--card); display: grid; gap: 8px; }
  .review .rv-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .review .rv-top .btn { flex: none; white-space: nowrap; }
  .review .rv-what { display: grid; gap: 2px; font-size: 12.5px; color: var(--muted); }
  .review .rv-what b { font-size: 14px; color: var(--ink); }
  .review.done .rv-what b { color: var(--primary); }
  .review .rv-ask { display: flex; align-items: flex-end; gap: 8px; padding: 6px 6px 6px 12px; border-radius: 14px; background: var(--chip); }
  .review .rv-ask textarea { flex: 1; resize: none; border: 0; background: transparent; color: var(--ink); font: inherit; font-size: 13.5px; line-height: 1.45; padding: 5px 0; outline: none; }
  .review .send { flex: none; width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: var(--primary); color: #fff; }
  .review .send:disabled { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--muted); cursor: default; }
  .review .send svg { width: 15px; height: 15px; }
  .review .rv-msg { font-size: 12px; color: var(--primary); }
  .review .rv-msg.bad { color: #d70015; }
  /* "SEO" and "Sửa" float over the top edge of the review bar, at the right, so they stay in reach while reading. */
  .review .rv-row { display: flex; align-items: flex-end; gap: 8px; }
  .review .rv-row .rv-ask { flex: 1; }
  .review .rv-row .btn { flex: none; height: 44px; white-space: nowrap; }
  .review .rv-float { position: absolute; right: 16px; top: 0; transform: translateY(calc(-100% - 10px)); display: flex; gap: 8px; }
  .review .rv-fab { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 999px; font-size: 13.5px; font-weight: 600;
    color: var(--ink); background: var(--card); border: 1px solid var(--line); box-shadow: 0 6px 20px rgba(0,0,0,.12), 0 1px 3px rgba(0,0,0,.08);
    transition: transform .15s ease, box-shadow .15s ease; }
  .review .rv-fab:hover { transform: translateY(-2px); box-shadow: 0 10px 26px rgba(0,0,0,.16), 0 1px 3px rgba(0,0,0,.08); }
  .review .rv-fab svg { width: 14px; height: 14px; }
  .review .rv-fab .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
  .review.done .rv-float { display: none; }

  /* SEO screen */
  .seo { display: grid; gap: 18px; }
  .seo h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .seo .score { display: flex; align-items: center; gap: 16px; padding: 16px; border-radius: 16px; background: var(--card); }
  .seo .ring { --c: var(--muted); flex: none; width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center;
    background: conic-gradient(var(--c) calc(var(--p) * 1%), color-mix(in srgb, var(--ink) 8%, transparent) 0); }
  .seo .ring b { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: var(--card); font-size: 19px; color: var(--ink); }
  .seo .good { --c: #1a9d48; } .seo .fair { --c: #e08a00; } .seo .poor { --c: #d70015; }
  .seo .score p { margin: 2px 0 0; font-size: 13px; color: var(--muted); }
  .seo .google { padding: 14px 16px; border-radius: 14px; border: 1px solid var(--line); background: var(--bg); }
  .seo .google .site { font-size: 12px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seo .google .t { margin-top: 3px; font-size: 18px; line-height: 1.3; color: #1a0dab; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  :root[data-theme="dark"] .seo .google .t { color: #8ab4f8; }
  .seo .google .d { margin-top: 4px; font-size: 13.5px; line-height: 1.5; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .seo .share { border-radius: 14px; overflow: hidden; border: 1px solid var(--line); background: var(--bg); max-width: 460px; }
  .seo .share .img { aspect-ratio: 1200 / 630; background: var(--card) center / cover no-repeat; display: grid; place-items: center; color: var(--muted); font-size: 12.5px; }
  .seo .share .img.none { aspect-ratio: auto; height: 72px; }
  .seo .share-box { display: grid; gap: 10px; }
  .seo .seg { justify-self: start; display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--card); }
  .seo .seg button { height: 28px; padding: 0 14px; border-radius: 999px; font-size: 12.5px; font-weight: 600; color: var(--muted); }
  .seo .seg button[aria-pressed="true"] { background: var(--bg); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.12); }
  /* Zalo: compact white card, title first, domain last. */
  .seo .share.zalo { border-radius: 12px; }
  .seo .share.zalo .meta b { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .seo .share.zalo .meta small { text-transform: none; color: #0068ff; }
  /* X (summary_large_image): rounded image, title over it, "Từ domain" below. */
  .seo .share.x { border: 0; background: transparent; border-radius: 0; overflow: visible; }
  .seo .share.x .img { position: relative; border-radius: 16px; border: 1px solid var(--line); overflow: hidden; }
  .seo .share.x .img.none { height: 120px; }
  .seo .share.x .over { position: absolute; left: 12px; bottom: 12px; max-width: calc(100% - 24px); padding: 2px 6px; border-radius: 4px; background: rgba(0,0,0,.77); color: #fff;
    font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seo .share.x small { display: block; margin-top: 4px; font-size: 13px; color: var(--muted); }
  .seo .share .meta { padding: 10px 14px 12px; display: grid; gap: 3px; }
  .seo .share .meta small { font-size: 11.5px; color: var(--muted); text-transform: uppercase; }
  .seo .share .meta b { font-size: 14.5px; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seo .share .meta span { font-size: 13px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seo ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
  .seo li { display: flex; gap: 10px; align-items: flex-start; font-size: 13.5px; line-height: 1.5; color: var(--ink); }
  .seo li .lv { flex: none; margin-top: 1px; padding: 1px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 600; }
  .seo li .lv.error { color: #d70015; background: rgb(215 0 21 / .1); }
  .seo li .lv.warn { color: #b25000; background: rgb(255 149 0 / .14); }
  .seo li .lv.ok { color: #1a9d48; background: rgb(26 157 72 / .12); }
  .seo .fix { justify-self: start; }
  .actions { margin-top: 18px; display: flex; flex-wrap: wrap; gap: 8px; }
  .btn { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 16px; border-radius: 999px; font-weight: 500; font-size: 14px; }
  .btn.primary { background: var(--primary); color: #fff; }
  .btn.ghost { background: var(--card); }

  /* full text, with the site's reading sizes */
  .prose { margin-top: 28px; font-size: 17px; line-height: 1.75; overflow-wrap: anywhere; color: var(--ink); }
  .prose[hidden] { display: none; }
  .prose > :first-child { margin-top: 0; }
  .prose h2, .prose h3, .prose h4, .prose h5, .prose h6 { font-weight: 500; letter-spacing: -0.02em; line-height: 1.2;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
  .prose h2 { font-size: clamp(22px, 3.6vw, 28px); margin: 1.9em 0 .55em; }
  .prose h3 { font-size: clamp(19px, 3vw, 22px); margin: 1.6em 0 .5em; }
  .prose h4, .prose h5, .prose h6 { font-size: 18px; margin: 1.4em 0 .4em; }
  .prose p, .prose ul, .prose ol, .prose blockquote, .prose pre, .prose .table { margin: 0 0 1.1em; }
  .prose ul, .prose ol { padding-left: 1.5em; }
  .prose li { margin: .35em 0; }
  .prose li::marker { color: var(--primary); }
  .prose strong { font-weight: 600; }
  .prose a { color: var(--ink); text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--muted) 55%, transparent); text-underline-offset: 3px; }
  .prose a:hover { color: var(--primary); text-decoration-color: currentColor; }
  .prose img { max-width: 100%; height: auto; border-radius: 6px; display: block; margin: 1.6em auto; }
  .prose blockquote { padding: 2px 0 2px 18px; border-left: 3px solid var(--primary); color: var(--muted); font-size: 18px; }
  .prose .drop-cap { font-style: italic; }
  .prose .drop-cap .dc { float: left; font-style: normal; font-size: 4.2em; line-height: 0.8; font-weight: 500; color: var(--primary); margin: 0.08em 0.12em 0 0; }
  .prose .drop-cap::after { content: ""; display: block; clear: both; }
  .prose .callout { margin: 0 0 1.4em; padding: 14px 18px; border-radius: 16px; border: 1px solid var(--cl-line); background: var(--cl-bg); }
  .prose .callout > :last-child { margin-bottom: 0; }
  .prose .callout .cl { font-size: 10px; font-weight: 600; letter-spacing: 0.2em; text-transform: uppercase; color: var(--cl); margin-bottom: 4px; }
  .prose .callout.cl-note { --cl: #2563eb; --cl-bg: rgb(59 130 246 / 0.06); --cl-line: rgb(59 130 246 / 0.25); }
  .prose .callout.cl-tip { --cl: #059669; --cl-bg: rgb(16 185 129 / 0.06); --cl-line: rgb(16 185 129 / 0.25); }
  .prose .callout.cl-important { --cl: #4f46e5; --cl-bg: rgb(99 102 241 / 0.06); --cl-line: rgb(99 102 241 / 0.25); }
  .prose .callout.cl-warning { --cl: #d97706; --cl-bg: rgb(245 158 11 / 0.07); --cl-line: rgb(245 158 11 / 0.3); }
  .prose .callout.cl-caution { --cl: #e11d48; --cl-bg: rgb(244 63 94 / 0.06); --cl-line: rgb(244 63 94 / 0.25); }
  :root[data-theme="dark"] .prose .callout.cl-note { --cl: #60a5fa; }
  :root[data-theme="dark"] .prose .callout.cl-tip { --cl: #34d399; }
  :root[data-theme="dark"] .prose .callout.cl-important { --cl: #818cf8; }
  :root[data-theme="dark"] .prose .callout.cl-warning { --cl: #fbbf24; }
  :root[data-theme="dark"] .prose .callout.cl-caution { --cl: #fb7185; }
  .prose .details { margin: 0 0 1.4em; border: 1px solid var(--line); border-radius: 16px; background: color-mix(in srgb, var(--card) 50%, transparent); }
  .prose .details summary { cursor: pointer; list-style: none; padding: 14px 18px; font-weight: 500; display: flex; justify-content: space-between; gap: 12px; }
  .prose .details summary::-webkit-details-marker { display: none; }
  .prose .details summary::after { content: "⌄"; color: var(--muted); transition: transform .2s; }
  .prose .details[open] summary::after { transform: rotate(180deg); }
  .prose .details > div { padding: 14px 18px 4px; border-top: 1px solid var(--line); }
  .prose .carousel { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x mandatory; margin: 1.6em 0; padding-bottom: 6px; }
  .prose .carousel figure { flex: 0 0 92%; scroll-snap-align: center; margin: 0; }
  .prose .carousel figure:only-child { flex-basis: 100%; }
  .prose .carousel img { margin: 0; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 12px; }
  .prose .carousel figcaption { font-size: 13px; color: var(--muted); margin-top: 6px; text-align: center; }
  .prose .carousel figcaption span { font-variant-numeric: tabular-nums; font-weight: 500; }
  .prose code { font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--card); padding: 1px 6px; border-radius: 6px; }
  .prose pre { background: var(--card); padding: 16px 18px; border-radius: 12px; overflow-x: auto; font-size: 13px; line-height: 1.6; }
  .prose pre code { background: none; padding: 0; font-size: 13px; line-height: 1.6; }
  .prose hr { border: 0; width: 120px; border-top: 1px solid var(--line); margin: 2.2em auto; }
  .prose .table { overflow-x: auto; }
  .prose table { border-collapse: collapse; width: 100%; font-size: 15px; line-height: 1.5; }
  .prose th, .prose td { border-bottom: 1px solid var(--line); padding: 9px 12px; text-align: left; vertical-align: top; }
  .prose th { font-weight: 600; border-bottom-color: color-mix(in srgb, var(--ink) 25%, transparent); }
  .btn:disabled { opacity: .6; }

  /* editor */
  .editor { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
  .editor label { font-size: 12px; font-weight: 600; color: var(--muted); display: block; margin-bottom: 4px; }
  .editor input, .editor textarea { width: 100%; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; outline: none; }
  .editor input:focus, .editor textarea:focus { border-color: var(--primary); box-shadow: 0 0 0 3px var(--chip); }
  .editor .title-in { font-size: 17px; font-weight: 600; }
  .editor textarea.summary-in { resize: vertical; min-height: 56px; }
  .tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: 10px; background: var(--card); align-self: flex-start; }
  .tabs button { padding: 4px 12px; border-radius: 8px; font-size: 13px; color: var(--muted); }
  .tabs button[aria-pressed="true"] { background: var(--bg); color: var(--ink); box-shadow: 0 1px 2px rgb(0 0 0 / .08); }
  .split { display: grid; grid-template-columns: 1fr; gap: 12px; }
  .split textarea.md-in { font: 13px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; min-height: 340px; resize: vertical; tab-size: 2; }
  .split .live { border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; min-height: 340px; overflow: auto; }
  .split .live.prose { margin-top: 0; border-top: 1px solid var(--line); }
  .split[data-tab="write"] .live, .split[data-tab="preview"] .md-in { display: none; }
  .wide .split { grid-template-columns: 1fr 1fr; }
  .wide .split .live, .wide .split .md-in { display: block !important; }
  .wide .tabs { display: none; }
  [data-fill] .split textarea.md-in, [data-fill] .split .live { height: calc(var(--view-h) - 330px); min-height: 300px; resize: none; }
  /* Lenote's own editor (open_editor), framed in the view */
  .site-editor { display: block; width: 100%; height: calc(var(--view-h) - 48px); border: 0; background: var(--bg); }
  #app > :has(> .site-editor) { overflow: hidden; }
  /* The framed editor's controls (tabs, sync state, save), in the view's own top bar. */
  .btn.sm { height: 28px; padding: 0 13px; font-size: 12px; }
  .sync { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .sync.dirty { color: #b45309; } .sync.err { color: var(--lock); }
  .brand .state { font-size: 12px; color: var(--muted); }
  .bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .bar .state { font-size: 12px; color: var(--muted); flex: 1; min-width: 120px; }
  .bar .state.err { color: var(--lock); }
  .tool { color: var(--primary); font-size: 13px; font-weight: 500; padding: 2px 4px; }


  /* analytics: the site's /analytics page (WriterAnalyticsView) in the frame */
  .an { padding: 18px 20px 24px; display: flex; flex-direction: column; gap: 16px; }
  .an-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; }
  .an-eyebrow { font-size: 12px; font-weight: 600; color: var(--primary); }
  .an-title { margin: 4px 0 0; font-size: 24px; line-height: 1.15; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
  .an-sub { margin-top: 4px; font-size: 14px; color: var(--muted); }
  .an-link { font-size: 13px; font-weight: 500; color: var(--primary); }
  .an-link.muted { color: var(--muted); font-weight: 400; }
  .seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--card); }
  .seg button { height: 28px; padding: 0 12px; border-radius: 999px; font-size: 13px; font-weight: 500; color: var(--muted); }
  .seg button[aria-pressed="true"] { background: var(--bg); color: var(--ink); box-shadow: 0 1px 3px rgb(0 0 0 / .1), 0 1px 1px rgb(0 0 0 / .04); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 10px; }
  .tile { background: var(--card); border-radius: 18px; padding: 14px 16px; min-width: 0; }
  .tile .tl { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; color: var(--muted); }
  .tile svg { width: 15px; height: 15px; flex: none; }
  .tile .tv { margin-top: 8px; font-size: 26px; font-weight: 600; line-height: 1; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .tile .ts { margin-top: 8px; font-size: 12px; color: var(--muted); }
  .up { color: #1a7f37; } .down { color: #c0362c; }
  :root[data-theme="dark"] .up { color: #3fb950; } :root[data-theme="dark"] .down { color: #ff7b72; }
  .panel { background: var(--card); border-radius: 18px; padding: 16px 18px; }
  .panel h2 { margin: 0 0 14px; font-size: 16px; font-weight: 600; letter-spacing: -0.01em; }
  .chart { display: flex; gap: 8px; }
  .chart .ax { position: relative; width: 28px; flex: none; height: 160px; font-size: 11px; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
  .chart .ax span { position: absolute; right: 0; transform: translateY(50%); line-height: 1; }
  .chart .plot { position: relative; flex: 1; min-width: 0; height: 160px; }
  .chart .grid { position: absolute; left: 0; right: 0; border-top: 1px solid color-mix(in srgb, var(--ink) 8%, transparent); }
  .chart ol { position: absolute; inset: 0; margin: 0; padding: 0; list-style: none; display: flex; align-items: flex-end; gap: 2px; }
  .chart li { position: relative; flex: 1; height: 100%; display: flex; align-items: flex-end; justify-content: center; outline: none; }
  .chart li .bar { display: block; width: 100%; max-width: 18px; border-radius: 4px 4px 0 0; background: var(--primary); }
  .chart li:hover .bar, .chart li:focus .bar { opacity: .8; }
  .chart li .tip { display: none; position: absolute; bottom: calc(100% + 6px); left: 50%; transform: translateX(-50%); z-index: 3; white-space: nowrap;
    padding: 6px 10px; border-radius: 10px; font-size: 12px; background: var(--bg); color: var(--ink); box-shadow: 0 6px 20px rgb(0 0 0 / .14); border: 1px solid var(--line); }
  .chart li.l .tip { left: 0; transform: none; } .chart li.r .tip { left: auto; right: 0; transform: none; }
  .chart li:hover .tip, .chart li:focus .tip { display: block; }
  .chart li .tip b { display: block; } .chart li .tip span { color: var(--muted); font-variant-numeric: tabular-nums; }
  .chart-x { display: flex; margin: 6px 0 0 36px; font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .chart-x span { flex: 1; text-align: center; white-space: nowrap; }
  .chart-empty { height: 160px; display: grid; place-items: center; text-align: center; font-size: 13px; color: var(--muted); }
  .arows { margin: 0 -18px -16px; }
  .arow { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; padding: 11px 18px; border-top: 1px solid var(--line); }
  .arow:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
  .arow .ac { min-width: 0; flex: 1; }
  .arow .at { font-size: 12px; color: var(--muted); }
  .arow .an2 { margin-top: 2px; font-size: 15px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .arow .meter { margin-top: 6px; height: 4px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 7%, transparent); overflow: hidden; }
  .arow .meter i { display: block; height: 100%; border-radius: 999px; background: var(--primary); }
  .arow .nums { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .arow .chev { color: var(--muted); opacity: .6; flex: none; }
  .share { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
  .share li { display: flex; align-items: center; gap: 10px; font-size: 14px; }
  .share .sl { width: 110px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .share .sb { flex: 1; height: 6px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 7%, transparent); overflow: hidden; }
  .share .sb i { display: block; height: 100%; border-radius: 999px; background: var(--primary); }
  .share .sp { width: 40px; text-align: right; color: var(--muted); font-variant-numeric: tabular-nums; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
  .an-loading { opacity: .5; pointer-events: none; transition: opacity .15s; }


  /* comments: the site's ArticleComments in the frame */
  .cm { padding: 18px 20px 24px; }
  .cm-head { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
  .cm-head .ic { width: 40px; height: 40px; border-radius: 14px; display: grid; place-items: center; background: var(--chip); color: var(--primary); flex: none; }
  .cm-head .ic svg { width: 20px; height: 20px; }
  .cm-head h2 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
  .cm-head p { margin: 1px 0 0; font-size: 13px; color: var(--muted); }
  .compose { display: flex; gap: 12px; margin-bottom: 22px; }
  .compose .box { position: relative; flex: 1; }
  .compose textarea { width: 100%; min-height: 84px; resize: none; font: inherit; font-size: 14px; color: var(--ink); background: var(--card); border: 1px solid transparent; border-radius: 16px; padding: 12px 52px 12px 14px; outline: none; }
  .compose textarea:focus { border-color: var(--primary); box-shadow: 0 0 0 3px var(--chip); background: var(--bg); }
  .compose .send { position: absolute; right: 10px; bottom: 10px; width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; background: var(--primary); color: #fff; }
  .compose .send:disabled { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--muted); cursor: default; }
  .compose .send svg { width: 16px; height: 16px; }
  .compose .err { margin-top: 6px; font-size: 12px; color: var(--lock); }
  .compose.reply textarea { min-height: 64px; background: var(--bg); border-color: var(--line); }
  .signin { margin-bottom: 22px; padding: 12px 14px; border-radius: 16px; background: var(--card); font-size: 13px; color: var(--muted); }
  .cav { width: 36px; height: 36px; border-radius: 999px; flex: none; display: grid; place-items: center; font-weight: 600; font-size: 14px; color: var(--primary); background: var(--chip); }
  .cav.sm { width: 28px; height: 28px; font-size: 12px; }
  .cmt { display: flex; gap: 12px; }
  .cmt + .cmt, .cmt-wrap + .cmt-wrap { margin-top: 20px; }
  .cmt .cb { flex: 1; min-width: 0; }
  .cmt .ch { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 3px; }
  .cmt .cn { font-size: 14px; font-weight: 700; }
  .cmt .cn .you { margin-left: 6px; font-size: 11px; font-weight: 600; color: var(--primary); }
  .cmt .ct { font-size: 11px; color: var(--muted); white-space: nowrap; }
  .cmt .cc { margin: 0 0 8px; font-size: 15px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; color: color-mix(in srgb, var(--ink) 82%, transparent); }
  .cmt .cc .at { color: var(--primary); font-weight: 600; }
  .cmt .cimg { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
  .cmt .cimg img { width: 84px; height: 84px; object-fit: cover; border-radius: 10px; border: 1px solid var(--line); }
  .cmt .ca { display: flex; align-items: center; gap: 14px; font-size: 12px; font-weight: 600; color: var(--muted); }
  .cmt .ca button:hover { color: var(--primary); }
  .cmt .ca .ai { color: var(--primary); }
  .cmt .ca .ai:disabled { color: var(--muted); cursor: default; }
  .replies { margin-top: 14px; padding-left: 14px; border-left: 2px solid var(--line); display: flex; flex-direction: column; gap: 14px; }
  .replies .cc { font-size: 14px; }

  /* list */
  .head { padding: 12px 16px 4px; font-size: 13px; color: var(--muted); }
  .cart-btn { position: relative; }
  .cart-btn .badge { display: inline-grid; place-items: center; min-width: 16px; height: 16px; padding: 0 4px; margin-left: 4px; border-radius: 999px; background: var(--primary); color: #fff; font-size: 10px; font-weight: 700; }
  .pgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; padding: 8px 16px 16px; }
  .pcard { display: flex; flex-direction: column; text-align: left; border: 1px solid var(--line); border-radius: 16px; overflow: hidden; background: var(--bg); transition: border-color .15s, transform .15s; }
  .pcard:hover { border-color: var(--primary); transform: translateY(-1px); }
  .pcover { aspect-ratio: 16 / 9; background: linear-gradient(135deg, var(--chip), var(--card)) center / cover no-repeat; display: grid; place-items: center; color: var(--primary); font-weight: 600; font-size: 13px; }
  .pcover[style*="url"] > span { display: none; }
  .pbody { padding: 10px 12px 12px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .pbody .cat { display: flex; gap: 6px; align-items: center; font-size: 11px; font-weight: 600; color: var(--primary); }
  .pbody .t { font-weight: 600; font-size: 15px; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .pbody .s { font-size: 13px; color: var(--muted); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .pfoot { margin-top: auto; padding-top: 6px; display: flex; justify-content: space-between; gap: 8px; align-items: baseline; font-size: 12px; }
  .pfoot .seller { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pfoot b { font-size: 14px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .body .pcover.cover { border-radius: 16px; font-size: 16px; }
  .by-k { font-size: 12px; color: var(--muted); } .by-n { font-weight: 600; font-size: 14px; }
  .buy { margin: 18px 0 8px; padding: 16px; border: 1px solid var(--line); border-radius: 20px; display: flex; flex-direction: column; gap: 12px; }
  .buy-price { font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .buy-price.free { color: #1d8a4e; }
  .buy-note { margin: 0; font-size: 12px; color: var(--muted); line-height: 1.5; }
  .btn.wide { width: 100%; justify-content: center; }
  .buy-acts { display: grid; gap: 8px; }
  .owned { padding: 10px 12px; border-radius: 12px; background: rgb(52 199 89 / 0.12); color: #1d8a4e; font-weight: 600; font-size: 14px; }
  :root[data-theme="dark"] .owned, :root[data-theme="dark"] .buy-price.free { color: #30d158; }
  .tiers { display: grid; gap: 10px; }
  .tier { position: relative; text-align: left; padding: 12px 14px; border: 1px solid var(--line); border-radius: 16px; }
  .tier.on { border-color: var(--primary); background: var(--chip); box-shadow: 0 0 0 1px var(--primary) inset; }
  .tier .rec { position: absolute; top: -9px; right: 12px; padding: 1px 9px; border-radius: 999px; background: var(--primary); color: #fff; font-size: 11px; font-weight: 600; }
  .tier .th { display: flex; align-items: center; gap: 8px; }
  .tier .th b { flex: 1; font-size: 14px; }
  .tier .tp { font-weight: 700; font-variant-numeric: tabular-nums; }
  .tier .dot { width: 14px; height: 14px; border-radius: 999px; border: 2px solid var(--line); flex: none; }
  .tier.on .dot { border-color: var(--primary); box-shadow: inset 0 0 0 3px var(--bg); background: var(--primary); }
  .tier ul { margin: 8px 0 0 22px; padding: 0; list-style: none; font-size: 12px; color: var(--muted); display: grid; gap: 3px; }
  .tier li.no { opacity: .55; text-decoration: line-through; }
  .assure { margin: 0; padding: 10px 0 0; border-top: 1px solid var(--line); list-style: none; display: grid; gap: 6px; font-size: 12px; color: var(--muted); }
  .sec { font-size: 18px; font-weight: 600; margin: 22px 0 10px; letter-spacing: -0.01em; }
  .rel { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; font-size: 14px; }
  .rel li { display: flex; gap: 10px; } .rel li span { color: var(--muted); }
  .shop-msg { padding: 8px 12px; border-radius: 10px; background: var(--chip); font-size: 13px; }
  .shop-msg.bad { background: rgb(255 59 48 / 0.1); color: #d70015; }
  .cartbox, .orderbox { padding: 18px 16px 20px; display: flex; flex-direction: column; gap: 14px; }
  .big-ic { font-size: 40px; }
  .clines { border: 1px solid var(--line); border-radius: 16px; overflow: hidden; }
  .cline { display: flex; align-items: center; gap: 12px; padding: 12px; }
  .cline + .cline { border-top: 1px solid var(--line); }
  .cline.blocked { opacity: .6; }
  .cthumb { width: 84px; aspect-ratio: 16 / 9; flex: none; border-radius: 8px; background: var(--card) center / cover no-repeat; font-size: 10px; color: var(--primary); font-weight: 600; overflow: hidden; }
  .cmid { flex: 1; min-width: 0; }
  .ct { display: block; max-width: 100%; text-align: left; font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ct:hover { color: var(--primary); }
  .cs { font-size: 12px; color: var(--muted); } .cs b { color: var(--primary); font-weight: 600; }
  .cwarn { font-size: 11px; font-weight: 600; color: #b25000; margin-top: 2px; }
  .cp { font-weight: 600; font-size: 14px; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .crm { width: 30px; height: 30px; border-radius: 8px; color: var(--muted); flex: none; }
  .crm:hover { color: #d70015; background: rgb(255 59 48 / 0.08); }
  .csum { padding: 16px; border: 1px solid var(--line); border-radius: 16px; display: flex; flex-direction: column; gap: 12px; }
  .ctot { display: flex; justify-content: space-between; align-items: baseline; } .ctot span { color: var(--muted); font-size: 14px; } .ctot b { font-size: 24px; font-variant-numeric: tabular-nums; }
  .hold { padding: 10px 12px; border-radius: 12px; font-size: 13px; background: rgb(255 149 0 / 0.12); color: #9a5b00; line-height: 1.5; }
  .hold.ok { background: rgb(52 199 89 / 0.12); color: #1d7a45; } .hold.late { background: rgb(255 59 48 / 0.1); color: #c0001a; }
  :root[data-theme="dark"] .hold { color: #ffb340; } :root[data-theme="dark"] .hold.ok { color: #30d158; } :root[data-theme="dark"] .hold.late { color: #ff6961; }
  .paygrid { display: grid; grid-template-columns: 200px 1fr; gap: 14px; align-items: start; }
  @media (max-width: 520px) { .paygrid { grid-template-columns: 1fr; } .qr { margin: 0 auto; } }
  .qr { width: 200px; padding: 8px; border-radius: 14px; border: 1px solid var(--line); background: #fff; text-align: center; }
  .qr img { width: 100%; height: auto; display: block; } .qr p { margin: 4px 0 0; font-size: 10px; color: #6e6e73; }
  .payrows { border: 1px solid var(--line); border-radius: 14px; overflow: hidden; }
  .prow { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; }
  .prow + .prow { border-top: 1px solid var(--line); }
  .prow .pl { display: block; font-size: 11px; color: var(--muted); } .prow .pv { display: block; font-weight: 600; font-size: 14px; word-break: break-all; font-variant-numeric: tabular-nums; }
  .prow .pv small { font-weight: 400; color: var(--muted); font-size: 12px; }
  .prow.strong { background: var(--chip); } .prow.strong .pv { color: var(--primary); font-size: 16px; letter-spacing: 0.08em; font-weight: 700; }
  .copy { flex: none; height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--line); font-size: 12px; font-weight: 500; }
  .copy:hover { color: var(--primary); border-color: var(--primary); }
  .oitems { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .oitems li { display: flex; justify-content: space-between; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
  .oacts { display: flex; justify-content: flex-end; }
  .head.with-act { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .new-btn { font-size: 13px; font-weight: 600; color: #fff; background: var(--primary); padding: 6px 12px; border-radius: 999px; white-space: nowrap; }
  .compose-new { padding: 22px 20px 24px; max-width: 640px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .cn-sub { margin: 6px 0 0; font-size: 13px; color: var(--muted); }
  .cn-field { display: flex; flex-direction: column; gap: 6px; }
  .cn-field > span { font-size: 12px; font-weight: 600; color: var(--muted); }
  .cn-title, .cn-topic, .cn-ideas { width: 100%; font: inherit; color: var(--ink); background: var(--card); border: 1px solid transparent; border-radius: 12px; padding: 10px 12px; outline: none; }
  .cn-title { font-size: 20px; font-weight: 600; letter-spacing: -0.01em; resize: none; overflow: hidden; line-height: 1.3; }
  .cn-ideas { resize: vertical; min-height: 96px; line-height: 1.5; }
  .cn-topic { appearance: none; background-image: linear-gradient(45deg, transparent 50%, var(--muted) 50%), linear-gradient(135deg, var(--muted) 50%, transparent 50%); background-position: calc(100% - 18px) 50%, calc(100% - 13px) 50%; background-size: 5px 5px; background-repeat: no-repeat; padding-right: 34px; }
  .cn-title:focus, .cn-topic:focus, .cn-ideas:focus { border-color: var(--primary); box-shadow: 0 0 0 3px var(--chip); background-color: var(--bg); }
  .cn-acts { display: flex; flex-wrap: wrap; gap: 10px; }
  .cn-acts .btn:disabled { opacity: 0.45; cursor: default; }
  .compose-new .err { font-size: 13px; color: #d70015; }
  .cn-sent { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; border-radius: 12px; background: var(--chip); font-size: 13px; }
  .cn-sent b { color: var(--primary); }
  .compose-new [hidden] { display: none !important; }
  .mgr { padding: 18px 16px 16px; display: flex; flex-direction: column; gap: 12px; transition: opacity .15s; }
  .mgr.loading { opacity: .5; pointer-events: none; }
  .mgr .cm-head { align-items: center; }
  .mgr-all { margin-left: auto; }
  .cm-head .mgr-all { margin-left: auto; }
  .mgr-tabs { align-self: flex-start; flex-wrap: wrap; }
  .mgr-tabs .n { font-size: 11px; font-variant-numeric: tabular-nums; opacity: .7; }
  .mgr-bar { display: flex; gap: 8px; }
  .mgr-search { flex: 1; min-width: 0; font: inherit; font-size: 14px; color: var(--ink); background: var(--card); border: 1px solid transparent; border-radius: 10px; padding: 8px 12px; outline: none; }
  .mgr-search:focus { border-color: var(--primary); background: var(--bg); box-shadow: 0 0 0 3px var(--chip); }
  .mgr-sort { font: inherit; font-size: 13px; color: var(--ink); background: var(--card); border: 0; border-radius: 10px; padding: 0 10px; }
  .mrow { padding: 14px 0 12px; border-top: 1px solid var(--line); }
  .cm-ask { display: block; margin: -4px 0 14px 44px; font-size: 12.5px; font-weight: 600; color: var(--primary); }
  .cm-ask:disabled { color: var(--muted); }
  .mgr-ask { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border-radius: 12px; background: var(--chip); font-size: 13px; }
  .cm-head .btn { margin-left: auto; flex: none; }
  .rd { display: flex; flex-direction: column; gap: 8px; padding: 14px; border: 1px solid var(--line); border-radius: 16px; transition: opacity .2s; }
  .rd.posted { border-color: rgb(52 199 89 / 0.5); } .rd.skipped { opacity: .5; }
  .rd-art { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--muted); min-width: 0; }
  .rd-art .mg-th { width: 44px; }
  .rd-art span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rd .cmt .cc { margin-bottom: 0; font-size: 14px; }
  .rd-label { font-size: 11px; font-weight: 600; color: var(--primary); text-transform: uppercase; letter-spacing: .08em; }
  .rd-in { width: 100%; font: inherit; font-size: 14px; line-height: 1.5; color: var(--ink); background: var(--chip); border: 1px solid transparent; border-radius: 12px; padding: 10px 12px; resize: vertical; outline: none; }
  .rd-in:focus { border-color: var(--primary); background: var(--bg); }
  .rd-in:disabled { background: transparent; border-color: var(--line); color: var(--muted); }
  .rd-acts { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
  .rd-st { margin-right: auto; font-size: 12px; color: var(--muted); }
  .rd.posted .rd-st { color: #1d8a4e; font-weight: 600; }
  :root[data-theme="dark"] .rd.posted .rd-st { color: #30d158; }
  .mgr [hidden] { display: none !important; }
  .mgr-group { flex: none; height: 36px; padding: 0 12px; border-radius: 10px; background: var(--card); font-size: 13px; color: var(--muted); }
  .mgr-group[aria-pressed="true"] { background: var(--chip); color: var(--primary); font-weight: 600; }
  @media (max-width: 480px) { .mgr-group .lbl { display: none; } }
  .mgroup { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 10px 12px; border-radius: 12px; background: var(--card); }
  .mg-th { flex: none; width: 64px; aspect-ratio: 16 / 9; border-radius: 8px; background: var(--chip) center / cover no-repeat; }
  .mgroup { padding: 8px 12px 8px 8px; }
  .mg-t { flex: 1; min-width: 0; text-align: left; font-weight: 600; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mg-t:hover { color: var(--primary); }
  .mg-n { flex: none; font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .mrow.in-group { padding-left: 12px; }
  .mgroup + .mrow { border-top: 0; }
  .cmt + .cmt.mrow { margin-top: 0; }
  .mrow .cc { margin-bottom: 4px; }
  .mrow.dim .cc, .mrow.dim .cn { opacity: .6; }
  .mrow .cb { flex: 1; min-width: 0; }
  .mrow .ch { align-items: center; justify-content: flex-start; flex-wrap: wrap; }
  .mrow .ct { margin-left: auto; }
  .mst { font-size: 10px; font-weight: 600; padding: 1px 7px; border-radius: 999px; }
  .mst.visible { background: rgb(52 199 89 / 0.14); color: #1d8a4e; }
  .mst.hidden { background: var(--card); color: var(--muted); }
  .mst.spam { background: rgb(255 149 0 / 0.16); color: #b25000; }
  :root[data-theme="dark"] .mst.visible { color: #30d158; } :root[data-theme="dark"] .mst.spam { color: #ffb340; }
  .mclamp { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; }
  .mmeta { display: flex; gap: 10px; align-items: baseline; font-size: 12px; color: var(--muted); margin-top: 2px; min-width: 0; }
  .mmeta > span { white-space: nowrap; flex: none; }
  .mwhere { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; color: var(--muted); }
  .mwhere b { font-weight: 500; color: var(--ink); } .mwhere:hover b { color: var(--primary); }
  .macts { flex-wrap: wrap; margin-top: 6px; }
  .macts .ai { color: var(--primary); }
  .macts .warn:hover { color: #b25000; }
  .macts .danger:hover, .macts .danger[data-sure] { color: #d70015; }
  .cn-hint { font-size: 11px; color: var(--muted); margin-top: -2px; }
  .cn-short { min-height: 64px; }
  .cn-money { font-variant-numeric: tabular-nums; font-weight: 600; background-image: none; padding-right: 12px; }
  .cn-prices { display: grid; grid-template-columns: 1fr; gap: 12px; }
  .cn-check { display: flex; gap: 8px; align-items: center; font-size: 13px; cursor: pointer; }
  .cn-check input { width: 16px; height: 16px; accent-color: var(--primary); }
  .row { display: flex; gap: 12px; width: 100%; text-align: left; padding: 12px 16px; border-top: 1px solid var(--line); align-items: flex-start; }
  .row:first-of-type { border-top: 0; }
  .row:hover { background: var(--card); }
  .thumb { width: 112px; height: 76px; border-radius: 10px; background: var(--card) center / cover no-repeat; flex: none; }
  .row .t { font-weight: 600; font-size: 15px; line-height: 1.3; letter-spacing: -0.01em; }
  .row .cat { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-bottom: 4px; font-size: 12px; font-weight: 600; color: var(--primary); }
  .row .cat .series { color: var(--muted); font-weight: 500; }
  .row .cat .chip { font-size: 10.5px; padding: 1px 7px; }
  .row .by { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; color: var(--muted); min-width: 0; white-space: nowrap; }
  .row .by b { color: var(--ink); font-weight: 600; flex: none; }
  .row .by > span:last-child:not(.av) { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  @media (max-width: 480px) { .thumb { width: 84px; height: 60px; } .row { gap: 10px; } }
  .row .av { width: 20px; height: 20px; border-radius: 999px; display: grid; place-items: center; font-size: 10px; font-weight: 600; color: var(--primary); background: var(--chip); flex: none; }
  .row .s { margin-top: 4px; font-size: 13px; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .pager { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; border-top: 1px solid var(--line);
    position: sticky; bottom: 0; z-index: 5; background: color-mix(in srgb, var(--bg) 88%, transparent); -webkit-backdrop-filter: saturate(180%) blur(16px); backdrop-filter: saturate(180%) blur(16px); }
  /* An empty list sits in the middle of the frame. */
  #app > :has(> .empty-state) { display: flex; flex-direction: column; }
  #app > :has(> .empty-state) > .empty-state { flex: 1; justify-content: center; }
  .pager .pg-state { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .pager .btn:disabled { opacity: .35; cursor: default; }
  .row .open { flex: none; color: var(--primary); font-size: 13px; padding: 2px 4px; }

  .skeleton { padding: 16px; }
  .skeleton i { display: block; height: 12px; border-radius: 6px; background: var(--card); margin-bottom: 10px; animation: pulse 1.2s ease-in-out infinite; }
  .skeleton i:first-child { height: 120px; border-radius: 12px; }
  @keyframes pulse { 50% { opacity: .5; } }
  .empty { padding: 20px 16px; color: var(--muted); }
  /* Empty list: the site's EmptyState (drawing, title, description, action). */
  .empty-state { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 36px 24px 40px; }
  .empty-state svg { display: block; width: 136px; height: auto; }
  .empty-state .et { margin-top: 14px; font-size: 16px; font-weight: 600; letter-spacing: -0.01em; color: var(--ink); }
  .empty-state .ed { margin-top: 6px; max-width: 340px; font-size: 14px; line-height: 1.55; color: var(--muted); }
  .empty-state .btn { margin-top: 18px; }
  .fade { animation: fade .25s ease-out; }
  @keyframes fade { from { opacity: 0; transform: translateY(4px); } }
</style>
</head>
<body>
${(['articles', 'search', 'drafts', 'comment'] as const).map(emptyArt).join('')}
<div class="wrap" id="app"><div class="skeleton"><i></i><i style="width:70%"></i><i style="width:45%"></i></div></div>
<script>
(() => {
  const app = document.getElementById('app');
  let nextId = 1;
  const pending = new Map();
  const post = msg => window.parent.postMessage(msg, '*');
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    post({ jsonrpc: '2.0', id, method, params });
  });
  const notify = (method, params) => post({ jsonrpc: '2.0', method, params });

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const safeImg = src => (typeof src === 'string' && /^https:\\/\\//.test(src) ? 'url("' + src.replace(/["\\\\()]/g, encodeURIComponent) + '")' : '');
  const date = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric', year: 'numeric' }); };
  const open = url => request('ui/open-link', { url }).catch(() => window.open(url, '_blank', 'noopener'));

  // One header for every screen: Lenote.dev │ ‹ back (or the slogan) ……… Mở trên Lenote ↗ · Mở rộng ⤢
  // (same places, same order, same style; a screen only leaves out what it doesn't have).
  function brand(opts) {
    opts = opts || {};
    const b = el('div', 'brand');
    const logo = el('span', 'logo');
    const name = el('b'); name.append('Lenote'); name.append(el('span', null, '.dev'));
    b.append(logo, name);
    // The logo stays leftmost, then back (if any), then what this screen is ("Bình luận", "Bài viết của tôi · 2 bài").
    if (opts.back) b.append(Object.assign(el('button', 'nav-back', '‹ ' + opts.back.label), { onclick: opts.back.onclick }));
    if (opts.title) { const t = el('span', 'slogan' + (opts.back ? ' after-back' : ''), opts.title); t.title = opts.title; b.append(t); }
    b.append(el('span', 'grow'));
    const acts = el('span', 'nav-acts');
    if (opts.cart) {
      const c = el('button', 'tool cart-btn'); c.title = 'Giỏ hàng'; c.onclick = opts.cart.onclick;
      c.append('🛒', el('span', 'lbl', ' Giỏ hàng'));
      if (opts.cart.count) c.append(el('span', 'badge', String(opts.cart.count)));
      acts.append(c);
    }
    if (opts.url) {
      const o = el('button', 'tool'); o.title = 'Mở trên Lenote'; o.onclick = () => open(opts.url);
      o.append(el('span', 'lbl', 'Mở trên Lenote '), '↗'); acts.append(o);
    }
    const ex = expandButton(); if (ex) acts.append(ex);
    if (acts.childNodes.length) b.append(acts);
    return b;
  }

  function renderArticle(a, onBack) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Danh sách', onclick: onBack }, url: a.url, title: a.editable ? (a.status === 'Chờ duyệt' ? 'Bài chờ duyệt' : 'Duyệt bản nháp') : a.status ? 'Bài viết của tôi' : 'Bài viết' }));
    const body = el('div', 'body');
    if (a.image) { const c = el('div', 'cover'); c.style.backgroundImage = safeImg(a.image); body.append(c); }
    // Kicker (topic, series, status), display title, dek and byline, as on the article page.
    const kicker = el('div', 'kicker');
    kicker.append(el('span', null, a.topic));
    if (a.series) kicker.append(el('span', null, '· Series: ' + a.series));
    if (a.status) kicker.append(el('span', 'chip status', a.status));
    if (a.locked) kicker.append(el('span', 'chip lock', a.audience));
    body.append(kicker, el('h1', null, a.title));
    if (a.summary) body.append(el('p', 'summary', a.summary));
    const byline = el('div', 'byline');
    const who = el('div');
    const by = el('div', 'who', 'Bài viết của '); by.append(el('b', null, a.author || 'Lenote'));
    who.append(by, el('div', 'meta', [date(a.publishedAt), a.readTime ? a.readTime + ' phút đọc' : ''].filter(Boolean).join(' · ')));
    byline.append(el('span', 'avatar', (a.author || 'L').trim().charAt(0).toUpperCase()), who);
    body.append(byline);
    if (a.tags && a.tags.length) { const t = el('div', 'tags'); a.tags.forEach(x => t.append(el('span', 'tag', '#' + x))); body.append(t); }
    if (a.note) body.append(el('div', 'note', 'Lý do từ chối: ' + a.note));
    if (a.locked) body.append(el('div', 'note', 'Toàn văn dành cho ' + a.audience.replace(/^Dành cho /, '').toLowerCase() + '. Đọc đầy đủ trên Lenote.'));
    const actions = el('div', 'actions');
    const prose = el('div', 'prose');
    const show = html => { prose.innerHTML = html; prose.hidden = false; };
    if (a.editable && a.id) { renderDraftReview(a, onBack, frag, body, prose, show); return; }
    let statsBtn = null;
    let reader = null;
    if (a.analytics && a.id) {
      const stats = el('button', 'btn ghost', 'Phân tích');
      stats.onclick = () => {
        stats.textContent = 'Đang tải…'; stats.disabled = true;
        request('tools/call', { name: 'get_writing_analytics', arguments: { article: a.id } })
          .then(r => { const s = r && r.structuredContent; if (s && s.kind === 'analytics') renderAnalytics(s, () => renderArticle(a, onBack)); else throw 0; })
          .catch(() => { stats.textContent = 'Thử lại'; stats.disabled = false; });
      };
      statsBtn = stats;
    }
    if (!a.locked) {
      // Read the whole article here: the server sends it as finished, escaped HTML (view-markdown.ts).
      reader = el('button', a.editable ? 'btn ghost' : 'btn primary', 'Đọc bài');
      let loaded = a.contentHtml || '';
      reader.onclick = () => {
        if (loaded && !prose.hidden) { prose.hidden = true; reader.textContent = 'Đọc bài'; return; }
        if (loaded) { show(loaded); reader.textContent = 'Thu gọn'; return; }
        reader.textContent = 'Đang tải…'; reader.disabled = true;
        request('tools/call', { name: 'read_article', arguments: a.id ? { id: a.id } : { slug: a.slug } })
          .then(r => {
            const art = r && r.structuredContent && r.structuredContent.article;
            loaded = (art && art.contentHtml) || '<p>Không tải được nội dung bài.</p>';
            show(loaded); reader.textContent = 'Thu gọn';
          })
          .catch(() => { reader.textContent = 'Thử lại'; })
          .finally(() => { reader.disabled = false; });
      };
      actions.append(reader);
    }
    if (statsBtn) actions.append(statsBtn);
    // Comments of a published article the reader can read.
    if (!a.locked && (!a.status || a.status === 'Đã đăng')) {
      const cm = el('button', 'btn ghost', 'Bình luận');
      cm.onclick = () => {
        cm.textContent = 'Đang tải…'; cm.disabled = true;
        request('tools/call', { name: 'list_comments', arguments: { article: a.id || a.slug } })
          .then(r => { const s = r && r.structuredContent; if (s && s.kind === 'comments') renderComments(s, () => renderArticle(a, onBack)); else throw 0; })
          .catch(() => { cm.textContent = 'Thử lại'; cm.disabled = false; });
      };
      actions.append(cm);
    }
    // "Mở trên Lenote" is in the header; a locked article still gets it as its main button.
    if (a.locked) actions.append(Object.assign(el('button', 'btn primary', 'Đọc trên Lenote ↗'), { onclick: () => open(a.url) }));
    prose.hidden = true;
    body.append(actions, prose);
    frag.append(body);
    app.replaceChildren(frag);
    // Opening an article shows its text straight away: as sent with the result, or read from the server.
    if (a.contentHtml && !a.editable) { show(a.contentHtml); actions.firstChild.textContent = 'Thu gọn'; }
    else if (reader && !a.editable) reader.click();
  }

  // ── A draft Claude wrote (create/update_article_draft): read it, then approve, or say what to change ──
  function renderDraftReview(a, onBack, frag, body, prose, show) {
    const pending = a.status === 'Chờ duyệt';
    show(a.contentHtml || '<div class="skeleton"><i></i><i style="width:80%"></i><i style="width:60%"></i></div>');
    if (!a.contentHtml) {
      request('tools/call', { name: 'read_article', arguments: { id: a.id } })
        .then(r => { const art = r && r.structuredContent && r.structuredContent.article; show((art && art.contentHtml) || '<p>Không tải được nội dung bài.</p>'); })
        .catch(() => show('<p>Không tải được nội dung bài.</p>'));
    }
    const bar = el('div', 'review');
    const top = el('div', 'rv-top');
    const what = el('div', 'rv-what');
    // A draft needs no caption: the button and the ask box say what to do. A pending article has no button, so it says why.
    if (pending) what.append(el('b', null, 'Bài đang chờ duyệt'), el('span', null, 'Quản trị viên sẽ duyệt. Vẫn nhờ Claude sửa được.'));
    top.append(what);
    const go = !pending && el('button', 'btn primary', a.publishable ? '✓ Đăng bài' : '✓ Gửi duyệt');
    if (go) top.append(go);
    const ask = el('div', 'rv-ask');
    const ta = el('textarea'); ta.rows = 1; ta.maxLength = 1000; ta.placeholder = 'Cần sửa gì? Nói để Claude sửa…';
    const send = el('button', 'send'); send.innerHTML = SVG_SEND; send.title = 'Gửi cho Claude'; send.setAttribute('aria-label', 'Gửi cho Claude'); send.disabled = true;
    ask.append(ta, send);
    const msg = el('div', 'rv-msg'); msg.hidden = true;
    const float = el('div', 'rv-float');
    const seoBtn = el('button', 'rv-fab');
    const seoDot = el('span', 'dot');
    seoBtn.append(seoDot, 'SEO');
    seoBtn.title = 'Xem bài hiện thế nào trên Google và cần sửa gì';
    seoBtn.onclick = () => renderSeo(a, () => renderArticle(a, onBack));
    // The dot takes the colour of the score, so a glance says whether SEO needs work.
    request('tools/call', { name: 'get_article_seo', arguments: { id: a.id } })
      .then(r => { const g = r && r.structuredContent && r.structuredContent.seo; if (g) seoDot.style.background = SEO_COLOR[g.score.grade]; })
      .catch(() => {});
    const edit = el('button', 'rv-fab');
    edit.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
    edit.append('Sửa');
    edit.title = 'Tự sửa bài ngay tại đây';
    edit.onclick = () => renderSiteEditor(a, back => renderArticle(back, onBack));
    float.append(seoBtn, edit);
    // A draft's button sits beside the ask box; the top row only shows for a pending article and after publishing.
    let row = ask;
    if (go) { row = el('div', 'rv-row'); go.remove(); row.append(ask, go); top.hidden = true; }
    bar.append(float, top, row, msg);
    const say = (t, bad) => { msg.textContent = t; msg.className = 'rv-msg' + (bad ? ' bad' : ''); msg.hidden = false; };
    ta.oninput = () => { send.disabled = !ta.value.trim(); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; };
    const revise = () => {
      const t = ta.value.trim(); if (!t) return;
      send.disabled = true; ta.disabled = true;
      request('ui/message', { role: 'user', content: [{ type: 'text', text: 'Sửa bản nháp "' + a.title + '" (id ' + a.id + '): ' + t + '\\n\\nĐọc bản mới nhất bằng get_my_article, sửa bằng update_article_draft rồi cho tôi xem lại.' }] })
        .then(r => { if (r && r.isError) throw 0; ta.value = ''; say('✓ Đã gửi cho Claude. Bản sửa sẽ hiện ở khung mới bên dưới.'); })
        .catch(() => say('Chưa gửi được. Thử lại, hoặc gõ yêu cầu vào khung chat.', true))
        .finally(() => { ta.disabled = false; send.disabled = !ta.value.trim(); });
    };
    send.onclick = revise;
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); revise(); } };
    if (go) go.onclick = () => {
      go.disabled = true; go.textContent = a.publishable ? 'Đang đăng…' : 'Đang gửi…'; msg.hidden = true;
      request('tools/call', { name: a.publishable ? 'publish_article' : 'submit_article', arguments: { id: a.id } })
        .then(r => {
          if (!r || r.isError) throw new Error(errOf(r));
          const live = '${SITE_URL}/article/' + a.slug;
          row.remove();
          what.replaceChildren(el('b', null, a.publishable ? '✓ Đã đăng bài' : '✓ Đã gửi duyệt'),
            el('span', null, a.publishable ? 'Bài đã lên Lenote, người theo dõi sẽ được báo.' : 'Bạn sẽ nhận thông báo khi bài được duyệt hoặc cần sửa.'));
          bar.classList.add('done');
          top.hidden = false;
          if (a.publishable) top.append(Object.assign(el('button', 'btn ghost', 'Xem bài ↗'), { onclick: () => open(live) }));
          tell('Người dùng đã bấm ' + (a.publishable ? 'Đăng bài' : 'Gửi duyệt') + ' cho "' + a.title + '" (id ' + a.id + ') trong khung xem trước.' + (a.publishable ? ' Bài đã lên: ' + live : ''));
        })
        .catch(e => { go.disabled = false; go.textContent = a.publishable ? '✓ Đăng bài' : '✓ Gửi duyệt'; say(e.message || 'Không thực hiện được, thử lại.', true); });
    };
    body.append(prose);
    frag.append(body, bar);
    app.replaceChildren(frag);
  }

  // ── SEO of one of the reader's own articles: score, Google and share previews, what to fix ──
  const SEO_COLOR = { good: '#1a9d48', fair: '#e08a00', poor: '#d70015' };
  const SEO_GRADE = { good: 'Tốt', fair: 'Tạm được', poor: 'Cần cải thiện' };
  function renderSeo(a, back) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: { label: 'Xem bài', onclick: back }, url: a.url, title: 'SEO' }));
    const body = el('div', 'body');
    body.append(Object.assign(el('div', 'skeleton'), { innerHTML: '<i></i><i style="width:70%"></i><i style="width:45%"></i>' }));
    frag.append(body);
    app.replaceChildren(frag);

    request('tools/call', { name: 'get_article_seo', arguments: { id: a.id } }).then(r => {
      const g = r && !r.isError && r.structuredContent && r.structuredContent.seo;
      if (!g) throw 0;
      const box = el('div', 'seo');

      const score = el('div', 'score');
      const ring = el('div', 'ring ' + g.score.grade); ring.style.setProperty('--p', g.score.score);
      ring.append(el('b', null, String(g.score.score)));
      const sum = el('div');
      sum.append(el('b', null, 'SEO: ' + SEO_GRADE[g.score.grade]));
      sum.append(el('p', null, g.issues.length ? g.issues.length + ' điểm nên sửa' : 'Các mục cơ bản đều ổn.'));
      if (!g.keyword) sum.append(el('p', null, 'Chưa đặt từ khoá chính: điểm tối đa là 60. Đặt trên web ở tab SEO của trình soạn bài.'));
      score.append(ring, sum);
      box.append(score);

      const sec = (title, node) => { const w = el('section'); w.append(el('h3', null, title), node); box.append(w); };
      const host = (() => { try { const u = new URL(g.url); return u.host + u.pathname.split('/').filter(Boolean).map(x => ' › ' + x).join(''); } catch (e) { return g.url; } })();
      const google = el('div', 'google');
      google.append(el('div', 'site', host), el('div', 't', g.title), el('div', 'd', g.description || 'Chưa có mô tả: Google sẽ tự lấy một đoạn trong bài.'));
      sec('Trên Google', google);

      // Each network lays the same title, description and image out its own way: switch between them.
      const domain = (() => { try { return new URL(g.url).host; } catch (e) { return ''; } })();
      const cardImg = () => {
        const img = el('div', 'img');
        if (g.image) img.style.backgroundImage = safeImg(g.image); else { img.classList.add('none'); img.textContent = 'Chưa có ảnh: Lenote tạo ảnh tự động'; }
        return img;
      };
      const NETWORKS = {
        facebook: { label: 'Facebook', card: () => {
          const c = el('div', 'share fb'); const m = el('div', 'meta');
          m.append(el('small', null, domain.toUpperCase()), el('b', null, g.title), el('span', null, g.description));
          c.append(cardImg(), m); return c;
        } },
        zalo: { label: 'Zalo', card: () => {
          const c = el('div', 'share zalo'); const m = el('div', 'meta');
          m.append(el('b', null, g.title), el('span', null, g.description), el('small', null, domain));
          c.append(cardImg(), m); return c;
        } },
        x: { label: 'X', card: () => {
          const c = el('div', 'share x'); const img = cardImg();
          img.append(el('span', 'over', g.title));
          c.append(img, el('small', null, 'Từ ' + domain)); return c;
        } },
      };
      const shareBox = el('div', 'share-box');
      const tabs = el('div', 'seg');
      const stage = el('div');
      const pick = key => {
        [...tabs.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === key)));
        stage.replaceChildren(NETWORKS[key].card());
      };
      Object.keys(NETWORKS).forEach(k => { const b = el('button', null, NETWORKS[k].label); b.dataset.k = k; b.onclick = () => pick(k); tabs.append(b); });
      shareBox.append(tabs, stage);
      pick('facebook');
      sec('Khi chia sẻ', shareBox);

      if (g.issues.length) {
        const ul = el('ul');
        g.issues.forEach(i => { const li = el('li'); li.append(el('span', 'lv ' + i.level, i.level === 'error' ? 'Cần sửa' : 'Nên sửa'), el('span', null, i.text)); ul.append(li); });
        sec('Cần làm', ul);
      }
      if (g.keyword) {
        const ul = el('ul');
        g.keyword.checks.forEach(c => { const li = el('li'); li.append(el('span', 'lv ' + (c.ok ? 'ok' : 'warn'), c.ok ? 'Đạt' : 'Chưa'), el('span', null, c.label + (c.ok ? '' : ': ' + c.hint))); ul.append(li); });
        sec('Từ khoá chính: "' + g.keyword.phrase + '"', ul);
      }

      if (g.issues.length && a.editable) {
        const fix = el('button', 'btn primary fix', 'Nhờ Claude sửa SEO');
        const note = el('div', 'note'); note.hidden = true;
        fix.onclick = () => {
          fix.disabled = true;
          const how = g.canEdit
            ? 'Sửa nội dung bằng update_article_draft, phần title/description/ảnh chia sẻ bằng update_article_seo.'
            : 'Sửa bằng update_article_draft (tiêu đề, summary, nội dung, thẻ).';
          request('ui/message', { role: 'user', content: [{ type: 'text', text: 'Sửa SEO cho bài "' + a.title + '" (id ' + a.id + '):\\n' + g.issues.map(i => '- ' + i.text).join('\\n') + '\\n\\nĐọc bản mới nhất bằng get_my_article. ' + how + ' Giữ ý và giọng văn của bài, rồi cho tôi xem lại.' }] })
            .then(res => { if (res && res.isError) throw 0; note.textContent = '✓ Đã gửi cho Claude. Bản sửa sẽ hiện ở khung mới bên dưới.'; note.hidden = false; })
            .catch(() => { fix.disabled = false; note.textContent = 'Chưa gửi được. Thử lại, hoặc gõ yêu cầu vào khung chat.'; note.hidden = false; });
        };
        box.append(fix, note);
      }

      body.replaceChildren(box);
    }).catch(() => body.replaceChildren(el('div', 'note', 'Không tải được phần SEO của bài này.')));
  }

  // Lenote's own editor (the one on /write), framed here: open_editor gives a link with a
  // short-lived token. Where it can't open (no write access, the preview's file drafts, a host
  // that won't frame it), the simple editor below takes over.
  let editorFrame = null;
  function renderSiteEditor(a, back) {
    request('tools/call', { name: 'open_editor', arguments: { id: a.id } })
      .then(r => {
        const url = r && !r.isError && r.structuredContent && r.structuredContent.url;
        if (!url) throw new Error('no url');
        const frag = el('div', 'fade');
        // Navigation lives up here, in the view's own bar; the editor's header has the tabs and save.
        const bar = brand({ back: { label: 'Xem bài', onclick: () => { editorFrame = null; back(a); } }, url: a.url, title: 'Sửa bài' });
        frag.append(bar);
        const f = el('iframe', 'site-editor');
        f.title = 'Trình soạn Lenote';
        f.setAttribute('allow', 'clipboard-write');
        f.src = url;
        // A host whose policy won't frame Lenote shows a "blocked" page instead: the editor announces
        // itself when it starts, so silence (or a CSP report) means falling back to the simple editor.
        let ready = false;
        const giveUp = () => {
          if (ready || !editorFrame || editorFrame.frame !== f) return;
          editorFrame = null;
          document.removeEventListener('securitypolicyviolation', onCsp);
          renderEditor(a, back, 'Khung này không mở được trình soạn Lenote, dùng trình soạn gọn bên dưới hoặc mở trong tab mới.');
        };
        const onCsp = e => { if (e.violatedDirective && e.violatedDirective.indexOf('frame-src') === 0) giveUp(); };
        document.addEventListener('securitypolicyviolation', onCsp);
        editorFrame = { win: f.contentWindow, frame: f, a: a, ready: () => { ready = true; document.removeEventListener('securitypolicyviolation', onCsp); } };
        frag.append(f);
        app.replaceChildren(frag);
        editorFrame.win = f.contentWindow;
        setTimeout(giveUp, 20000); // generous: a cold start (or dev compile) is slow
        if (canExpand() && document.documentElement.dataset.mode !== 'fullscreen') ex && ex.click();
      })
      .catch(() => renderEditor(a, back));
  }
  window.addEventListener('message', e => {
    if (!editorFrame || !editorFrame.win || e.source !== editorFrame.win) return;
    const m = e.data;
    if (!m || m.source !== 'lenote-editor') return;
    if (m.type === 'ready') editorFrame.ready();
    if (m.type === 'saved') {
      const names = { title: 'tiêu đề', slug: 'slug', summary: 'tóm tắt', overview: 'tổng quan', objectives: 'mục tiêu', content: 'nội dung', seoTitle: 'tiêu đề SEO', seoDescription: 'mô tả SEO', canonicalUrl: 'canonical', ogImage: 'ảnh chia sẻ' };
      const what = (m.changed || []).map(k => names[k] || k).join(', ');
      request('ui/update-model-context', { content: [{ type: 'text', text: 'Người dùng vừa tự sửa bản nháp "' + (m.title || editorFrame.a.title) + '" (id: ' + editorFrame.a.id + ') trong trình soạn Lenote, đã lưu: ' + what + '. Trước khi sửa tiếp, gọi get_my_article để đọc bản mới nhất.' }] }).catch(() => {});
    }
  });

  // Edit one of your own drafts right here: title, summary and Markdown, with a live preview beside it
  // on a wide frame. Saving calls update_article_draft, then tells Claude what changed.
  function renderEditor(a, back, notice) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: { label: 'Xem bài', onclick: () => back(a) }, url: a.url, title: 'Sửa bài' }));
    const box = el('div', 'editor');
    if (notice) { const n = el('div', 'note', notice + ' '); n.style.margin = '12px 16px 0'; frag.append(n); }
    frag.append(box);
    app.replaceChildren(frag);
    box.append(Object.assign(el('div', 'skeleton'), { innerHTML: '<i style="height:12px"></i><i style="width:70%"></i>' }));

    const load = a.markdown != null ? Promise.resolve(a)
      : request('tools/call', { name: 'read_article', arguments: { id: a.id } }).then(r => (r && r.structuredContent && r.structuredContent.article) || a);
    load.then(full => {
      if (full.markdown == null) { box.replaceChildren(el('div', 'note', 'Bài này không sửa được ở đây (cần quyền viết bài, và bài chưa được duyệt).')); return; }
      const saved = { title: full.title || '', summary: full.summary || '', content: full.markdown };
      const field = (label, node) => { const w = el('div'); w.append(el('label', null, label), node); return w; };
      const title = Object.assign(el('input', 'title-in'), { value: saved.title, maxLength: 200 });
      const summary = Object.assign(el('textarea', 'summary-in'), { value: saved.summary, rows: 2, maxLength: 500 });
      const md = Object.assign(el('textarea', 'md-in'), { value: saved.content, spellcheck: false });
      const live = el('div', 'live prose');
      const split = el('div', 'split'); split.dataset.tab = 'write'; split.append(md, live);
      const tabs = el('div', 'tabs');
      const tab = (v, label) => { const b = el('button', null, label); b.setAttribute('aria-pressed', String(v === 'write')); b.onclick = () => { split.dataset.tab = v; for (const x of tabs.children) x.setAttribute('aria-pressed', String(x === b)); if (v === 'preview') refresh(); }; return b; };
      tabs.append(tab('write', 'Soạn'), tab('preview', 'Xem trước'));
      const state = el('span', 'state', 'Chưa có thay đổi');
      const undo = el('button', 'btn ghost', 'Bỏ thay đổi');
      const save = el('button', 'btn primary', 'Lưu');
      const bar = el('div', 'bar'); bar.append(state, undo, save);
      box.replaceChildren(field('Tiêu đề', title), field('Tóm tắt', summary), tabs, split, bar);

      const changes = () => {
        const c = {};
        if (title.value.trim() !== saved.title) c.title = title.value.trim();
        if (summary.value.trim() !== saved.summary) c.summary = summary.value.trim();
        if (md.value !== saved.content) c.content = md.value;
        return c;
      };
      const sync = () => { const n = Object.keys(changes()).length; save.disabled = !n; undo.disabled = !n; if (n) { state.className = 'state'; state.textContent = 'Có thay đổi chưa lưu'; } };
      let timer = 0, lastMd = null;
      const refresh = () => {
        if (md.value === lastMd) return;
        lastMd = md.value;
        request('tools/call', { name: 'preview_markdown', arguments: { markdown: md.value } })
          .then(r => { live.innerHTML = (r && r.structuredContent && r.structuredContent.html) || ''; })
          .catch(() => {});
      };
      const layout = () => frag.classList.toggle('wide', frag.clientWidth >= 860);
      new ResizeObserver(layout).observe(frag); layout();
      [title, summary, md].forEach(n => n.addEventListener('input', () => { sync(); clearTimeout(timer); timer = setTimeout(refresh, 450); }));
      undo.onclick = () => { title.value = saved.title; summary.value = saved.summary; md.value = saved.content; sync(); state.textContent = 'Đã bỏ thay đổi'; refresh(); };
      save.onclick = () => {
        const c = changes();
        if (!Object.keys(c).length) return;
        save.disabled = true; state.className = 'state'; state.textContent = 'Đang lưu…';
        request('tools/call', { name: 'update_article_draft', arguments: Object.assign({ id: a.id }, c) })
          .then(r => {
            if (r && r.isError) throw { message: (r.content || []).map(x => x.text).join(' ') };
            Object.assign(saved, { title: title.value.trim(), summary: summary.value.trim(), content: md.value });
            const art = r && r.structuredContent && r.structuredContent.article;
            if (art) Object.assign(a, art, { markdown: saved.content, contentHtml: null });
            sync();
            state.textContent = 'Đã lưu lúc ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
            const what = [c.title != null ? 'tiêu đề' : '', c.summary != null ? 'tóm tắt' : '', c.content != null ? 'nội dung' : ''].filter(Boolean).join(', ');
            request('ui/update-model-context', { content: [{ type: 'text', text: 'Người dùng vừa tự sửa bản nháp "' + saved.title + '" (id: ' + a.id + ') trong khung soạn thảo Lenote, đã lưu: ' + what + '. Trước khi sửa tiếp, gọi get_my_article để đọc bản mới nhất.' }] }).catch(() => {});
          })
          .catch(err => { save.disabled = false; state.className = 'state err'; state.textContent = 'Chưa lưu được: ' + ((err && err.message) || 'lỗi không rõ'); });
      };
      box.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save.click(); } });
      sync(); refresh();
    }).catch(() => box.replaceChildren(el('div', 'note', 'Không tải được bản nháp.')));
  }

  // Links in an article open through the host, never inside this frame.
  app.addEventListener('click', e => {
    const link = e.target.closest && e.target.closest('.prose a[href]');
    if (!link) return;
    e.preventDefault();
    open(link.href);
  });

  function emptyState(art, title, desc, action) {
    const box = el('div', 'empty-state fade');
    const t = document.getElementById('art-' + art);
    if (t) box.append(t.content.cloneNode(true));
    box.append(el('div', 'et', title));
    if (desc) box.append(el('div', 'ed', desc));
    if (action) box.append(Object.assign(el('button', 'btn ' + (action.onclick ? 'primary' : 'ghost'), action.label), { onclick: action.onclick || (() => open(action.url)) }));
    return box;
  }

  function renderList(v) {
    const frag = el('div', 'fade');
    // Where the same list lives on the site: the search page for a query, the writer's page for their own.
    const siteList = v.heading ? '${SITE_URL}/me' : v.query ? '${SITE_URL}/search?q=' + encodeURIComponent(v.query) : '${SITE_URL}/explore';
    const p = v.paging;
    const count = p ? p.total : v.articles.length;
    const title = v.heading ? v.heading + (count ? ' · ' + count + ' bài' : '') : v.query ? 'Tìm “' + v.query + '”' + (count ? ' · ' + count + ' bài' : '') : (p ? 'Bài viết' : 'Bài mới nhất') + (count ? ' · ' + count + ' bài' : '');
    frag.append(brand({ url: siteList, title }));
    if (!v.articles.length) {
      // Same wording and drawings as the site's empty states.
      frag.append(v.heading
        ? emptyState('drafts', 'Bạn chưa có bài viết nào', 'Nhờ Claude viết bản nháp ngay tại đây, hoặc bắt đầu viết trên Lenote.', { label: 'Viết bài trên Lenote ↗', url: '${SITE_URL}/write' })
        : v.query
          ? emptyState('search', 'Không tìm thấy kết quả', 'Không có bài nào cho “' + v.query + '”. Thử từ khoá khác hoặc kiểm tra lại chính tả.', { label: 'Tìm trên Lenote ↗', url: siteList })
          : emptyState('articles', 'Chưa có bài viết nào', 'Nội dung đang được chuẩn bị. Quay lại sau nhé.', { label: 'Khám phá Lenote ↗', url: siteList }));
      app.replaceChildren(frag); return;
    }
    v.articles.forEach(a => {
      const row = el('button', 'row');
      const th = el('span', 'thumb'); if (a.image) th.style.backgroundImage = safeImg(a.image);
      const txt = el('span'); txt.style.flex = '1'; txt.style.minWidth = '0';
      // Category above the title, author below, as in Lenote's own lists.
      const cat = el('div', 'cat');
      if (a.topic) cat.append(el('span', null, a.topic));
      if (a.series) cat.append(el('span', 'series', 'Series: ' + a.series));
      if (a.status) cat.append(el('span', 'chip status', a.status));
      if (a.locked) cat.append(el('span', 'chip lock', a.audience));
      txt.append(cat, el('div', 't', a.title));
      if (a.summary) txt.append(el('div', 's', a.summary));
      const by = el('div', 'by');
      by.append(el('span', 'av', (a.author || 'L').trim().charAt(0).toUpperCase()), el('b', null, a.author || 'Lenote'));
      const when = [date(a.publishedAt), a.readTime ? a.readTime + ' phút đọc' : ''].filter(Boolean).join(' · ');
      if (when) by.append(el('span', null, '· ' + when));
      txt.append(by);
      const go = el('span', 'open', '↗'); go.title = 'Mở trên Lenote';
      go.onclick = e => { e.stopPropagation(); open(a.url); };
      row.append(th, txt, go);
      // Preview in place: ask the server for the article, keep the list to come back to.
      row.onclick = () => {
        app.replaceChildren(Object.assign(el('div', 'skeleton'), { innerHTML: '<i></i><i style="width:70%"></i><i style="width:45%"></i>' }));
        request('tools/call', a.id ? { name: 'get_my_article', arguments: { id: a.id } } : { name: 'get_article', arguments: { slug: a.slug } })
          .then(r => { const s = r && r.structuredContent; s && s.kind === 'article' ? renderArticle(s.article, () => renderList(v)) : renderArticle(a, () => renderList(v)); })
          .catch(() => renderArticle(a, () => renderList(v)));
      };
      frag.append(row);
    });
    if (p && p.pages > 1) frag.append(pager(v));
    app.replaceChildren(frag);
  }

  // ‹ Trước · Trang 2 / 5 · Sau ›: asks the same tool for another page and shows it in place.
  function pager(v) {
    const p = v.paging;
    const bar = el('div', 'pager');
    const go = page => {
      bar.querySelectorAll('button').forEach(b => { b.disabled = true; });
      bar.querySelector('.pg-state').textContent = 'Đang tải…';
      request('tools/call', { name: p.tool, arguments: Object.assign({}, p.args, { page }) })
        .then(r => { const s = r && r.structuredContent; if (s && s.kind === 'articles') { renderList(s); if (app.firstChild) app.firstChild.scrollTop = 0; } else throw 0; })
        .catch(() => { bar.querySelector('.pg-state').textContent = 'Không tải được, thử lại'; bar.querySelectorAll('button').forEach(b => { b.disabled = false; }); });
    };
    const prev = Object.assign(el('button', 'btn ghost sm', '‹ Trước'), { disabled: p.page <= 1, onclick: () => go(p.page - 1) });
    const next = Object.assign(el('button', 'btn ghost sm', 'Sau ›'), { disabled: p.page >= p.pages, onclick: () => go(p.page + 1) });
    bar.append(prev, el('span', 'pg-state', 'Trang ' + p.page + ' / ' + p.pages), next);
    return bar;
  }


  // ── Analytics (get_writing_analytics), drawn like the site's /analytics page ──
  const ICON = {
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    plus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    book: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
    star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  };
  const icon = k => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[k] + '</svg>';
  const num = n => Number(n || 0).toLocaleString('vi-VN');
  const pct = x => Math.round(x * 100) + '%';

  function tile(label, value, ic, sub) {
    const t = el('div', 'tile');
    const l = el('div', 'tl'); l.innerHTML = icon(ic); l.append(label);
    t.append(l, el('div', 'tv', value));
    if (sub != null) { const s = el('div', 'ts'); if (typeof sub === 'string') s.textContent = sub; else s.append(sub); t.append(s); }
    return t;
  }
  function delta(now, before) {
    if (!before) return now > 0 ? 'Kỳ trước chưa có lượt nào' : 'Chưa có lượt xem';
    const c = (now - before) / before, up = c >= 0;
    const s = el('span'); s.append(el('span', up ? 'up' : 'down', (up ? '↗ +' : '↘ −') + Math.abs(Math.round(c * 100)) + '%'), ' so với kỳ trước');
    return s;
  }
  function chart(daily) {
    const max = Math.max(0, ...daily.map(d => d.views));
    if (!max) return el('div', 'chart-empty', 'Chưa có lượt xem nào trong khoảng này.');
    const top = Math.max(4, Math.ceil(max / 4) * 4), ticks = [top, top / 2, 0], every = Math.ceil(daily.length / 6);
    const wrap = el('div');
    const c = el('div', 'chart');
    const ax = el('div', 'ax'), plot = el('div', 'plot'), ol = el('ol');
    ticks.forEach(t => { const s = el('span', null, num(t)); s.style.bottom = (t / top * 100) + '%'; ax.append(s); const g = el('div', 'grid'); g.style.bottom = (t / top * 100) + '%'; plot.append(g); });
    daily.forEach((d, i) => {
      const li = el('li', i < daily.length * 0.2 ? 'l' : i > daily.length * 0.8 ? 'r' : null);
      li.tabIndex = 0; li.setAttribute('aria-label', d.label + ': ' + num(d.views) + ' lượt xem, ' + num(d.visitors) + ' người đọc');
      const bar = el('span', 'bar'); bar.style.height = d.views ? 'max(2px, ' + (d.views / top * 100) + '%)' : '0';
      const tip = el('span', 'tip'); tip.append(el('b', null, d.label), el('span', null, num(d.views) + ' lượt xem · ' + num(d.visitors) + ' người'));
      li.append(bar, tip); ol.append(li);
    });
    plot.append(ol); c.append(ax, plot);
    const x = el('div', 'chart-x'); daily.forEach((d, i) => x.append(el('span', null, i % every === 0 ? d.label : '')));
    wrap.append(c, x);
    return wrap;
  }
  function shareList(rows, empty) {
    const total = rows.reduce((n, r) => n + r.value, 0);
    if (!total) return el('p', 'an-sub', empty);
    const ul = el('ul', 'share');
    rows.forEach(r => {
      const li = el('li'), bar = el('span', 'sb'), fill = el('i');
      fill.style.width = pct(r.value / total); bar.append(fill);
      li.append(el('span', 'sl', r.label), bar, el('span', 'sp', pct(r.value / total))); ul.append(li);
    });
    return ul;
  }

  function renderAnalytics(v, onBack) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Xem bài', onclick: onBack }, url: v.url, title: 'Phân tích · ' + v.days + ' ngày' }));
    const box = el('div', 'an');
    const go = (days, article) => {
      box.classList.add('an-loading');
      request('tools/call', { name: 'get_writing_analytics', arguments: Object.assign({ days }, article ? { article } : {}) })
        .then(r => { const s = r && r.structuredContent; if (s && s.kind === 'analytics') { renderAnalytics(s, article ? (onBack || (() => go(days))) : null); if (app.firstChild) app.firstChild.scrollTop = 0; } else throw 0; })
        .catch(() => box.classList.remove('an-loading'));
    };
    const f = v.focus;

    // Title and range switch
    const head = el('div', 'an-head'), left = el('div');
    if (f) {
      left.append(Object.assign(el('button', 'an-link', '‹ Tất cả bài viết'), { onclick: () => go(v.days) }));
      left.append(el('h1', 'an-title', f.title));
      left.append(Object.assign(el('button', 'an-link muted', 'Xem bài viết →'), { onclick: () => open('${SITE_URL}/article/' + f.slug) }));
    } else {
      left.append(el('div', 'an-eyebrow', 'Người viết'), el('h1', 'an-title', 'Hiệu suất bài viết'),
        el('div', 'an-sub', 'Lượt xem, người đọc và tương tác trên ' + num(v.articles.length) + ' bài đã đăng của bạn.'));
    }
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Khoảng thời gian');
    [7, 30, 90].forEach(d => { const b = el('button', null, d + ' ngày'); b.setAttribute('aria-pressed', String(d === v.days)); b.onclick = () => d !== v.days && go(d, f && f.id); seg.append(b); });
    head.append(left, seg); box.append(head);

    if (!f && !v.articles.length) {
      box.append(emptyState('articles', 'Chưa có bài nào để phân tích', 'Khi bài viết đầu tiên được đăng, lượt xem và tương tác của nó sẽ hiện ở đây.', { label: 'Viết bài mới ↗', url: '${SITE_URL}/write' }));
      frag.append(box); app.replaceChildren(frag); return;
    }

    // Tiles
    const t = v.totals, tiles = el('div', 'tiles');
    tiles.append(
      tile('Lượt xem', num(t.views), 'eye', delta(t.views, t.previousViews)),
      tile('Người đọc', num(t.visitors), 'users', 'Đếm theo trình duyệt'),
      tile('Đăng ký mới', num(t.signups), 'plus', t.visitors > 0 ? pct(t.signups / t.visitors) + ' người đọc tạo tài khoản' : 'Từ người đọc chưa có tài khoản'),
      tile('Lượt thích', num(t.likes), 'heart', num(t.bookmarks) + ' lượt lưu'),
      tile('Bình luận', num(t.comments), 'chat', 'Trong ' + v.days + ' ngày'));
    box.append(tiles);
    if (f) {
      const ft = el('div', 'tiles'), d = f.publishedAt ? new Date(f.publishedAt) : null;
      ft.append(
        tile('Tổng lượt xem', num(f.totalViews), 'eye', 'Từ khi đăng'),
        tile('Đọc hết bài', f.completion == null ? '—' : pct(f.completion), 'book', num(f.readers) + ' người đã mở khi đăng nhập'),
        tile('Đánh giá', f.rating == null ? '—' : f.rating.toFixed(1), 'star', num(f.ratingCount) + ' lượt đánh giá'),
        tile('Đăng ngày', d ? d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '—', 'cal', d ? String(d.getFullYear()) : null));
      box.append(ft);
    }

    // Daily views
    const daily = el('section', 'panel'); daily.append(el('h2', null, 'Lượt xem theo ngày'), chart(v.daily)); box.append(daily);

    // Per article
    if (!f) {
      const sec = el('section', 'panel');
      const h = el('h2'); h.style.display = 'flex'; h.style.justifyContent = 'space-between'; h.style.alignItems = 'baseline'; h.style.gap = '12px';
      h.append('Từng bài viết', el('span', 'an-sub', 'Theo lượt xem ' + v.days + ' ngày'));
      sec.append(h);
      const rows = el('div', 'arows'), maxV = Math.max(1, ...v.articles.map(a => a.views));
      v.articles.forEach(a => {
        const b = el('button', 'arow'), c = el('div', 'ac');
        c.append(el('div', 'at', (a.pinned ? '📌 ' : '') + a.topic), el('div', 'an2', a.title));
        const m = el('div', 'meter'), i = el('i'); i.style.width = pct(a.views / maxV); m.append(i); c.append(m);
        const n = el('div', 'nums');
        n.append(el('span', null, num(a.views) + ' lượt xem'));
        if (a.signups) n.append(el('span', null, num(a.signups) + ' đăng ký'));
        n.append(el('span', null, num(a.likes) + ' thích'), el('span', null, num(a.comments) + ' bình luận'));
        if (a.completion != null) n.append(el('span', null, pct(a.completion) + ' đọc hết'));
        c.append(n);
        b.append(c, el('span', 'chev', '›'));
        b.onclick = () => go(v.days, a.id);
        rows.append(b);
      });
      sec.append(rows); box.append(sec);
    }

    // Sources and devices
    const two = el('div', 'two'), src = el('section', 'panel'), dev = el('section', 'panel');
    src.append(el('h2', null, 'Nguồn truy cập'), shareList(v.referrers.map(r => ({ label: r.label, value: r.visits })), 'Chưa có lượt nào đến từ trang khác hay từ link gắn nguồn.'));
    dev.append(el('h2', null, 'Thiết bị'), shareList(v.devices.map(d => ({ label: d.label, value: d.views })), 'Chưa có dữ liệu.'));
    two.append(src, dev); box.append(two);

    frag.append(box);
    app.replaceChildren(frag);
  }


  // ── Comments (list_comments / post_comment), drawn like the site's ArticleComments ──
  const SVG_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>';
  const SVG_SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>';
  const initial = n => (n || '?').trim().charAt(0).toUpperCase();
  const timeAgo = iso => { const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000); return m < 1 ? 'Vừa xong' : m < 60 ? m + ' phút trước' : m < 1440 ? Math.floor(m / 60) + ' giờ trước' : Math.floor(m / 1440) + ' ngày trước'; };

  function composer(v, opts, after) {
    const wrap = el('div', 'compose' + (opts.reply ? ' reply' : ''));
    const av = el('span', 'cav' + (opts.reply ? ' sm' : ''), initial(v.me));
    const box = el('div', 'box');
    const ta = el('textarea'); ta.placeholder = opts.placeholder; ta.maxLength = 1000;
    const send = el('button', 'send'); send.innerHTML = SVG_SEND; send.title = 'Gửi'; send.setAttribute('aria-label', 'Gửi'); send.disabled = true;
    const err = el('div', 'err'); err.hidden = true;
    ta.oninput = () => { send.disabled = !ta.value.trim(); };
    const submit = () => {
      if (!ta.value.trim()) return;
      send.disabled = true; ta.disabled = true; err.hidden = true;
      request('tools/call', { name: 'post_comment', arguments: Object.assign({ article: v.article.id, content: ta.value }, opts.replyTo ? { reply_to: opts.replyTo } : {}) })
        .then(r => {
          if (r && r.isError) throw new Error((r.content && r.content[0] && r.content[0].text) || 'Không gửi được.');
          const s = r && r.structuredContent; if (!s || s.kind !== 'comments') throw new Error('Không gửi được.');
          after(s);
          request('ui/update-model-context', { content: [{ type: 'text', text: 'Người dùng vừa ' + (opts.replyTo ? 'trả lời một bình luận' : 'bình luận') + ' trong bài "' + v.article.title + '" trên Lenote: "' + ta.value.slice(0, 200) + '".' }] }).catch(() => {});
        })
        .catch(e => { err.textContent = (e && e.message) || 'Không gửi được, thử lại.'; err.hidden = false; send.disabled = false; ta.disabled = false; });
    };
    send.onclick = submit;
    ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } };
    box.append(ta, send, err);
    wrap.append(av, box);
    if (opts.focus) setTimeout(() => ta.focus(), 0);
    return wrap;
  }

  function commentNode(v, c, top, rerender, state, threadId) {
    const row = el('div', 'cmt');
    row.append(el('span', 'cav' + (top ? '' : ' sm'), initial(c.author)));
    const b = el('div', 'cb'), h = el('div', 'ch'), n = el('span', 'cn', c.author);
    if (c.mine) n.append(el('span', 'you', 'Bạn'));
    h.append(n, el('span', 'ct', timeAgo(c.createdAt)));
    const cc = el('p', 'cc');
    const m = /^(@\S+(?:\s\S+)?)\s([\s\S]*)$/.exec(c.content);
    if (!top && m && c.content.startsWith('@')) { cc.append(el('span', 'at', m[1]), ' ' + m[2]); } else cc.textContent = c.content;
    b.append(h);
    if (c.content) b.append(cc);
    if (c.images && c.images.length) { const g = el('div', 'cimg'); c.images.forEach(u => { const i = el('img'); i.src = u; i.alt = ''; i.loading = 'lazy'; g.append(i); }); b.append(g); }
    const acts = el('div', 'ca');
    acts.append(el('span', null, '👍 ' + (c.likes || '')));
    if (v.canPost) acts.append(Object.assign(el('button', null, '↩ Trả lời'), { onclick: () => { state.replyTo = { thread: threadId, id: c.id, name: c.author }; rerender(); } }));
    // Ask Claude, in the chat, to draft the reply: it shows the draft and posts only once the user agrees.
    if (v.canPost && !c.mine && c.content) {
      const ai = el('button', 'ai', '✨ Nhờ Claude trả lời');
      ai.onclick = () => {
        ai.disabled = true;
        const text = askReplies([{ id: c.id, author: c.author, content: c.content, title: v.article.title }]);
        request('ui/message', { role: 'user', content: [{ type: 'text', text }] })
          .then(r => { if (r && r.isError) throw 0; ai.textContent = '✓ Đã nhờ Claude, xem bên dưới'; })
          .catch(() => { ai.disabled = false; ai.textContent = 'Chưa gửi được, thử lại'; });
      };
      acts.append(ai);
    }
    b.append(acts);
    row.append(b);
    return row;
  }

  function renderComments(v, onBack) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Xem bài', onclick: onBack }, url: v.article.url, title: 'Bình luận · ' + v.total }));
    const box = el('div', 'cm');
    const state = { replyTo: null, open: new Set() };
    const done = s => { renderCommentsInto(s); };
    const renderCommentsInto = data => { v = data; draw(); };

    const draw = () => {
      box.replaceChildren();
      const head = el('div', 'cm-head'), ic = el('span', 'ic'); ic.innerHTML = SVG_CHAT;
      const t = el('div'); t.append(el('h2', null, 'Bình luận'), el('p', null, v.total + ' bình luận · ' + v.article.title));
      head.append(ic, t);
      if (v.canModerate) head.append(Object.assign(el('button', 'tool mgr-all', 'Quản lý'), { onclick: () => openManage({ article: v.article.id }, () => renderComments(v, onBack)) }));
      box.append(head);

      if (v.canPost) {
        box.append(composer(v, { placeholder: 'Viết bình luận của bạn...' }, done));
        const ask = el('button', 'cm-ask', '✨ Nhờ Claude viết bình luận cho bài này');
        ask.onclick = () => {
          ask.disabled = true;
          request('ui/message', { role: 'user', content: [{ type: 'text', text: askComment(v.article) }] })
            .then(r => { if (r && r.isError) throw 0; ask.textContent = '✓ Claude đang soạn, xem bên dưới'; })
            .catch(() => { ask.disabled = false; ask.textContent = 'Chưa gửi được, thử lại'; });
        };
        box.append(ask);
      }
      else box.append(Object.assign(el('div', 'signin'), { textContent: v.me ? 'Khóa kết nối này chỉ được đọc, nên chưa bình luận được từ đây.' : 'Kết nối bằng tài khoản Lenote để bình luận.' }));

      if (!v.comments.length) { box.append(emptyState('comment', 'Chưa có bình luận nào', 'Hãy là người đầu tiên chia sẻ suy nghĩ.')); return; }
      v.comments.forEach(c => {
        const w = el('div', 'cmt-wrap');
        const node = commentNode(v, c, true, draw, state, c.id);
        w.append(node);
        const replying = state.replyTo && state.replyTo.thread === c.id;
        const showReplies = state.open.has(c.id) || replying;
        const cb = node.querySelector('.cb');
        if (c.replies.length) {
          const tog = el('button', null, showReplies ? 'Ẩn trả lời' : '↩ ' + c.replies.length + ' trả lời');
          tog.style.cssText = 'margin-top:10px;font-size:12px;font-weight:600;color:var(--muted)';
          tog.onclick = () => { state.open.has(c.id) ? state.open.delete(c.id) : state.open.add(c.id); if (replying && !state.open.has(c.id)) state.replyTo = null; draw(); };
          cb.append(tog);
        }
        if (showReplies) {
          const rs = el('div', 'replies');
          c.replies.forEach(rp => rs.append(commentNode(v, rp, false, draw, state, c.id)));
          if (replying) rs.append(composer(v, { reply: true, focus: true, replyTo: state.replyTo.id, placeholder: 'Trả lời ' + state.replyTo.name + '...' }, s => { state.replyTo = null; state.open.add(c.id); done(s); }));
          cb.append(rs);
        }
        box.append(w);
      });
    };
    draw();
    frag.append(box);
    app.replaceChildren(frag);
  }

  // ── Shop (search_products, get_product, get_cart, checkout…): the same cart and checkout as /cart ──
  const vnd = n => (n > 0 ? n.toLocaleString('vi-VN') + 'đ' : 'Miễn phí');
  const errOf = r => (r && r.content && r.content[0] && r.content[0].text) || 'Không thực hiện được, thử lại.';
  const call = (name, args) => request('tools/call', { name, arguments: args || {} })
    .then(r => { if (!r || r.isError) throw new Error(errOf(r)); if (!r.structuredContent) throw new Error('Không có dữ liệu.'); return r.structuredContent; });
  const busy = () => app.replaceChildren(Object.assign(el('div', 'skeleton'), { innerHTML: '<i></i><i style="width:70%"></i><i style="width:45%"></i>' }));
  const tell = t => request('ui/update-model-context', { content: [{ type: 'text', text: t }] }).catch(() => {});
  let cartCount = null;
  const cartNav = back => (cartCount === null ? null : { count: cartCount, onclick: () => openCart(back) });
  function toast(box, msg, bad) {
    const t = el('div', 'shop-msg' + (bad ? ' bad' : ''), msg);
    box.prepend(t); setTimeout(() => t.remove(), 4000);
  }

  function openCart(back) {
    busy();
    call('get_cart').then(v => renderCart(v, back)).catch(e => { if (back) back(); });
  }
  function openProduct(slug, back) {
    busy();
    call('get_product', { slug }).then(v => renderProduct(v, back)).catch(() => back && back());
  }

  function renderProducts(v) {
    if (v.cartCount !== null && v.cartCount !== undefined) cartCount = v.cartCount;
    const self = () => renderProducts(v);
    const frag = el('div', 'fade');
    frag.append(brand({ url: v.query ? '${SITE_URL}/shop?q=' + encodeURIComponent(v.query) : '${SITE_URL}/shop', cart: cartNav(self), title: 'Cửa hàng' + (v.products.length ? ' · ' + v.products.length + ' sản phẩm' : '') }));
    if (!v.products.length) {
      frag.append(emptyState('search', 'Không tìm thấy sản phẩm', v.query ? 'Không có sản phẩm nào cho “' + v.query + '”. Thử từ khoá khác.' : 'Cửa hàng chưa có sản phẩm nào.', { label: 'Xem cửa hàng ↗', url: '${SITE_URL}/shop' }));
      app.replaceChildren(frag); return;
    }
    const head = el('div', 'head', v.products.length + ' sản phẩm' + (v.query ? ' cho “' + v.query + '”' : ' mới nhất'));
    if (v.canSell) { head.classList.add('with-act'); head.append(Object.assign(el('button', 'new-btn', '＋ Đăng sản phẩm'), { onclick: () => openProductCompose(self) })); }
    frag.append(head);
    const grid = el('div', 'pgrid');
    v.products.forEach(p => {
      const c = el('button', 'pcard');
      const cv = el('div', 'pcover');
      if (p.image) cv.style.backgroundImage = safeImg(p.image); else cv.append(el('span', null, p.categoryLabel));
      const b = el('div', 'pbody');
      const cat = el('div', 'cat'); cat.append(el('span', null, p.categoryLabel)); if (p.isNew) cat.append(el('span', 'chip', 'Mới'));
      b.append(cat, el('div', 't', p.title), el('div', 's', p.summary));
      const f = el('div', 'pfoot');
      f.append(el('span', 'seller', p.seller), el('b', null, p.fullPrice !== null ? 'Từ ' + vnd(p.price) : vnd(p.price)));
      b.append(f);
      c.append(cv, b);
      c.onclick = () => openProduct(p.slug, self);
      grid.append(c);
    });
    frag.append(grid);
    app.replaceChildren(frag);
  }

  function renderProduct(v, onBack) {
    const p = v.product;
    if (v.cartCount !== null && v.cartCount !== undefined) cartCount = v.cartCount;
    const self = () => renderProduct(v, onBack);
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Cửa hàng', onclick: onBack }, url: p.url, cart: cartNav(self), title: 'Sản phẩm' }));
    const body = el('div', 'body');
    const cv = el('div', 'cover pcover'); if (p.image) cv.style.backgroundImage = safeImg(p.image); else cv.append(el('span', null, p.categoryLabel));
    body.append(cv);
    const kicker = el('div', 'kicker');
    kicker.append(el('span', null, p.categoryLabel));
    if (p.isNew) kicker.append(el('span', 'chip', 'Mới'));
    if (p.version) kicker.append(el('span', 'chip status', 'v' + String(p.version).replace(/^v/i, '')));
    if (p.access === 'owner' && p.status !== 'PUBLISHED') kicker.append(el('span', 'chip lock', p.status === 'HIDDEN' ? 'Bị ẩn' : 'Bản nháp'));
    body.append(kicker, el('h1', null, p.title), el('p', 'summary', p.summary));
    const by = el('div', 'byline');
    by.append(el('span', 'avatar', initial(p.seller)));
    const who = el('div'); who.append(el('div', 'by-k', 'Người bán'), el('div', 'by-n', p.seller + (p.sales ? ' · ' + p.sales + ' lượt mua' : '')));
    by.append(who); body.append(by);

    // The buy box, as on the product page: tiers, then buy / add to cart, or what you already have.
    const buy = el('div', 'buy');
    const tiered = p.fullPrice !== null;
    let tier = p.inCartTier || 'FULL';
    const priceOf = t => (tiered && t === 'FULL' ? p.fullPrice : p.price);
    const add = (t, thenCart) => {
      buy.querySelectorAll('button').forEach(b => { b.disabled = true; });
      call('add_to_cart', { product: p.id, tier: t })
        .then(c => {
          cartCount = c.lines.length;
          tell('Người dùng vừa thêm "' + p.title + '"' + (tiered ? (t === 'FULL' ? ' (gói Full)' : ' (gói Thường)') : '') + ' vào giỏ hàng Lenote.');
          if (thenCart) renderCart(c, self); else { p.inCart = true; p.inCartTier = t; v.cartCount = cartCount; renderProduct(v, onBack); }
        })
        .catch(e => { buy.querySelectorAll('button').forEach(b => { b.disabled = false; }); toast(buy, e.message, true); });
    };
    const big = el('div', 'buy-price');
    if (p.access === 'owner') {
      const draft = p.status !== 'PUBLISHED';
      big.textContent = tiered ? vnd(p.price) + ' · Full ' + vnd(p.fullPrice) : vnd(p.price);
      buy.append(big);
      buy.append(el('p', 'buy-note', draft ? 'Bản nháp của bạn, chưa ai thấy. Tải file (hoặc thêm hướng dẫn, link riêng), ảnh bìa rồi bấm “Đăng bán” trên Lenote.' : 'Sản phẩm của bạn, đang bán.'));
      buy.append(Object.assign(el('button', 'btn primary wide', draft ? 'Hoàn tất & đăng bán trên Lenote ↗' : 'Quản lý trên Lenote ↗'), { onclick: () => open(p.manageUrl || p.url) }));
    } else if (p.access === 'buyer') {
      buy.append(el('div', 'owned', '✓ ' + (p.tier === 'STANDARD' ? 'Bạn có gói Thường' : 'Bạn đã sở hữu sản phẩm này')));
      if (p.upgradePrice !== null && p.onSale && v.canBuy) {
        buy.append(Object.assign(el('button', 'btn primary wide', 'Nâng lên Full · ' + vnd(p.upgradePrice)), { onclick: () => add('FULL', true) }));
      }
      buy.append(Object.assign(el('button', 'btn ghost wide', 'Tải về & hướng dẫn trên Lenote ↗'), { onclick: () => open(p.url) }));
    } else if (!p.onSale) {
      buy.append(el('p', 'buy-note', 'Sản phẩm hiện không còn bán.'));
    } else {
      if (tiered) {
        const tiers = el('div', 'tiers');
        const drawTiers = () => {
          tiers.replaceChildren();
          ['STANDARD', 'FULL'].forEach(t => {
            const full = t === 'FULL';
            const c = el('button', 'tier' + (tier === t ? ' on' : ''));
            c.setAttribute('role', 'radio'); c.setAttribute('aria-checked', String(tier === t));
            if (full) c.append(el('span', 'rec', 'Khuyên dùng'));
            const h = el('span', 'th'); h.append(el('span', 'dot'), el('b', null, full ? 'Gói Full' : 'Gói Thường'), el('span', 'tp', vnd(priceOf(t))));
            const ul = el('ul');
            const perk = (yes, label) => ul.append(el('li', yes ? '' : 'no', (yes ? '✓ ' : '– ') + label));
            perk(true, p.files ? p.files + ' file hiện có' : 'Các file hiện có');
            if (p.hasGuide) perk(true, 'Hướng dẫn cài đặt');
            perk(full, 'Mọi bản cập nhật về sau');
            if (p.hasPrivateLink) perk(full, 'Link riêng (repo, trang cài đặt)');
            c.append(h, ul);
            c.onclick = () => { tier = t; drawTiers(); drawActs(); };
            tiers.append(c);
          });
        };
        drawTiers();
        buy.append(tiers);
      } else {
        big.textContent = vnd(p.price);
        if (p.price === 0) big.classList.add('free');
        buy.append(big);
      }
      const acts = el('div', 'buy-acts');
      const drawActs = () => {
        acts.replaceChildren();
        if (v.canBuy === null) {
          acts.append(el('p', 'buy-note', 'Kết nối tài khoản Lenote với Claude để mua ngay tại đây.'), Object.assign(el('button', 'btn primary wide', 'Mua trên Lenote ↗'), { onclick: () => open(p.url) }));
          return;
        }
        if (v.canBuy === false) {
          acts.append(el('p', 'buy-note', 'Khóa kết nối này chỉ được đọc, nên chưa mua được từ đây.'), Object.assign(el('button', 'btn primary wide', 'Mua trên Lenote ↗'), { onclick: () => open(p.url) }));
          return;
        }
        if (priceOf(tier) === 0) {
          acts.append(Object.assign(el('button', 'btn primary wide', 'Nhận miễn phí'), { onclick: e => {
            e.target.disabled = true;
            call('claim_free_product', { product: p.id }).then(n => { tell('Người dùng vừa nhận miễn phí "' + p.title + '" trên Lenote.'); renderProduct(n, onBack); })
              .catch(err => { e.target.disabled = false; toast(buy, err.message, true); });
          } }));
          return;
        }
        const inCart = p.inCart && (!tiered || p.inCartTier === tier);
        acts.append(Object.assign(el('button', 'btn primary wide', 'Mua ngay'), { onclick: () => (inCart ? openCart(self) : add(tier, true)) }));
        acts.append(inCart
          ? Object.assign(el('button', 'btn ghost wide', '✓ Đã có trong giỏ · Xem giỏ'), { onclick: () => openCart(self) })
          : Object.assign(el('button', 'btn ghost wide', '🛒 Thêm vào giỏ'), { onclick: () => add(tier, false) }));
      };
      drawActs();
      buy.append(acts);
    }
    const sure = el('ul', 'assure');
    sure.append(el('li', null, '🛡 Thanh toán một lần bằng chuyển khoản, mở khóa ngay khi xác nhận.'));
    if (p.files) sure.append(el('li', null, '🗂 ' + p.files + ' file tải về' + (p.hasGuide ? ', kèm hướng dẫn cài đặt.' : '.')));
    if (!tiered) sure.append(el('li', null, '↻ Bản cập nhật về sau miễn phí.'));
    buy.append(sure);
    body.append(buy);

    if (p.contentHtml) {
      body.append(el('h2', 'sec', 'Mô tả'));
      const prose = el('div', 'prose'); prose.innerHTML = p.contentHtml; body.append(prose);
    }
    if (p.releases && p.releases.length) {
      body.append(el('h2', 'sec', 'Lịch sử phiên bản'));
      const ul = el('ul', 'rel');
      p.releases.forEach(x => { const li = el('li'); li.append(el('b', null, x.version), el('span', null, date(x.date))); ul.append(li); });
      body.append(ul);
    }
    frag.append(body);
    app.replaceChildren(frag);
  }

  function renderCart(v, onBack) {
    cartCount = v.lines.length;
    const self = () => renderCart(v, onBack);
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Quay lại', onclick: onBack }, url: '${SITE_URL}/cart', title: 'Giỏ hàng' + (v.lines.length ? ' · ' + v.lines.length + ' sản phẩm' : '') }));
    const box = el('div', 'cartbox');
    const head = el('div', 'cm-head'), ic = el('span', 'ic', '🛒');
    const t = el('div'); t.append(el('h2', null, 'Giỏ hàng'), el('p', null, v.lines.length ? v.lines.length + ' sản phẩm' : 'Đang trống'));
    head.append(ic, t); box.append(head);
    const shop = () => { busy(); call('search_products').then(renderProducts).catch(() => open('${SITE_URL}/shop')); };
    if (!v.lines.length) {
      const e = el('div', 'empty-state');
      e.append(el('div', 'big-ic', '🛍'), el('div', 'et', 'Giỏ hàng đang trống'), el('div', 'ed', 'Tìm template, công cụ và tài liệu của các tác giả trên Lenote.'));
      e.append(Object.assign(el('button', 'btn primary', 'Xem cửa hàng'), { onclick: shop }));
      box.append(e); frag.append(box); app.replaceChildren(frag); return;
    }
    const list = el('div', 'clines');
    v.lines.forEach(l => {
      const row = el('div', 'cline' + (l.blocked ? ' blocked' : ''));
      const th = el('button', 'cthumb'); if (l.image) th.style.backgroundImage = safeImg(l.image); else th.textContent = l.categoryLabel;
      th.onclick = () => openProduct(l.slug, self);
      const mid = el('div', 'cmid');
      const tt = el('button', 'ct', l.title); tt.onclick = () => openProduct(l.slug, self);
      const sub = el('div', 'cs');
      if (l.tiered) sub.append(el('b', null, (l.upgrade ? 'Nâng cấp lên Full' : l.tier === 'FULL' ? 'Gói Full' : 'Gói Thường') + ' · '));
      sub.append('bởi ' + l.sellerName);
      mid.append(tt, sub);
      if (l.blocked) mid.append(el('div', 'cwarn', l.blocked + ' · sẽ không được thanh toán'));
      const pr = el('span', 'cp', vnd(l.price));
      const rm = el('button', 'crm', '✕'); rm.title = 'Bỏ khỏi giỏ'; rm.setAttribute('aria-label', 'Bỏ ' + l.title + ' khỏi giỏ');
      rm.disabled = !v.canBuy;
      rm.onclick = () => {
        rm.disabled = true;
        call('remove_from_cart', { product: l.productId }).then(n => renderCart(n, onBack)).catch(e => { rm.disabled = false; toast(box, e.message, true); });
      };
      row.append(th, mid, pr, rm);
      list.append(row);
    });
    box.append(list);
    const sum = el('div', 'csum');
    const tot = el('div', 'ctot'); tot.append(el('span', null, v.buyable + ' sản phẩm'), el('b', null, v.total.toLocaleString('vi-VN') + 'đ'));
    const pay = el('button', 'btn primary wide', v.total > 0 ? 'Thanh toán' : 'Nhận miễn phí');
    pay.disabled = !v.buyable || !v.canBuy;
    pay.onclick = () => {
      pay.disabled = true; pay.textContent = 'Đang tạo đơn…';
      call('checkout').then(o => {
        cartCount = v.lines.filter(l => l.blocked).length;
        tell('Người dùng vừa đặt hàng trên Lenote' + (o.payment ? ': đơn ' + o.payment.code + ', ' + o.total.toLocaleString('vi-VN') + 'đ, đang chờ chuyển khoản.' : ', đơn miễn phí đã hoàn tất.'));
        renderOrder(o, null);
      }).catch(e => { pay.disabled = false; pay.textContent = v.total > 0 ? 'Thanh toán' : 'Nhận miễn phí'; toast(box, e.message, true); });
    };
    sum.append(tot, pay, el('p', 'buy-note', !v.canBuy ? 'Khóa kết nối này chỉ được đọc; thanh toán trên Lenote.' : v.total > 0 ? 'Thanh toán bằng chuyển khoản ngân hàng kèm mã đơn. Sản phẩm mở khóa ngay khi quản trị viên xác nhận khoản tiền.' : 'Sản phẩm miễn phí được thêm vào thư viện của bạn ngay.'));
    box.append(sum);
    frag.append(box);
    app.replaceChildren(frag);
  }

  function copyBtn(value) {
    const b = el('button', 'copy', 'Chép');
    b.onclick = () => {
      const done = () => { b.textContent = '✓ Đã chép'; setTimeout(() => { b.textContent = 'Chép'; }, 1500); };
      const fallback = () => { const i = el('textarea'); i.value = value; document.body.append(i); i.select(); try { document.execCommand('copy'); done(); } catch (e) { b.textContent = 'Chép thủ công'; } i.remove(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(value).then(done, fallback); else fallback();
    };
    return b;
  }

  let orderTimer = null;
  function renderOrder(v, onBack) {
    if (orderTimer) { clearInterval(orderTimer); orderTimer = null; }
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Quay lại', onclick: onBack }, url: v.ordersUrl, title: 'Đơn hàng' }));
    const box = el('div', 'orderbox');
    const items = el('ul', 'oitems');
    v.items.forEach(i => { const li = el('li'); li.append(el('span', null, i.title), el('b', null, vnd(i.price))); items.append(li); });
    const pay = v.payment;
    if (v.status === 'PAID') {
      box.append(el('div', 'an-eyebrow', 'Đơn hàng hoàn tất'), el('h2', 'an-title', 'Đã thêm vào thư viện của bạn'), items,
        Object.assign(el('button', 'btn primary', 'Tải về trong Đơn hàng ↗'), { onclick: () => open(v.ordersUrl) }));
    } else if (pay) {
      box.append(el('div', 'an-eyebrow', 'Đơn hàng đã tạo'), el('h2', 'an-title', 'Chuyển khoản ' + v.total.toLocaleString('vi-VN') + 'đ để nhận sản phẩm'));
      const banner = el('div', 'hold');
      const drawBanner = () => {
        if (pay.reported) { banner.className = 'hold ok'; banner.textContent = '✓ Bạn đã báo chuyển khoản. Quản trị viên đang đối chiếu; sản phẩm mở khóa ngay khi xác nhận được khoản tiền.'; return; }
        const left = pay.holdUntil ? new Date(pay.holdUntil).getTime() - Date.now() : 0;
        if (left <= 0) { banner.className = 'hold late'; banner.textContent = 'Đơn đã quá hạn. Nếu bạn đã lỡ chuyển tiền, vẫn bấm “Tôi đã chuyển khoản” để quản trị viên đối chiếu và mở khóa sản phẩm.'; return; }
        banner.className = 'hold';
        banner.replaceChildren('⏳ Đơn được giữ trong ', el('b', null, Math.floor(left / 3600000) + ' giờ ' + (Math.floor(left / 60000) % 60) + ' phút'), '. Hãy chuyển khoản rồi bấm “Tôi đã chuyển khoản”.');
      };
      drawBanner();
      if (!pay.reported) orderTimer = setInterval(drawBanner, 30000);
      box.append(banner);
      const grid = el('div', 'paygrid');
      const qr = el('div', 'qr'); const img = el('img'); img.src = pay.qr; img.alt = 'Mã QR chuyển khoản'; img.width = 184; img.height = 184;
      qr.append(img, el('p', null, 'Quét bằng app ngân hàng'));
      const rows = el('div', 'payrows');
      const row = (label, value, copy, strong, extra) => {
        const r = el('div', 'prow' + (strong ? ' strong' : ''));
        const l = el('div'); l.append(el('span', 'pl', label)); const vv = el('span', 'pv', value); if (extra) vv.append(el('small', null, ' · ' + extra)); l.append(vv);
        r.append(l); if (copy) r.append(copyBtn(copy)); rows.append(r);
      };
      row('Ngân hàng', pay.bank, null, false, pay.bankName);
      row('Số tài khoản', pay.accountNumber, pay.accountNumber);
      row('Chủ tài khoản', pay.accountName);
      row('Số tiền', v.total.toLocaleString('vi-VN') + 'đ', String(v.total));
      row('Nội dung chuyển khoản', pay.code, pay.code, true);
      grid.append(qr, rows);
      box.append(grid);
      const note = el('p', 'buy-note'); note.append('Ghi ', el('b', null, 'đúng nội dung ' + pay.code), ' để hệ thống nhận ra khoản chuyển của bạn. Sau khi xác nhận, bạn tải file và xem hướng dẫn trong trang Đơn hàng.');
      box.append(note, items);
      if (!pay.reported) {
        const done = el('button', 'btn primary', '✓ Tôi đã chuyển khoản');
        done.onclick = () => {
          done.disabled = true;
          call('report_payment', { order: v.id }).then(o => { tell('Người dùng báo đã chuyển khoản cho đơn ' + pay.code + ' trên Lenote.'); renderOrder(o, onBack); })
            .catch(e => { done.disabled = false; toast(box, e.message, true); });
        };
        const acts = el('div', 'oacts'); acts.append(done); box.append(acts);
      }
    } else {
      box.append(el('div', 'an-eyebrow', 'Đơn hàng'), el('h2', 'an-title', 'Đơn này không còn chờ thanh toán'), items,
        Object.assign(el('button', 'btn ghost', 'Xem Đơn hàng trên Lenote ↗'), { onclick: () => open(v.ordersUrl) }));
    }
    frag.append(box);
    app.replaceChildren(frag);
  }

  // ── Đăng sản phẩm mới (new_product): the seller's own details, then a draft or Claude writes the description ──
  function openProductCompose(back) {
    busy();
    call('new_product').then(v => renderProductCompose(v, back)).catch(() => open('${SITE_URL}/shop/manage/new'));
  }

  function renderProductCompose(v, onBack) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Quay lại', onclick: onBack }, url: '${SITE_URL}/shop/manage/new', title: 'Đăng sản phẩm' }));
    const box = el('div', 'compose-new');
    const head = el('div', 'cn-head');
    head.append(el('div', 'an-eyebrow', 'Sản phẩm mới'), el('h2', 'an-title', 'Bạn muốn bán gì?'),
      el('p', 'cn-sub', 'Tạo bản nháp ở đây, rồi tải file, ảnh bìa và bấm “Đăng bán” trên Lenote. Chưa ai thấy cho tới khi bạn đăng.'));
    box.append(head);
    const field = (label, input, hint) => { const f = el('label', 'cn-field'); f.append(el('span', null, label), input); if (hint) f.append(el('small', 'cn-hint', hint)); return f; };

    const title = el('textarea', 'cn-title'); title.rows = 1; title.maxLength = v.titleMax; title.placeholder = 'Tên sản phẩm'; title.value = v.title || '';
    const grow = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
    title.onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
    const cat = el('select', 'cn-topic');
    cat.append(Object.assign(el('option', null, 'Chọn danh mục…'), { value: '' }));
    v.categories.forEach(c => cat.append(Object.assign(el('option', null, c.label), { value: c.slug })));
    const summary = el('textarea', 'cn-ideas cn-short'); summary.rows = 2; summary.maxLength = v.summaryMax; summary.placeholder = 'Một hai câu: sản phẩm là gì, giúp được ai.';
    const count = el('small', 'cn-hint');
    const money = ph => { const i = el('input', 'cn-topic cn-money'); i.inputMode = 'numeric'; i.placeholder = ph; return i; };
    const priceIn = money('0 = miễn phí');
    const fullIn = money('Giá gói Full');
    const fullToggle = el('label', 'cn-check'); const fullCb = el('input'); fullCb.type = 'checkbox';
    fullToggle.append(fullCb, el('span', null, 'Thêm gói Full (kèm mọi bản cập nhật về sau)'));
    const fullField = field('Giá gói Full (đồng)', fullIn, 'Cao hơn giá gói Thường. Người mua gói Thường nâng cấp được bằng phần chênh lệch.'); fullField.hidden = true;
    const desc = el('textarea', 'cn-ideas'); desc.rows = 6; desc.placeholder = 'Mô tả chi tiết (Markdown, tuỳ chọn): tính năng, yêu cầu, cách dùng… Để trống nếu muốn nhờ Claude viết.';
    const num = i => { const d = i.value.replace(/[^0-9]/g, ''); return d ? parseInt(d, 10) : null; };
    const fmt = i => { const n = num(i); i.value = n === null ? '' : n.toLocaleString('vi-VN'); };
    priceIn.addEventListener('blur', () => fmt(priceIn)); fullIn.addEventListener('blur', () => fmt(fullIn));

    box.append(field('Tên sản phẩm', title), field('Danh mục', cat), field('Mô tả ngắn', summary), count);
    const prices = el('div', 'cn-prices');
    prices.append(field('Giá (đồng)', priceIn, v.paymentReady ? 'Có phí thì tối thiểu ' + v.priceMin.toLocaleString('vi-VN') + 'đ.' : 'Hệ thống chưa nhận thanh toán, hiện chỉ đăng bán được sản phẩm miễn phí.'));
    box.append(prices, fullToggle, fullField, field('Mô tả chi tiết', desc));

    const err = el('div', 'err'); err.hidden = true;
    const acts = el('div', 'cn-acts');
    const create = el('button', 'btn primary', 'Tạo bản nháp');
    const ai = el('button', 'btn ghost', '✨ Nhờ Claude viết mô tả');
    acts.append(create, ai);
    const sent = el('div', 'cn-sent'); sent.hidden = true;
    box.append(err, acts, sent);

    const check = () => {
      count.textContent = summary.value.trim().length + ' / ' + v.summaryMax + ' ký tự (ít nhất 10)';
      create.disabled = title.value.trim().length < 3 || !cat.value || summary.value.trim().length < 10 || num(priceIn) === null;
      ai.disabled = title.value.trim().length < 3;
    };
    [title, summary, priceIn, fullIn, desc].forEach(i => i.addEventListener('input', () => { if (i === title) grow(); check(); }));
    cat.onchange = check;
    fullCb.onchange = () => { fullField.hidden = !fullCb.checked; check(); };
    const fail = m => { err.textContent = m; err.hidden = false; create.textContent = 'Tạo bản nháp'; check(); };

    const args = () => {
      const a = { title: title.value.trim(), summary: summary.value.trim(), category: cat.value, price: num(priceIn) || 0 };
      if (fullCb.checked && num(fullIn) !== null) a.full_price = num(fullIn);
      if (desc.value.trim()) a.description = desc.value.trim();
      return a;
    };
    create.onclick = () => {
      const a = args();
      if (a.price > 0 && a.price < v.priceMin) { fail('Giá có phí tối thiểu ' + v.priceMin.toLocaleString('vi-VN') + 'đ (hoặc 0 để miễn phí).'); return; }
      if (fullCb.checked && !(a.full_price > a.price)) { fail('Giá gói Full phải cao hơn giá gói Thường.'); return; }
      err.hidden = true; create.disabled = true; create.textContent = 'Đang tạo…';
      call('create_product_draft', a).then(pv => {
        tell('Người dùng vừa tạo bản nháp sản phẩm "' + pv.product.title + '" (id: ' + pv.product.id + ') từ khung Đăng sản phẩm mới. Họ sẽ tải file, ảnh bìa và đăng bán trên Lenote: ' + pv.product.manageUrl);
        renderProduct(pv, null);
      }).catch(e => fail(e.message));
    };
    ai.onclick = () => {
      const a = args();
      const lines = ['Giúp tôi đăng một sản phẩm mới lên cửa hàng Lenote.', 'Tên: ' + a.title];
      if (a.category) lines.push('Danh mục: ' + cat.selectedOptions[0].textContent + ' (slug: ' + a.category + ')');
      if (a.summary) lines.push('Mô tả ngắn: ' + a.summary);
      if (num(priceIn) !== null) lines.push('Giá: ' + (a.price ? a.price.toLocaleString('vi-VN') + 'đ' : 'miễn phí') + (a.full_price ? ', gói Full ' + a.full_price.toLocaleString('vi-VN') + 'đ' : ''));
      if (a.description) lines.push('', 'Ghi chú của tôi:', a.description);
      lines.push('', 'Viết mô tả chi tiết bằng Markdown (tính năng, dành cho ai, yêu cầu, cách dùng)' + (a.summary ? '' : ' và mô tả ngắn') + ', hỏi tôi nếu thiếu thông tin như giá hay danh mục, cho tôi xem lại rồi mới tạo bằng create_product_draft.');
      err.hidden = true; ai.disabled = true;
      request('ui/message', { role: 'user', content: [{ type: 'text', text: lines.join('\\n') }] })
        .then(r => {
          if (r && r.isError) throw 0;
          acts.hidden = true; sent.hidden = false;
          sent.replaceChildren(el('b', null, '✓ Đã nhờ Claude viết mô tả'), el('span', null, 'Claude sẽ cho bạn xem lại trước khi tạo bản nháp.'));
        })
        .catch(() => fail('Chưa gửi được cho Claude. Thử lại, hoặc dán yêu cầu vào khung chat.'));
    };

    frag.append(box);
    app.replaceChildren(frag);
    check();
    requestAnimationFrame(grow);
    setTimeout(() => title.focus(), 0);
  }

  // ── Quản lý bình luận (manage_comments / moderate_comment), like /admin/comments ──
  function openManage(q, back) {
    busy();
    call('manage_comments', q).then(v => renderCommentAdmin(v, back)).catch(() => back && back());
  }

  function renderCommentAdmin(v, onBack) {
    const q = { status: v.filter, search: v.search, sort: v.sort, page: v.page, group: v.group };
    if (v.article) q.article = v.article.id;
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Quay lại', onclick: onBack }, url: v.url, title: 'Quản lý bình luận · ' + v.counts.all }));
    const box = el('div', 'mgr');
    const reload = (patch, keepScroll) => {
      const next = Object.assign({}, q, patch);
      const top = app.firstChild ? app.firstChild.scrollTop : 0;
      box.classList.add('loading');
      call('manage_comments', next).then(n => { renderCommentAdmin(n, onBack); if (keepScroll && app.firstChild) app.firstChild.scrollTop = top; })
        .catch(e => { box.classList.remove('loading'); toast(box, e.message, true); });
    };

    const head = el('div', 'cm-head'), ic = el('span', 'ic'); ic.innerHTML = SVG_CHAT;
    const t = el('div');
    t.append(el('h2', null, 'Quản lý bình luận'), el('p', null, v.article ? 'Bài: ' + v.article.title : v.admin ? 'Mọi bình luận trên Lenote' : 'Bình luận trên các bài viết của bạn'));
    head.append(ic, t);
    if (v.article) head.append(Object.assign(el('button', 'tool mgr-all', 'Tất cả bài'), { onclick: () => reload({ article: undefined, page: 1 }) }));
    box.append(head);
    // Claude drafts replies to the comments nobody answered yet on this page; the user confirms each one.
    const open_ = v.comments.filter(c => c.status === 'visible' && !c.mine && !c.replies && c.content);
    if (open_.length) {
      const ask = el('div', 'mgr-ask');
      const btn = el('button', 'btn primary sm', '✨ Claude trả lời giúp ' + open_.length + ' bình luận');
      ask.append(el('span', null, open_.length + ' bình luận chưa được trả lời trên trang này.'), btn);
      btn.onclick = () => {
        btn.disabled = true;
        request('ui/message', { role: 'user', content: [{ type: 'text', text: askReplies(open_.map(c => ({ id: c.id, author: c.author, content: c.content, title: c.article.title }))) }] })
          .then(r => { if (r && r.isError) throw 0; btn.textContent = '✓ Claude đang soạn, xem bên dưới'; })
          .catch(() => { btn.disabled = false; btn.textContent = 'Chưa gửi được, thử lại'; });
      };
      box.append(ask);
    }

    // Status tabs with counts, then search and sort: the filter bar of the admin page.
    const tabs = el('div', 'seg mgr-tabs');
    [['all', 'Tất cả'], ['visible', 'Hiển thị'], ['hidden', 'Đã ẩn'], ['spam', 'Spam']].forEach(([k, label]) => {
      const b = el('button'); b.setAttribute('aria-pressed', String(v.filter === k));
      b.append(label + ' ', el('span', 'n', String(v.counts[k])));
      b.onclick = () => reload({ status: k, page: 1 });
      tabs.append(b);
    });
    const bar = el('div', 'mgr-bar');
    const search = el('input', 'mgr-search'); search.type = 'search'; search.placeholder = 'Tìm nội dung hoặc tên…'; search.value = v.search || '';
    search.onkeydown = e => { if (e.key === 'Enter') reload({ search: search.value.trim(), page: 1 }); };
    const sort = el('select', 'mgr-sort');
    [['newest', 'Mới nhất'], ['oldest', 'Cũ nhất']].forEach(([k, l]) => sort.append(Object.assign(el('option', null, l), { value: k })));
    sort.value = v.sort; sort.onchange = () => reload({ sort: sort.value, page: 1 });
    bar.append(search, sort);
    if (!v.article) {
      const g = el('button', 'mgr-group'); g.setAttribute('aria-pressed', String(!!v.group)); g.title = 'Nhóm theo bài viết';
      g.append('▤', el('span', 'lbl', ' Nhóm theo bài'));
      g.onclick = () => reload({ group: !v.group, page: 1 });
      bar.append(g);
    }
    box.append(tabs, bar);

    if (!v.comments.length) {
      box.append(emptyState('comment', v.search ? 'Không tìm thấy bình luận' : 'Không có bình luận nào', v.search ? 'Thử từ khoá khác.' : v.filter === 'all' ? 'Khi có người bình luận, bình luận sẽ hiện ở đây.' : 'Không có bình luận nào ở trạng thái này.'));
    }
    const STATUS_LABEL = { visible: 'Hiển thị', hidden: 'Đã ẩn', spam: 'Spam' };
    let lastArticle = null;
    v.comments.forEach(c => {
      // Grouped: a header for each article (title, its count in this filter, a link to just its comments).
      if (v.group && c.article.id !== lastArticle) {
        lastArticle = c.article.id;
        const gh = el('div', 'mgroup');
        const tt = el('button', 'mg-t', c.article.title); tt.title = 'Chỉ xem bình luận của bài này';
        tt.onclick = () => reload({ article: c.article.id, page: 1 });
        const n = v.perArticle && v.perArticle[c.article.id];
        const th = el('button', 'mg-th'); th.title = 'Chỉ xem bình luận của bài này'; th.onclick = tt.onclick;
        if (c.article.image) th.style.backgroundImage = safeImg(c.article.image);
        gh.append(th, tt, el('span', 'mg-n', (n || 0) + ' bình luận'), Object.assign(el('button', 'tool', '↗'), { title: 'Mở bài trên Lenote', onclick: () => open(c.article.url) }));
        box.append(gh);
      }
      const row = el('div', 'cmt mrow' + (v.group ? ' in-group' : '') + (c.status !== 'visible' ? ' dim' : ''));
      row.append(el('span', 'cav', initial(c.author)));
      const b = el('div', 'cb');
      const h = el('div', 'ch');
      const n = el('span', 'cn', c.author); if (c.mine) n.append(el('span', 'you', 'Bạn'));
      h.append(n, el('span', 'mst ' + c.status, STATUS_LABEL[c.status]), el('span', 'ct', timeAgo(c.createdAt)));
      const cc = el('p', 'cc mclamp', c.content); cc.title = 'Bấm để xem hết'; cc.onclick = () => cc.classList.toggle('mclamp');
      const where = el('button', 'mwhere'); where.append('trong ', el('b', null, c.article.title));
      where.onclick = () => { busy(); call('list_comments', { article: c.article.id }).then(cv => renderComments(cv, () => renderCommentAdmin(v, onBack))).catch(() => renderCommentAdmin(v, onBack)); };
      b.append(h, cc);
      if (c.images && c.images.length) { const g = el('div', 'cimg'); c.images.forEach(u => { const i = el('img'); i.src = u; i.alt = ''; i.loading = 'lazy'; g.append(i); }); b.append(g); }
      const meta = el('div', 'mmeta'); if (!v.group) meta.append(where); meta.append(el('span', null, '👍 ' + c.likes + (c.replies ? ' · ' + c.replies + ' trả lời' : '')));
      b.append(meta);

      const acts = el('div', 'ca macts');
      const act = (label, cls, fn) => { const x = el('button', cls || null, label); x.onclick = () => fn(x); acts.append(x); return x; };
      const moderate = (action, x) => {
        acts.querySelectorAll('button').forEach(y => { y.disabled = true; });
        call('moderate_comment', { comment: c.id, action })
          .then(() => { tell('Người dùng vừa ' + ({ hide: 'ẩn', show: 'hiện lại', spam: 'đánh dấu spam', delete: 'xoá' })[action] + ' bình luận của ' + c.author + ' trong bài "' + c.article.title + '".'); reload({}, true); })
          .catch(e => { acts.querySelectorAll('button').forEach(y => { y.disabled = false; }); toast(box, e.message, true); });
      };
      let replyBox = null;
      if (c.status === 'visible') act('↩ Trả lời', null, () => {
        if (replyBox) { replyBox.remove(); replyBox = null; return; }
        replyBox = composer({ article: { id: c.article.id, title: c.article.title }, me: null }, { reply: true, focus: true, replyTo: c.id, placeholder: 'Phản hồi ' + c.author + '... (⌘Enter để gửi)' }, () => reload({}, true));
        b.append(replyBox);
      });
      if (c.status === 'visible' && !c.mine) act('✨ Nhờ Claude', 'ai', x => {
        x.disabled = true;
        const text = askReplies([{ id: c.id, author: c.author, content: c.content, title: c.article.title }]);
        request('ui/message', { role: 'user', content: [{ type: 'text', text }] })
          .then(r => { if (r && r.isError) throw 0; x.textContent = '✓ Claude đang soạn, xem bên dưới'; })
          .catch(() => { x.disabled = false; x.textContent = 'Chưa gửi được, thử lại'; });
      });
      act(c.status === 'visible' ? 'Ẩn' : 'Hiện', null, x => moderate(c.status === 'visible' ? 'hide' : 'show', x));
      if (c.status !== 'spam') act('Spam', 'warn', x => moderate('spam', x));
      act('Xoá', 'danger', x => {
        if (x.dataset.sure) { moderate('delete', x); return; }
        x.dataset.sure = '1'; x.textContent = c.replies ? 'Xoá cả ' + c.replies + ' trả lời?' : 'Chắc chắn xoá?';
        setTimeout(() => { if (x.isConnected) { delete x.dataset.sure; x.textContent = 'Xoá'; } }, 4000);
      });
      b.append(acts);
      row.append(b);
      box.append(row);
    });
    frag.append(box);
    if (v.pages > 1) {
      const pg = el('div', 'pager');
      pg.append(Object.assign(el('button', 'btn ghost sm', '‹ Trước'), { disabled: v.page <= 1, onclick: () => reload({ page: v.page - 1 }) }),
        el('span', 'pg-state', 'Trang ' + v.page + ' / ' + v.pages + ' · ' + v.total + ' bình luận'),
        Object.assign(el('button', 'btn ghost sm', 'Sau ›'), { disabled: v.page >= v.pages, onclick: () => reload({ page: v.page + 1 }) }));
      frag.append(pg);
    }
    app.replaceChildren(frag);
  }

  // What the view asks Claude for: drafts, shown back here by propose_comment_replies for the user to confirm.
  function askReplies(list) {
    const lines = list.map(c => '- [' + c.id + '] ' + c.author + ' (bài "' + c.title + '"): ' + c.content.slice(0, 600).replace(/\\s+/g, ' '));
    return 'Soạn giúp tôi câu trả lời cho ' + (list.length > 1 ? list.length + ' bình luận' : 'bình luận') + ' trên Lenote:\\n' + lines.join('\\n') +
      '\\n\\nNgắn gọn, thân thiện, bằng giọng của tôi; đọc bài nếu cần để trả lời đúng ý. Gọi propose_comment_replies để tôi duyệt và tự bấm Đăng; đừng đăng thay tôi.';
  }

  function askComment(a) {
    return 'Đọc bài "' + a.title + '" trên Lenote (' + a.url + ', id ' + a.id + ') rồi soạn giúp tôi một bình luận cho bài: ngắn gọn, tự nhiên, nói điều cụ thể tôi thấy hay hoặc một câu hỏi đáng hỏi, bằng giọng của tôi. ' +
      'Gọi propose_comment_replies với article để tôi duyệt và tự bấm Đăng; đừng đăng thay tôi.';
  }

  // ── Câu trả lời Claude soạn (propose_comment_replies): confirm, edit or skip each one ──
  function renderReplyDrafts(v, onBack) {
    const frag = el('div', 'fade');
    frag.append(brand({ back: onBack && { label: 'Quay lại', onclick: onBack }, title: (v.items.every(it => !it.comment) ? 'Duyệt bình luận' : 'Duyệt câu trả lời') + ' · ' + v.items.length }));
    const box = el('div', 'mgr');
    const head = el('div', 'cm-head'), ic = el('span', 'ic', '✨');
    const t = el('div'); const sub = el('p');
    const onlyNew = v.items.every(it => !it.comment), noun = onlyNew ? 'bình luận' : v.items.some(it => !it.comment) ? 'bài đăng' : 'câu trả lời';
    t.append(el('h2', null, (onlyNew ? 'Bình luận' : 'Câu trả lời') + ' Claude soạn'), sub);
    head.append(ic, t); box.append(head);
    const state = v.items.map(() => 'draft');
    const left = () => state.filter(x => x === 'draft').length;
    const all = el('button', 'btn primary sm');
    const drawHead = () => {
      const n = left(), posted = state.filter(x => x === 'posted').length;
      sub.textContent = n ? n + ' bản nháp · xem lại, sửa nếu cần rồi bấm Đăng' : 'Xong: đã đăng ' + posted + ' ' + noun + '.';
      all.textContent = 'Đăng tất cả (' + n + ')'; all.hidden = !n || !v.canPost;
    };
    if (!v.canPost) box.append(el('div', 'signin', 'Khóa kết nối này chỉ được đọc, nên chưa đăng được từ đây.'));
    const cards = v.items.map((it, i) => {
      const card = el('div', 'rd');
      const art = el('div', 'rd-art');
      const th = el('span', 'mg-th'); if (it.article.image) th.style.backgroundImage = safeImg(it.article.image);
      art.append(th, el('span', null, it.article.title));
      let orig = null;
      if (it.comment) {
        orig = el('div', 'cmt');
        orig.append(el('span', 'cav sm', initial(it.comment.author)));
        const ob = el('div', 'cb'); const oh = el('div', 'ch'); oh.append(el('span', 'cn', it.comment.author), el('span', 'ct', timeAgo(it.comment.createdAt)));
        ob.append(oh, el('p', 'cc mclamp', it.comment.content)); orig.append(ob);
      }
      const ta = el('textarea', 'rd-in'); ta.value = it.reply; ta.maxLength = 1000; ta.rows = 3;
      const acts = el('div', 'rd-acts');
      const post = el('button', 'btn primary sm', '✓ Đăng'); post.disabled = !v.canPost;
      const skip = el('button', 'btn ghost sm', 'Bỏ qua');
      const status = el('span', 'rd-st');
      acts.append(status, skip, post);
      const done = (st, msg) => { state[i] = st; card.classList.add(st); ta.disabled = true; post.remove(); skip.remove(); status.textContent = msg; drawHead(); };
      const send = () => {
        if (!ta.value.trim()) return Promise.resolve();
        post.disabled = true; skip.disabled = true; status.textContent = 'Đang đăng…';
        return call('post_comment', Object.assign({ article: it.article.id, content: ta.value.trim() }, it.comment ? { reply_to: it.comment.id } : {}))
          .then(() => done('posted', '✓ Đã đăng'))
          .catch(e => { post.disabled = false; skip.disabled = false; status.textContent = e.message; });
      };
      post.onclick = () => send().then(() => tell('Người dùng đã đăng ' + (it.comment ? 'câu trả lời cho bình luận của ' + it.comment.author : 'bình luận mới') + ' (bài "' + it.article.title + '").'));
      skip.onclick = () => done('skipped', 'Đã bỏ qua');
      ta.oninput = () => { post.disabled = !ta.value.trim() || !v.canPost; };
      card.append(art);
      if (orig) card.append(orig);
      card.append(el('div', 'rd-label', it.comment ? 'Câu trả lời' : 'Bình luận của bạn'), ta, acts);
      card.send = () => (state[i] === 'draft' ? send() : Promise.resolve());
      box.append(card);
      return card;
    });
    all.onclick = async () => {
      all.disabled = true;
      for (const c of cards) await c.send();
      all.disabled = false;
      tell('Người dùng đã đăng ' + state.filter(x => x === 'posted').length + ' ' + noun + ' Claude soạn trên Lenote.');
    };
    head.append(all);
    drawHead();
    frag.append(box);
    app.replaceChildren(frag);
  }

  function render(result) {
    const v = result && result.structuredContent;
    if (!v) { app.replaceChildren(el('div', 'empty', 'Không có dữ liệu để hiển thị.')); return; }
    if (v.kind === 'article') renderArticle(v.article, null);
    else if (v.kind === 'articles') renderList(v);
    else if (v.kind === 'analytics') renderAnalytics(v, null);
    else if (v.kind === 'comments') renderComments(v, null);
    else if (v.kind === 'products') renderProducts(v);
    else if (v.kind === 'product') renderProduct(v, null);
    else if (v.kind === 'cart') renderCart(v, null);
    else if (v.kind === 'order') renderOrder(v, null);
    else if (v.kind === 'product-compose') renderProductCompose(v, null);
    else if (v.kind === 'comment-admin') renderCommentAdmin(v, null);
    else if (v.kind === 'reply-drafts') renderReplyDrafts(v, null);
  }

  let hostCtx = {};
  function applyContext(ctx) {
    if (!ctx) return;
    hostCtx = Object.assign({}, hostCtx, ctx);
    if (ctx.theme) document.documentElement.dataset.theme = ctx.theme === 'dark' ? 'dark' : 'light';
    const root = document.documentElement;
    if (ctx.displayMode) root.dataset.mode = ctx.displayMode;
    const mode = hostCtx.displayMode || 'inline';
    const box = hostCtx.containerDimensions || {};
    if (mode === 'inline') {
      delete root.dataset.fill;
      // A host that caps inline frames lower than 560px gets a view that fits.
      if (box.maxHeight > 0 && box.maxHeight < 560) root.style.setProperty('--view-h', (box.maxHeight - 4) + 'px');
      else root.style.removeProperty('--view-h');
    } else {
      root.dataset.fill = '';
      if (box.height > 0) root.style.setProperty('--view-h', (box.height - 4) + 'px');
      else root.style.removeProperty('--view-h');
    }
  }
  const canExpand = () => Array.isArray(hostCtx.availableDisplayModes) && hostCtx.availableDisplayModes.indexOf('fullscreen') !== -1;
  function expandButton() {
    if (!canExpand()) return null;
    const b = el('button', 'tool');
    const label = () => {
      const full = document.documentElement.dataset.mode === 'fullscreen';
      b.title = full ? 'Thu nhỏ' : 'Mở rộng';
      b.replaceChildren(el('span', 'lbl', full ? 'Thu nhỏ ' : 'Mở rộng '), full ? '⤡' : '⤢');
    };
    label();
    b.onclick = () => {
      const want = document.documentElement.dataset.mode === 'fullscreen' ? 'inline' : 'fullscreen';
      request('ui/request-display-mode', { mode: want })
        .then(r => { applyContext({ displayMode: (r && r.mode) || want }); label(); })
        .catch(() => {});
    };
    return b;
  }

  window.addEventListener('message', e => {
    if (e.source !== window.parent) return;
    const m = e.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.id != null && pending.has(m.id) && !m.method) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.reject(m.error) : p.resolve(m.result);
      return;
    }
    if (m.method === 'ui/notifications/tool-result') render(m.params);
    else if (m.method === 'ui/notifications/host-context-changed') applyContext(m.params);
    else if (m.method === 'ui/resource-teardown' && m.id != null) post({ jsonrpc: '2.0', id: m.id, result: {} });
    else if (m.id != null && m.method) post({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
  });

  if (matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
  new ResizeObserver(() => notify('ui/notifications/size-changed', { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }))
    .observe(document.documentElement);

  request('ui/initialize', { protocolVersion: '2026-01-26', clientInfo: { name: 'lenote-articles', version: '1.0.0' }, appCapabilities: {} })
    .then(r => { applyContext(r && r.hostContext); notify('ui/notifications/initialized', {}); })
    .catch(() => notify('ui/notifications/initialized', {}));
})();
</script>
</body>
</html>`;

/** Hosts that can't reach an image origin show the card without it, so list every place covers live. */
// Where article images may come from: Lenote itself plus the hosts the site already allows for images
// (next.config.ts remotePatterns). Claude only loads images from origins listed here.
const IMAGE_ORIGINS = [...new Set([
  SITE_URL, 'https://lenotestore.blob.core.windows.net', 'https://*.blob.core.windows.net',
  'https://images.unsplash.com', 'https://unsplash.com', 'https://picsum.photos', 'https://fastly.picsum.photos',
  'https://*.googleusercontent.com', 'https://*.githubusercontent.com', 'https://ui-avatars.com', 'https://api.dicebear.com', 'https://img.vietqr.io',
])];

/**
 * The view's address. Hosts such as Claude keep a copy of a view under its address, so the address carries
 * a hash of the HTML: a new version of the view gets a new address and is fetched again.
 */
export const ARTICLE_UI = `ui://lenote/articles-${createHash('sha256').update(VIEW_HTML).digest('hex').slice(0, 10)}.html` as const;

export const UI_RESOURCES: UiResource[] = [
  {
    uri: ARTICLE_UI,
    name: 'Bài viết Lenote',
    description: 'Xem trước bài viết và danh sách bài viết trên Lenote.',
    html: VIEW_HTML,
    csp: { resourceDomains: IMAGE_ORIGINS, frameDomains: [SITE_URL] }, // frameDomains: the embedded editor (open_editor)
    prefersBorder: false,
  },
];
