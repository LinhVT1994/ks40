'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

/** Switches light/dark for this preview only (it does not change the saved theme). */
export default function ThemeFlip() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);

  const flip = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    setDark(next);
  };

  return (
    <button type="button" onClick={flip}
      className="ui-pill ui-pill-glass fixed bottom-6 left-1/2 z-[10000] -translate-x-1/2 text-sm">
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} {dark ? 'Giao diện sáng' : 'Giao diện tối'}
    </button>
  );
}
