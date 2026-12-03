import React from 'react';
import BrandLogo from '@/components/shared/BrandLogo';

/** Lenote.dev logo + wordmark for share cards that have no picture; pinned to the card's top-left. */
export default function ShareMark({ left = 72, top = 56 }: { left?: number; top?: number }) {
  return (
    <div style={{ display: 'flex', position: 'absolute', left, top, alignItems: 'center', gap: 12 }}>
      <BrandLogo size={40} />
      <div style={{ display: 'flex', fontSize: 30, fontWeight: 600, letterSpacing: -0.6, color: '#1d1d1f' }}>
        <span>Lenote</span><span style={{ color: '#0071e3', marginLeft: -5 }}>.dev</span>
      </div>
    </div>
  );
}
