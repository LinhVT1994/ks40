import React from 'react';
import { cardText, profileInitials } from '@/lib/profile-og';

const ink = '#1d1d1f';
const muted = '#6e6e73';
const blue = '#0071e3';
const green = '#047857';
const PIC_W = 544;
const PIC_H = 340;

export type ProductCardData = {
  title: string;
  summary: string;
  category: string;
  /** "Từ 499.000đ", "Miễn phí"… */
  price: string;
  trialDays: number | null;
  seller: { name: string | null };
};

/**
 * Satori share card for a shop product, matching the article card: name and price on the left, the cover on the right
 * in its own landscape shape, since covers often carry text a square would cut. Fonts: "BeVietnam" 400 / 500 / 600.
 */
export default function ProductShareCard({ product, picture, sellerAvatar }: { product: ProductCardData; picture: string | null; sellerAvatar: string | null }) {
  const title = cardText(product.title, 'Sản phẩm trên Lenote', 80);
  const wide = !picture;
  const titleSize = wide ? (title.length > 55 ? 64 : title.length > 32 ? 72 : 88) : (title.length > 55 ? 42 : title.length > 28 ? 50 : 62);
  const summary = title.length <= 55 ? cardText(product.summary, '', wide ? 130 : 96) : '';
  const seller = cardText(product.seller.name, 'Lenote', 30);

  return (
    <div style={{
      width: '100%', height: '100%', display: 'flex', alignItems: 'center', fontFamily: 'BeVietnam', color: ink, padding: '56px 48px 52px 64px',
      backgroundColor: '#fbfbfd',
      backgroundImage: 'radial-gradient(circle at 0% 0%, rgba(0,113,227,0.12), rgba(0,113,227,0) 50%), radial-gradient(circle at 100% 100%, rgba(255,149,110,0.15), rgba(255,149,110,0) 50%)',
    }}>
      {/* Left: what, and for how much */}
      <div style={{ display: 'flex', flexDirection: 'column', width: wide ? 1080 : 480, height: '100%', marginRight: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto', marginBottom: 'auto' }}>
          <span style={{ display: 'flex', fontSize: 24, fontWeight: 500, color: blue, marginBottom: 14 }}>{cardText(product.category, 'Cửa hàng', 34)}</span>
          <div style={{ display: 'flex', fontSize: titleSize, fontWeight: 600, lineHeight: 1.14, letterSpacing: -titleSize * 0.03, maxHeight: titleSize * 1.14 * 4 + 8, paddingBottom: 6, overflow: 'hidden' }}>{title}</div>
          {summary && <div style={{ display: 'flex', fontSize: 24, lineHeight: 1.42, color: '#424245', marginTop: 16, maxHeight: 103, overflow: 'hidden' }}>{summary}</div>}
          <div style={{ display: 'flex', alignItems: 'center', marginTop: 26 }}>
            <span style={{ fontSize: 36, fontWeight: 600, letterSpacing: -0.8 }}>{product.price}</span>
            {product.trialDays ? <span style={{ display: 'flex', marginLeft: 18, padding: '6px 16px', borderRadius: 999, background: 'rgba(4,120,87,0.1)', color: green, fontSize: 20, fontWeight: 500 }}>{`Dùng thử ${product.trialDays} ngày`}</span> : null}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', width: 48, height: 48, borderRadius: 999, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', background: '#e8e8ed', color: muted, fontSize: 19, fontWeight: 600 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders embedded image bytes. */}
            {sellerAvatar ? <img src={sellerAvatar} alt="" width={48} height={48} style={{ width: 48, height: 48, objectFit: 'cover' }} /> : profileInitials(seller)}
          </div>
          <span style={{ fontSize: 22, fontWeight: 500 }}>{seller}</span>
          {wide && <Site style={{ marginLeft: 'auto' }} />}
        </div>
      </div>

      {/* Right: the cover */}
      {picture && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'flex', width: PIC_W + 20, height: PIC_H + 20, borderRadius: 38, padding: 10, background: '#ffffff', boxShadow: '0 30px 70px rgba(15,23,42,0.18), 0 6px 18px rgba(15,23,42,0.07)' }}>
          <div style={{ display: 'flex', width: PIC_W, height: PIC_H, borderRadius: 30, overflow: 'hidden', background: '#f5f5f7' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders embedded image bytes. */}
            <img src={picture} alt="" width={PIC_W} height={PIC_H} style={{ width: PIC_W, height: PIC_H, objectFit: 'cover' }} />
          </div>
        </div>
        <Site style={{ marginTop: 28 }} />
      </div>}
    </div>
  );
}

function Site({ style }: { style: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', fontSize: 26, fontWeight: 500, letterSpacing: -0.4, ...style }}>
      <span>lenote</span><span style={{ color: blue, marginLeft: -5 }}>.dev</span>
    </div>
  );
}
