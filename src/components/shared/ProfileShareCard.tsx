import React from 'react';
import { cardText, type ProfileCardData } from '@/lib/profile-og';
import ShareMark from '@/components/shared/ShareMark';

const ink = '#1d1d1f';
const muted = '#6e6e73';
const blue = '#0071e3';
const PHOTO_W = 520;
const AVATAR = 330;
const H = 630;

type Props = {
  user: ProfileCardData;
  avatar: string | null;
  /** Kept for the route's signature; covers are user photos that rarely survive a 1200px crop, so the card doesn't use them. */
  coverPhoto?: string | null;
  coverBackground?: string | null;
  /** Public counts and the author's main topics. */
  stats?: { articles: number; followers: number; products: number; topics: string[] } | null;
};

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

/**
 * Satori share card: text on the left, the person's photo filling the right side edge to edge,
 * with the Lenote.dev mark sitting on the photo. Fonts: "BeVietnam" 400 / 500 / 600.
 */
export default function ProfileShareCard({ user, avatar, stats = null }: Props) {
  const name = cardText(user.name, 'Thành viên Lenote', 44);
  const bio = user.bio ? cardText(user.bio, '', 78) : null;
  const handle = user.username ? cardText(user.username, '', 28) : null;
  const nameSize = name.length > 24 ? 58 : name.length > 14 ? 68 : 80;
  const topics = (stats?.topics ?? []).slice(0, 2);
  const numbers = stats ? [
    stats.articles > 0 && { n: fmt(stats.articles), label: 'bài viết' },
    stats.products > 0 && { n: fmt(stats.products), label: 'sản phẩm' },
    stats.followers > 0 && { n: fmt(stats.followers), label: 'người theo dõi' },
  ].filter(Boolean) as { n: string; label: string }[] : [];

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'BeVietnam', color: ink, backgroundColor: '#fbfbfd' }}>
      {!avatar && <ShareMark left={68} />}
      {!avatar && handle && <span style={{ display: 'flex', position: 'absolute', left: 68, bottom: 52, fontSize: 24, color: muted }}>{`lenote.dev/@${handle}`}</span>}
      {/* Left: who */}
      <div style={{
        display: 'flex', flexDirection: 'column', justifyContent: 'center', width: avatar ? 1200 - PHOTO_W : 1200, height: H, padding: avatar ? '56px 56px 56px 68px' : '110px 68px 56px',
        backgroundImage: 'radial-gradient(circle at 0% 0%, rgba(0,113,227,0.12), rgba(0,113,227,0) 50%), radial-gradient(circle at 0% 100%, rgba(255,149,110,0.12), rgba(255,149,110,0) 45%)',
      }}>
        <span style={{ display: 'flex', fontSize: 24, fontWeight: 500, color: blue, marginBottom: 14 }}>
          {topics.length ? topics.join(' · ') : (stats?.products ? 'Tác giả trên Lenote' : 'Thành viên Lenote')}
        </span>
        <div style={{ display: 'flex', fontSize: nameSize, fontWeight: 600, lineHeight: 1.04, letterSpacing: -nameSize * 0.035, maxHeight: nameSize * 2.1, overflow: 'hidden' }}>{name}</div>
        {handle && <span style={{ display: 'flex', fontSize: 30, color: muted, marginTop: 10 }}>@{handle}</span>}
        {bio && <div style={{ display: 'flex', fontSize: 25, lineHeight: 1.42, color: '#424245', marginTop: 22, maxHeight: 72, overflow: 'hidden' }}>{bio}</div>}

        {numbers.length > 0 && (
          <div style={{ display: 'flex', gap: 40, marginTop: 44 }}>
            {numbers.map(x => (
              <div key={x.label} style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: 42, fontWeight: 600, letterSpacing: -1.5, lineHeight: 1 }}>{x.n}</span>
                <span style={{ fontSize: 19, color: muted, marginTop: 6 }}>{x.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Right: round photo with the profile address under it */}
      {avatar && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: PHOTO_W, height: H,
        backgroundImage: 'radial-gradient(circle at 100% 100%, rgba(255,149,110,0.16), rgba(255,149,110,0) 55%), radial-gradient(circle at 100% 0%, rgba(0,113,227,0.10), rgba(0,113,227,0) 50%)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <div style={{ display: 'flex', width: AVATAR + 24, height: AVATAR + 24, borderRadius: 999, padding: 12, background: '#ffffff', boxShadow: '0 30px 70px rgba(15,23,42,0.20), 0 6px 18px rgba(15,23,42,0.08)' }}>
            <div style={{ display: 'flex', width: AVATAR, height: AVATAR, borderRadius: 999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
              backgroundImage: 'linear-gradient(140deg, #dbe8fb 0%, #f3e6f3 55%, #fde3d6 100%)', color: 'rgba(29,29,31,0.78)', fontSize: 130, fontWeight: 600, letterSpacing: -5 }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders embedded image bytes. */}
              <img src={avatar} alt="" width={AVATAR} height={AVATAR} style={{ width: AVATAR, height: AVATAR, objectFit: 'cover' }} />
            </div>
          </div>
          {/* Profile address under the photo */}
          <div style={{ display: 'flex', marginTop: 34, fontSize: 26, fontWeight: 500, letterSpacing: -0.4 }}>
            <span>lenote</span><span style={{ color: blue, marginLeft: -5 }}>.dev</span>
            {handle && <span style={{ color: muted, maxWidth: 260, overflow: 'hidden', whiteSpace: 'nowrap' }}>/@{handle}</span>}
          </div>
        </div>
      </div>}
    </div>
  );
}
