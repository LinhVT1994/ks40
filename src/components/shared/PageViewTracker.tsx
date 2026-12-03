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

    // The referring site only matters for the page the visit started on.
    const referrer = first.current ? document.referrer : '';
    first.current = false;

    const body = JSON.stringify({ path: pathname, visitorId: id, referrer });
    const sent = navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }));
    if (!sent) fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
  }, [pathname]);

  return null;
}
