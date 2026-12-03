import React from 'react';
import { cardText, profileInitials } from '@/lib/profile-og';
import ShareMark from '@/components/shared/ShareMark';

const ink = '#1d1d1f';
const muted = '#6e6e73';
const blue = '#0071e3';
const PIC = 420;


export type ArticleCardData = {
  title: string;
  summary: string | null;
  topic: string;
  readTime: number;
  author: { name: string | null };
};

/**
 * Satori share card for an article, matching the profile card: text on the left, the article picture
 * in a rounded frame on the right with the site address under it. Fonts: "BeVietnam" 400 / 500 / 600.
 */
export default function ArticleShareCard({ article, picture, authorAvatar }: { article: ArticleCardData; picture: string | null; authorAvatar: string | null }) {
  const title = cardText(article.title, 'Bài viết trên Lenote', 110);
  // Without a picture the text gets the whole card.
  const wide = !picture;
  const titleSize = wide
    ? (title.length > 80 ? 56 : title.length > 55 ? 64 : title.length > 32 ? 72 : 84)
    : (title.length > 80 ? 46 : title.length > 55 ? 52 : title.length > 32 ? 58 : 66);
  const summary = article.summary && title.length <= 80 ? cardText(article.summary, '', wide ? 130 : title.length > 55 ? 64 : 84) : null;
  const author = cardText(article.author.name, 'Lenote', 36);
  const topic = cardText(article.topic, '', 40);

  return (
    <div style={{
      width: '100%', height: '100%', display: 'flex', position: 'relative', alignItems: 'center', fontFamily: 'BeVietnam', color: ink, padding: wide ? '120px 72px 56px' : '56px 64px 56px 72px',
      backgroundColor: '#fbfbfd',
      backgroundImage: 'radial-gradient(circle at 0% 0%, rgba(0,113,227,0.12), rgba(0,113,227,0) 50%), radial-gradient(circle at 100% 100%, rgba(255,149,110,0.15), rgba(255,149,110,0) 50%)',
    }}>
      {wide && <ShareMark />}
      {/* Left: what */}
      <div style={{ display: 'flex', flexDirection: 'column', width: wide ? 1000 : 600, height: '100%', marginRight: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto', marginBottom: 'auto' }}>
          {topic && <span style={{ display: 'flex', fontSize: 24, fontWeight: 500, color: blue, marginBottom: 16 }}>{topic}</span>}
          <div style={{ display: 'flex', fontSize: titleSize, fontWeight: 600, lineHeight: 1.14, letterSpacing: -titleSize * 0.03, maxHeight: titleSize * 1.14 * (wide ? 3 : 4) + 8, paddingBottom: 6, overflow: 'hidden' }}>{title}</div>
          {summary && <div style={{ display: 'flex', fontSize: wide ? 27 : 24, lineHeight: 1.42, color: '#424245', marginTop: 20, maxHeight: wide ? 78 : 68, overflow: 'hidden' }}>{summary}</div>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', width: 52, height: 52, borderRadius: 999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', background: '#e8e8ed', color: muted, fontSize: 20, fontWeight: 600 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders embedded image bytes. */}
            {authorAvatar ? <img src={authorAvatar} alt="" width={52} height={52} style={{ width: 52, height: 52, objectFit: 'cover' }} /> : profileInitials(author)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 22, fontWeight: 500 }}>{author}</span>
            <span style={{ fontSize: 19, color: muted }}>{`${article.readTime} phút đọc`}</span>
          </div>
        </div>
      </div>

      {/* Right: picture */}
      {picture && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'flex', width: PIC + 20, height: PIC + 20, borderRadius: 44, padding: 10, background: '#ffffff', boxShadow: '0 30px 70px rgba(15,23,42,0.18), 0 6px 18px rgba(15,23,42,0.07)' }}>
          <div style={{ display: 'flex', position: 'relative', width: PIC, height: PIC, borderRadius: 36, overflow: 'hidden', background: '#f5f5f7' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders embedded image bytes. */}
            <img src={picture} alt="" width={PIC} height={PIC} style={{ width: PIC, height: PIC, objectFit: 'cover' }} />
          </div>
        </div>
        <div style={{ display: 'flex', marginTop: 28, fontSize: 26, fontWeight: 500, letterSpacing: -0.4 }}>
          <span>lenote</span><span style={{ color: blue, marginLeft: -5 }}>.dev</span>
        </div>
      </div>}
    </div>
  );
}
