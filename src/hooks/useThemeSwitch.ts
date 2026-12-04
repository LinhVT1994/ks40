'use client';

import { useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useTheme } from 'next-themes';

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> };
};

/**
 * Light/dark switch with a "lights on / lights off" reveal: the new theme spreads as a circle
 * from the point that was clicked (View Transitions API). Browsers without it, and people who
 * ask for reduced motion, get an instant switch.
 */
export function useThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const toggle = useCallback((origin?: { clientX: number; clientY: number } | null) => {
    const next = isDark ? 'light' : 'dark';
    const doc = document as ViewTransitionDoc;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!doc.startViewTransition || reduce) { setTheme(next); return; }

    // Keyboard clicks report (0, 0): start from the top centre instead.
    const hasPoint = origin && (origin.clientX || origin.clientY);
    const x = hasPoint ? origin!.clientX : window.innerWidth / 2;
    const y = hasPoint ? origin!.clientY : 0;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    const root = document.documentElement;
    const transition = doc.startViewTransition(() => {
      // next-themes applies the class in an effect; set it here too so the "after" snapshot is right.
      root.classList.toggle('dark', next === 'dark');
      root.classList.toggle('light', next === 'light');
      root.style.colorScheme = next;
      flushSync(() => setTheme(next));
    });

    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 1100, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {});
  }, [isDark, setTheme]);

  return { isDark, toggle };
}
