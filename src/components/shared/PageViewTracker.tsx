'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const VISITOR_KEY = 'ln_vid';
// Last view sent, so a re-run effect (React Strict Mode in dev, fast re-renders) is not counted twice.
let lastSent = { path: '', at: 0 };

/** Random id for this browser, used only to count unique visitors. */
function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null; // storage blocked: skip tracking rather than count every view as a new visitor
  }
}

/**
 * Sends one page view to /api/track for each pathname the visitor lands on (Admin → Phân tích).
 * Honours Do Not Track and Global Privacy Control.
 */
export default function PageViewTracker() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.doNotTrack === '1' || nav.globalPrivacyControl) return;
    const id = visitorId();
    if (!id || !pathname) return;
    if (lastSent.path === pathname && Date.now() - lastSent.at < 2000) return;
    lastSent = { path: pathname, at: Date.now() };

    // Where the visit came from only matters for the page it started on: the referring site, plus the
    // utm_source/ref tag and ad click ids on the link, since app browsers (TikTok, Zalo) often send no referrer.
    const entry = first.current;
    first.current = false;
    let source: { referrer: string; tag: string | null; fbclid: boolean; ttclid: boolean; gclid: boolean } | undefined;
    if (entry) {
      const q = new URLSearchParams(window.location.search);
      source = { referrer: document.referrer, tag: q.get('utm_source') ?? q.get('ref'), fbclid: q.has('fbclid'), ttclid: q.has('ttclid'), gclid: q.has('gclid') };
    }

    const body = JSON.stringify({ path: pathname, visitorId: id, entry, ...source });
    const sent = navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }));
    if (!sent) fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
  }, [pathname]);

  return null;
}
