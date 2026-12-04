import React from 'react';
import ShareMark from '@/components/shared/ShareMark';

const ink = '#1d1d1f';
const muted = '#6e6e73';
const blue = '#0071e3';

export type PageCardData = { title: string; kicker?: string; description?: string; author?: string };

/**
 * Satori share card for pages without their own picture (home, topics, glossary, shop, products…):
 * text and the site logo only. Fonts: "BeVietnam" 400 / 500 / 600.
 */
export default function PageShareCard({ title, kicker, description, author }: PageCardData) {
  const size = title.length > 70 ? 60 : title.length > 45 ? 70 : title.length > 24 ? 80 : 96;

  return (
    <div style={{
      width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'BeVietnam', color: ink, padding: '0 72px',
      backgroundColor: '#fbfbfd',
      backgroundImage: 'radial-gradient(circle at 0% 0%, rgba(0,113,227,0.12), rgba(0,113,227,0) 50%), radial-gradient(circle at 100% 100%, rgba(255,149,110,0.15), rgba(255,149,110,0) 50%)',
    }}>
      <ShareMark />
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', width: 1000, marginTop: 40 }}>
        {kicker && <span style={{ display: 'flex', fontSize: 28, fontWeight: 500, color: blue, marginBottom: 18 }}>{kicker}</span>}
        <div style={{ display: 'flex', fontSize: size, fontWeight: 600, lineHeight: 1.12, letterSpacing: -size * 0.03, maxHeight: size * 1.12 * 3 + 8, paddingBottom: 6, overflow: 'hidden' }}>{title}</div>
        {description && <div style={{ display: 'flex', fontSize: 28, lineHeight: 1.42, color: '#424245', marginTop: 24, maxHeight: 80, overflow: 'hidden' }}>{description}</div>}
      </div>
      {author && <span style={{ display: 'flex', position: 'absolute', left: 72, bottom: 56, fontSize: 24, color: muted }}>{`bởi ${author}`}</span>}
    </div>
  );
}
