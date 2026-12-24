'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { ArrowLeft, FileArchive, Lock } from 'lucide-react';
import Avatar from '@/components/shared/Avatar';
import MarkdownViewer from '@/components/shared/MarkdownViewer';
import type { ProductDetail } from '../actions/products';
import { FALLBACK_CATEGORY_LABEL, categoryTint, formatBytes, type CategoryOption, type ProductInput } from '../lib/product';
import BuyBox from './BuyBox';
import { ProductCover } from './ProductCard';

type Props = {
  draft: ProductInput;
  category: CategoryOption | undefined;
  files: { id: string; name: string; size: number }[];
  slug: string;
};

/** A phone's width: the drawer is narrow, so the page takes its one-column phone layout, scaled down only if the pane is narrower still. */
const PAGE_WIDTH = 380;

/** The product page as a buyer will see it on a phone, following the form as it is typed. */
export default function ProductPreview({ draft, category, files, slug }: Props) {
  const { data: session } = useSession();
  const pane = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setZoom(Math.min(1, el.clientWidth / PAGE_WIDTH)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Markdown is the slow part: it may lag a moment behind so typing stays smooth.
  const description = useDeferredValue(draft.description);
  const body = useMemo(() => <MarkdownViewer content={description} compact leftAlign variant="note" className="article-flow flow-small" underTitle />, [description]);

  const hasGuide = !!draft.installGuide.trim();
  const hasPrivateLink = !!draft.privateLink.trim();
  const p: ProductDetail = {
    id: 'preview', slug, sellerId: '', status: 'PUBLISHED', onSale: true, access: 'none', tier: null, upgradePrice: null, hasNewerForFull: false,
    trial: draft.trialDays ? { state: 'ready', endsAt: null } : null, inCart: false, inCartTier: null, sales: 0, isNew: true, updatedAt: '', releases: [], installGuide: null, privateLink: null,
    title: draft.title.trim() || 'Tên sản phẩm', summary: draft.summary.trim() || 'Mô tả ngắn sẽ hiện ở đây.',
    description: draft.description, version: draft.version.trim() || null, category: draft.category,
    categoryLabel: category?.label ?? FALLBACK_CATEGORY_LABEL, categoryColor: category?.color ?? 'zinc',
    price: draft.price, fullPrice: draft.fullPrice, trialDays: draft.trialDays, coverImage: draft.coverImage,
    seller: { name: session?.user?.name ?? 'Bạn', username: null, image: session?.user?.image ?? null },
    hasGuide, hasPrivateLink, files,
  };

  return (
    <section aria-label="Xem trước trang sản phẩm" className="flex min-h-0 flex-1 flex-col">
      <div ref={pane} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        {/* inert: the real buy box and text, but nothing in the page can be clicked or focused. */}
        <div inert style={{ zoom }} className="px-5 pb-12 pt-6">
          <p className="ui-link inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="h-3.5 w-3.5" /> Cửa hàng</p>
          <div className="mt-5 space-y-6">
              <div>
                <span className="ui-kicker">{p.categoryLabel}{p.version && <span className="text-zinc-400"> · v{p.version.replace(/^v/i, '')}</span>}</span>
                <p className={`mt-1.5 break-words font-display text-4xl font-semibold leading-[1.05] tracking-[-0.035em] ${draft.title.trim() ? 'text-ink' : 'text-zinc-300 dark:text-slate-600'}`}>{p.title}</p>
                <p className={`mt-3 text-lg leading-relaxed ${draft.summary.trim() ? 'text-muted' : 'text-zinc-300 dark:text-slate-600'}`}>{p.summary}</p>
                <div className="mt-4 flex items-center gap-2 text-sm text-zinc-600 dark:text-slate-300">
                  <Avatar src={p.seller.image} name={p.seller.name} size={28} /> <span>bởi <strong className="font-semibold">{p.seller.name}</strong></span>
                </div>
              </div>

              <BuyBox p={p} />

              {/* The real page has no cover block without a picture; here it shows where one would go. */}
              <div className={`aspect-[16/9] overflow-hidden rounded-[1.75rem] ${p.coverImage ? 'ui-glass' : `bg-gradient-to-br ${categoryTint(p.categoryColor)}`}`}>
                <ProductCover src={p.coverImage} label="Ảnh bìa sẽ hiện ở đây" />
              </div>

              {description.trim() ? body : <p className="rounded-2xl border border-dashed border-zinc-200 px-4 py-12 text-center text-base text-zinc-400 dark:border-white/10">Mô tả chi tiết sẽ hiện ở đây.</p>}

              {(files.length > 0 || hasGuide || hasPrivateLink) && (
                <div className="ui-panel p-5">
                  <p className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-white"><Lock className="h-4 w-4 text-zinc-400" /> Bạn sẽ nhận được</p>
                  <ul className="mt-3 space-y-1.5 text-sm text-zinc-600 dark:text-slate-300">
                    {files.map(f => <li key={f.id} className="flex min-w-0 items-center gap-2"><FileArchive className="h-4 w-4 shrink-0 text-zinc-400" /> <span className="truncate">{f.name}</span> <span className="shrink-0 text-xs text-zinc-500">{formatBytes(f.size)}</span></li>)}
                    {hasGuide && <li>• Hướng dẫn cài đặt chi tiết</li>}
                    {hasPrivateLink && <li>• Link riêng cho người mua{p.fullPrice ? ' gói Full' : ''}</li>}
                  </ul>
                  {!!p.trialDays && <p className="mt-3 text-xs text-zinc-500">Dùng thử miễn phí {p.trialDays} ngày: cài đặt rồi đăng nhập Lenote trong sản phẩm, thời gian thử bắt đầu từ lần chạy đầu tiên.</p>}
                </div>
              )}
          </div>
        </div>
      </div>
    </section>
  );
}
