import 'server-only';

import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { bankOf, formatVnd, vietQrUrl } from '@/features/consultations/lib/payment';
import { getCategoryLookup, getVisibleCategories } from '@/features/shop/server/categories';
import { cardSelect, getProductDetail, toCard, type ProductCard, type ProductDetail } from '@/features/shop/server/catalog';
import * as cart from '@/features/shop/server/cart';
import { publishBlocker, SUMMARY_MAX, TITLE_MAX, type Tier } from '@/features/shop/lib/product';
import { PRICE_MIN } from '@/features/consultations/lib/packages';
import { getPaymentAccount } from '@/features/consultations/server/core';
import { createProduct } from '@/features/shop/server/seller';
import { ToolInputError, optInt, optString, reqString, slugFrom, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { clip, day, productUrl } from './format';
import { renderMarkdown } from './view-markdown';
import { ARTICLE_UI, imageUrl } from './ui';

/*
 * The shop in Claude: browse (search_products, get_product) like a visitor, and, signed in, the same
 * cart and checkout as /cart on the site (../../shop/server/cart): add, remove, order, then pay by bank
 * transfer with the order's code and say so. Orders are only placed when the user asks for it.
 */

type Card = {
  id: string; slug: string; title: string; summary: string; categoryLabel: string; price: number; fullPrice: number | null;
  image: string | null; seller: string; sales: number; isNew: boolean; url: string;
};
export type ProductsView = { kind: 'products'; query: string | null; products: Card[]; cartCount: number | null; canSell?: boolean };
export type ProductView = {
  kind: 'product';
  product: Card & {
    contentHtml: string; version: string | null; onSale: boolean; access: ProductDetail['access']; tier: Tier | null;
    upgradePrice: number | null; inCart: boolean; inCartTier: Tier | null; files: number; hasGuide: boolean; hasPrivateLink: boolean;
    releases: { version: string; date: string }[];
    /** The seller's own product: its status and where to finish it (files, cover, publish). */
    status: string; manageUrl: string | null;
  };
  cartCount: number | null;
  /** null: not signed in; false: the key may only read. */
  canBuy: boolean | null;
};
export type CartView = {
  kind: 'cart';
  lines: (cart.CartLine & { image: string | null; url: string })[];
  total: number; buyable: number; canBuy: boolean;
};
export type OrderView = {
  kind: 'order';
  id: string; status: string; total: number; createdAt: string; items: { title: string; price: number }[];
  /** Transfer instructions while the order waits for payment. */
  payment: { code: string; bank: string; bankName: string; accountNumber: string; accountName: string; qr: string; holdUntil: string | null; reported: boolean } | null;
  ordersUrl: string;
};
/** new_product: the "Đăng sản phẩm mới" form. */
export type ProductComposeView = {
  kind: 'product-compose'; title: string;
  categories: { slug: string; label: string }[];
  priceMin: number; titleMax: number; summaryMax: number;
  /** The site can take payments; without it only free products can go on sale. */
  paymentReady: boolean;
};

const UI_SCHEMA = (kind: string) => ({ type: 'object', properties: { kind: { type: 'string', enum: [kind] } }, required: ['kind'] });
const price = (n: number) => (n > 0 ? formatVnd(n) : 'Miễn phí');
const priceLine = (p: { price: number; fullPrice: number | null }) =>
  p.fullPrice !== null ? `Gói Thường ${p.price > 0 ? formatVnd(p.price) : 'miễn phí'} · Gói Full ${formatVnd(p.fullPrice)} (kèm mọi bản cập nhật)` : price(p.price);

const toView = (p: ProductCard): Card => ({
  id: p.id, slug: p.slug, title: p.title, summary: p.summary, categoryLabel: p.categoryLabel, price: p.price, fullPrice: p.fullPrice,
  image: imageUrl(p.coverImage), seller: p.seller.name, sales: p.sales, isNew: p.isNew, url: productUrl(p.slug),
});

const cartCount = (viewer: Viewer | null) => (viewer ? cart.getCartCount(viewer.id) : Promise.resolve(null));

/** A product the caller may see, by slug, id or https://lenote.dev/shop/… URL. */
async function findProduct(viewer: Viewer | null, ref: string) {
  const slug = slugFrom(ref, 'shop');
  const byId = await db.product.findUnique({ where: { id: slug }, select: { slug: true } });
  const p = await getProductDetail(byId?.slug ?? slug, viewer?.id);
  if (!p) throw new ToolInputError(`Không tìm thấy sản phẩm "${ref}". Dùng search_products để tìm.`);
  return p;
}

async function productResult(viewer: Viewer | null, p: ProductDetail, lead = '') {
  const view: ProductView = {
    kind: 'product',
    product: {
      ...toView(p), contentHtml: renderMarkdown(p.description), version: p.version, onSale: p.onSale, access: p.access, tier: p.tier,
      upgradePrice: p.upgradePrice, inCart: p.inCart, inCartTier: p.inCartTier, files: p.files.length, hasGuide: p.hasGuide, hasPrivateLink: p.hasPrivateLink,
      releases: p.releases.slice(0, 5).map(r => ({ version: r.version, date: r.createdAt })),
      status: p.status, manageUrl: p.access === 'owner' ? `${SITE_URL}/shop/manage/${p.id}` : null,
    },
    cartCount: await cartCount(viewer),
    canBuy: viewer ? viewer.keyCanWrite : null,
  };
  const own = p.access === 'owner' ? 'Đây là sản phẩm của bạn.' : p.access === 'buyer' ? `Bạn đã mua (${p.tier === 'STANDARD' ? 'gói Thường' : 'đầy đủ'}); tải file và xem hướng dẫn tại ${productUrl(p.slug)}.` : p.inCart ? 'Đang có trong giỏ hàng.' : '';
  const trial = p.trial && p.trial.state !== 'ended' ? `Dùng thử ${p.trialDays} ngày, chưa cần mua: đăng nhập và tải tại ${productUrl(p.slug)}.` : '';
  const body = [
    `${lead}# ${p.title}`, '',
    `- URL: ${productUrl(p.slug)}`,
    `- Người bán: ${p.seller.name} · Danh mục: ${p.categoryLabel}${p.version ? ` · Phiên bản: ${p.version}` : ''} · ${p.sales} lượt mua`,
    `- Giá: ${priceLine(p)}`,
    `- id: ${p.id}${own ? `\n- ${own}` : ''}${trial ? `\n- ${trial}` : ''}`, '',
    p.summary, '', '## Mô tả', '', clip(p.description, 60_000),
    p.releases.length ? `\n## Lịch sử phiên bản\n\n${p.releases.slice(0, 10).map(r => `### ${r.version} · ${day(new Date(r.createdAt))}\n\n${clip(r.notes, 2000)}`).join('\n\n')}` : '',
  ].join('\n').trimEnd();
  return { ...text(body), structuredContent: view };
}

async function cartResult(viewer: Viewer, lead = '') {
  const lines = await cart.getCart(viewer.id);
  const buyable = lines.filter(l => !l.blocked);
  const total = buyable.reduce((n, l) => n + l.price, 0);
  const view: CartView = {
    kind: 'cart', total, buyable: buyable.length, canBuy: viewer.keyCanWrite,
    lines: lines.map(l => ({ ...l, image: imageUrl(l.coverImage), url: productUrl(l.slug) })),
  };
  const tier = (l: cart.CartLine) => (l.tiered ? (l.upgrade ? ' (nâng cấp lên Full)' : l.tier === 'FULL' ? ' (gói Full)' : ' (gói Thường)') : '');
  const body = lines.length
    ? `${lead}# Giỏ hàng\n\n${lines.map((l, i) => `${i + 1}. ${l.title}${tier(l)} · ${price(l.price)} · bởi ${l.sellerName}${l.blocked ? ` · ${l.blocked}, sẽ không được thanh toán` : ''} (slug: ${l.slug})`).join('\n')}\n\nTổng: ${formatVnd(total)} cho ${buyable.length} sản phẩm. Chỉ gọi checkout khi người dùng muốn đặt hàng.`
    : `${lead}Giỏ hàng đang trống.`;
  return { ...text(body), structuredContent: view };
}

async function orderResult(viewer: Viewer, orderId: string, lead = '') {
  const o = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, buyerId: true, status: true, total: true, paymentCode: true, paymentReportedAt: true, createdAt: true, items: { select: { title: true, price: true } } },
  });
  if (!o || o.buyerId !== viewer.id) throw new ToolInputError('Không tìm thấy đơn hàng của bạn.');
  const pay = o.status === 'AWAITING_PAYMENT' || (o.status === 'CANCELLED' && o.paymentCode) ? await cart.getOrderPayment(viewer.id, o.id) : null;
  const p = pay && pay.success ? pay.payment : null;
  const bank = p ? bankOf(p.account.bankBin) : null;
  const view: OrderView = {
    kind: 'order', id: o.id, status: o.status, total: o.total, createdAt: o.createdAt.toISOString(), items: o.items,
    payment: p ? {
      code: p.code, bank: bank?.short ?? p.account.bankBin, bankName: bank?.name ?? '', accountNumber: p.account.accountNumber, accountName: p.account.accountName,
      qr: vietQrUrl(p.account, p.amount, p.code), holdUntil: p.holdUntil, reported: p.reported,
    } : null,
    ordersUrl: `${SITE_URL}/orders`,
  };
  const items = o.items.map(i => `- ${i.title}: ${price(i.price)}`).join('\n');
  const body = o.status === 'PAID'
    ? `${lead}Đơn hàng đã hoàn tất, sản phẩm đã vào thư viện của người dùng.\n\n${items}\n\nTải file và xem hướng dẫn: ${view.ordersUrl}`
    : p
      ? `${lead}Đơn hàng ${p.code} · ${formatVnd(o.total)} đang chờ thanh toán.\n\n${items}\n\nChuyển khoản tới ${view.payment!.bank} ${p.account.accountNumber} (${p.account.accountName}), số tiền ${formatVnd(p.amount)}, nội dung đúng "${p.code}".${p.reported ? ' Người dùng đã báo chuyển khoản; quản trị viên đang đối chiếu.' : ' Sau khi chuyển, người dùng bấm "Tôi đã chuyển khoản" (hoặc gọi report_payment).'}\nĐơn hàng: ${view.ordersUrl}`
      : `${lead}Đơn hàng này không còn chờ thanh toán (${o.status}). ${view.ordersUrl}`;
  return { ...text(body), structuredContent: view };
}

const needsWrite = (viewer: Viewer) => {
  if (!viewer.keyCanWrite) throw new ToolInputError('Khóa kết nối này chỉ được đọc, không mua hàng được. Tạo khóa có quyền ghi hoặc mua trên Lenote.');
};
const fail = (r: { success: boolean; error?: string }) => { if (!r.success) throw new ToolInputError(r.error ?? 'Không thực hiện được.'); };

export function shopTools(viewer: Viewer | null): Tool[] {
  const searchProducts: Tool = {
    name: 'search_products',
    title: 'Tìm sản phẩm',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('products'),
    description: 'Tìm sản phẩm đang bán trong cửa hàng Lenote. Lọc theo danh mục bằng slug; slug sai sẽ trả về danh sách danh mục hiện có.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Từ khóa trong tên hoặc mô tả ngắn.' },
        category: { type: 'string', description: 'Slug danh mục, ví dụ "template". Bỏ trống để tìm mọi danh mục.' },
        limit: { type: 'integer', minimum: 1, maximum: 30, default: 12 },
      },
      additionalProperties: false,
    },
    async run(args) {
      const query = optString(args, 'query', 100) ?? null;
      const category = optString(args, 'category', 40);
      if (category) {
        const cats = await getVisibleCategories();
        if (!cats.some(c => c.slug === category)) throw new ToolInputError(`Danh mục không hợp lệ: ${category}. Danh mục hiện có: ${cats.map(c => `${c.slug} (${c.label})`).join(', ')}.`);
      }
      const limit = optInt(args, 'limit', 1, 30, 12);
      const rows = await db.product.findMany({
        where: {
          status: 'PUBLISHED', seller: { status: 'ACTIVE', canSell: true },
          ...(category && { category }),
          ...(query && { OR: [{ title: { contains: query, mode: 'insensitive' } }, { summary: { contains: query, mode: 'insensitive' } }] }),
        },
        orderBy: { publishedAt: 'desc' },
        take: limit,
        select: cardSelect,
      });
      const lookup = await getCategoryLookup();
      const cards = rows.map(r => toCard(r, lookup));
      const view: ProductsView = { kind: 'products', query, products: cards.map(toView), cartCount: await cartCount(viewer), canSell: !!viewer?.canSell && viewer.keyCanWrite };
      if (cards.length === 0) return { ...text(query || category ? 'Không có sản phẩm nào khớp.' : 'Cửa hàng chưa có sản phẩm nào.'), structuredContent: view };
      return {
        ...text(cards.map((p, i) => [
          `${i + 1}. ${p.title}`,
          `   slug: ${p.slug} · ${p.categoryLabel} · ${p.seller.name} · ${priceLine(p)}`,
          `   ${clip(p.summary, 240)}`,
          `   ${productUrl(p.slug)}`,
        ].join('\n')).join('\n\n')),
        structuredContent: view,
      };
    },
  };

  const getProduct: Tool = {
    name: 'get_product',
    title: 'Xem sản phẩm',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('product'),
    description: 'Thông tin một sản phẩm: mô tả, giá các gói, phiên bản và lịch sử cập nhật; khi đã kết nối tài khoản thì kèm việc bạn đã mua hay đã có trong giỏ. Không bao gồm file tải về hay hướng dẫn riêng cho người mua.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'Slug (từ search_products), id hoặc URL https://lenote.dev/shop/…' } },
      required: ['slug'],
      additionalProperties: false,
    },
    async run(args) {
      return productResult(viewer, await findProduct(viewer, reqString(args, 'slug', 400)));
    },
  };

  if (!viewer) return [searchProducts, getProduct];

  const tierArg = { type: 'string', enum: ['STANDARD', 'FULL'], description: 'Gói, với sản phẩm có hai gói: STANDARD (Thường) hoặc FULL (kèm mọi bản cập nhật). Mặc định FULL.' };

  const getCart: Tool = {
    name: 'get_cart',
    title: 'Giỏ hàng',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('cart'),
    annotations: { readOnlyHint: true },
    description: 'Giỏ hàng của tài khoản đang kết nối trên Lenote: sản phẩm, gói, giá và tổng tiền.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() { return cartResult(viewer); },
  };

  const addToCart: Tool = {
    name: 'add_to_cart',
    title: 'Thêm vào giỏ',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('cart'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Thêm một sản phẩm (hoặc đổi gói) vào giỏ hàng của người dùng. Chưa mua: chỉ checkout mới tạo đơn.',
    inputSchema: {
      type: 'object',
      properties: { product: { type: 'string', description: 'Slug, id hoặc URL sản phẩm.' }, tier: tierArg },
      required: ['product'],
      additionalProperties: false,
    },
    async run(args) {
      needsWrite(viewer);
      const p = await findProduct(viewer, reqString(args, 'product', 400));
      const tier = (optString(args, 'tier', 10) === 'STANDARD' ? 'STANDARD' : 'FULL') as Tier;
      fail(await cart.addToCart(viewer.id, p.id, tier));
      return cartResult(viewer, `Đã thêm "${p.title}" vào giỏ.\n\n`);
    },
  };

  const removeFromCart: Tool = {
    name: 'remove_from_cart',
    title: 'Bỏ khỏi giỏ',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('cart'),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Bỏ một sản phẩm khỏi giỏ hàng.',
    inputSchema: { type: 'object', properties: { product: { type: 'string', description: 'Slug, id hoặc URL sản phẩm.' } }, required: ['product'], additionalProperties: false },
    async run(args) {
      needsWrite(viewer);
      const ref = reqString(args, 'product', 400);
      const slug = slugFrom(ref, 'shop');
      const p = await db.product.findFirst({ where: { OR: [{ id: slug }, { slug }] }, select: { id: true, title: true } });
      if (!p) throw new ToolInputError(`Không tìm thấy sản phẩm "${ref}".`);
      fail(await cart.removeFromCart(viewer.id, p.id));
      return cartResult(viewer, `Đã bỏ "${p.title}" khỏi giỏ.\n\n`);
    },
  };

  const checkout: Tool = {
    name: 'checkout',
    title: 'Đặt hàng',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('order'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Đặt hàng mọi sản phẩm mua được trong giỏ, thành một đơn. Đơn có phí trả bằng chuyển khoản (trả về số tài khoản, số tiền, nội dung và mã QR); đơn miễn phí vào thư viện ngay. Chỉ gọi khi người dùng đã xem giỏ và nói rõ muốn đặt hàng.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      needsWrite(viewer);
      const r = await cart.checkout(viewer.id);
      if (!r.success) throw new ToolInputError(r.error);
      return orderResult(viewer, r.orderId, 'Đã tạo đơn hàng.\n\n');
    },
  };

  const claimFree: Tool = {
    name: 'claim_free_product',
    title: 'Nhận sản phẩm miễn phí',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('product'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Nhận một sản phẩm miễn phí vào thư viện của người dùng, không qua giỏ hàng.',
    inputSchema: { type: 'object', properties: { product: { type: 'string', description: 'Slug, id hoặc URL sản phẩm.' } }, required: ['product'], additionalProperties: false },
    async run(args) {
      needsWrite(viewer);
      const p = await findProduct(viewer, reqString(args, 'product', 400));
      fail(await cart.claimFreeProduct(viewer.id, p.id));
      return productResult(viewer, await findProduct(viewer, p.slug), `Đã thêm "${p.title}" vào thư viện.\n\n`);
    },
  };

  const getOrder: Tool = {
    name: 'get_order',
    title: 'Xem đơn hàng',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('order'),
    annotations: { readOnlyHint: true },
    description: 'Một đơn hàng của người dùng: trạng thái và, nếu đang chờ, hướng dẫn chuyển khoản. Bỏ trống order để xem đơn mới nhất.',
    inputSchema: { type: 'object', properties: { order: { type: 'string', description: 'Id đơn hoặc mã chuyển khoản (ví dụ LS7K4Q9X).' } }, additionalProperties: false },
    async run(args) {
      const ref = optString(args, 'order', 60);
      const o = await db.order.findFirst({
        where: { buyerId: viewer.id, ...(ref && { OR: [{ id: ref }, { paymentCode: ref.toUpperCase() }] }) },
        orderBy: { createdAt: 'desc' }, select: { id: true },
      });
      if (!o) throw new ToolInputError(ref ? `Không tìm thấy đơn "${ref}".` : 'Bạn chưa có đơn hàng nào.');
      return orderResult(viewer, o.id);
    },
  };

  const reportPayment: Tool = {
    name: 'report_payment',
    title: 'Báo đã chuyển khoản',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('order'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Báo rằng người dùng đã chuyển khoản cho một đơn: đơn không bị hủy vì quá hạn và quản trị viên được báo để đối chiếu. Chỉ gọi khi người dùng xác nhận đã chuyển.',
    inputSchema: { type: 'object', properties: { order: { type: 'string', description: 'Id đơn hàng.' } }, required: ['order'], additionalProperties: false },
    async run(args) {
      needsWrite(viewer);
      const id = reqString(args, 'order', 60);
      const r = await cart.reportOrderPayment(viewer.id, id);
      if (!r.success) throw new ToolInputError(r.error);
      return orderResult(viewer, id, r.late ? 'Đã ghi nhận. Đơn đã quá hạn nên quản trị viên sẽ đối chiếu rồi mở khóa sản phẩm.\n\n' : 'Đã báo chuyển khoản. Quản trị viên sẽ đối chiếu, sản phẩm mở khóa ngay khi xác nhận.\n\n');
    },
  };

  const buyerTools = [searchProducts, getProduct, getCart, addToCart, removeFromCart, checkout, claimFree, getOrder, reportPayment];
  if (!viewer.canSell || !viewer.keyCanWrite) return buyerTools;

  // Selling: open the form, or create the draft (from the form, or written by Claude). Files, the cover
  // and "Đăng bán" stay on Lenote's product editor, which handles uploads.
  const newProduct: Tool = {
    name: 'new_product',
    title: 'Đăng sản phẩm mới',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('product-compose'),
    annotations: { readOnlyHint: true },
    description: 'Mở khung "Đăng sản phẩm mới" để người bán tự nhập tên, danh mục, mô tả ngắn và giá, rồi tạo bản nháp hoặc nhờ bạn viết mô tả. Dùng khi người dùng muốn bán một sản phẩm mà chưa đưa đủ thông tin; nếu đã đủ thì dùng create_product_draft.',
    inputSchema: { type: 'object', properties: { title: { type: 'string', description: 'Tên gợi ý, điền sẵn (tuỳ chọn).' } }, additionalProperties: false },
    async run(args) {
      const view: ProductComposeView = {
        kind: 'product-compose', title: optString(args, 'title', TITLE_MAX) ?? '',
        categories: (await getVisibleCategories()).map(c => ({ slug: c.slug, label: c.label })),
        priceMin: PRICE_MIN, titleMax: TITLE_MAX, summaryMax: SUMMARY_MAX, paymentReady: !!(await getPaymentAccount()),
      };
      return { ...text('Đã mở khung "Đăng sản phẩm mới". Người dùng sẽ tự điền; nếu họ nhờ bạn viết mô tả, bạn sẽ nhận được yêu cầu kèm thông tin sản phẩm.'), structuredContent: view };
    },
  };

  const createDraft: Tool = {
    name: 'create_product_draft',
    title: 'Tạo bản nháp sản phẩm',
    ui: ARTICLE_UI,
    outputSchema: UI_SCHEMA('product'),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Tạo sản phẩm mới ở dạng bản nháp (chưa ai thấy) trong cửa hàng Lenote của người dùng. Sau đó người dùng tải file, ảnh bìa và bấm "Đăng bán" trên Lenote (link trả về). Giá tính bằng đồng: 0 = miễn phí, có phí thì tối thiểu ${PRICE_MIN.toLocaleString('vi-VN')}đ. Cho người dùng xem lại nội dung trước khi tạo.`,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: `Tên sản phẩm, 3–${TITLE_MAX} ký tự.` },
        summary: { type: 'string', description: `Mô tả ngắn, 10–${SUMMARY_MAX} ký tự.` },
        category: { type: 'string', description: 'Slug danh mục (danh mục hiện có nằm trong lỗi nếu slug sai).' },
        price: { type: 'integer', minimum: 0, description: 'Giá (gói Thường nếu có full_price), đồng.' },
        full_price: { type: 'integer', description: 'Giá gói Full (kèm mọi bản cập nhật), cao hơn price. Bỏ trống nếu chỉ một gói.' },
        trial_days: { type: 'integer', minimum: 1, maximum: 90, description: 'Số ngày dùng thử miễn phí, cho sản phẩm có kiểm tra bản quyền qua /api/shop/license (plugin, MCP chạy trên máy người dùng). Bỏ trống nếu không cho dùng thử.' },
        description: { type: 'string', description: 'Mô tả chi tiết bằng Markdown (cần ít nhất 30 ký tự để đăng bán).' },
        version: { type: 'string', description: 'Phiên bản, ví dụ 1.0.0.' },
        install_guide: { type: 'string', description: 'Hướng dẫn cài đặt (Markdown), chỉ người mua thấy.' },
        private_link: { type: 'string', description: 'Link https riêng cho người mua (repo, trang cài đặt).' },
      },
      required: ['title', 'summary', 'category', 'price'],
      additionalProperties: false,
    },
    async run(args) {
      const category = reqString(args, 'category', 40);
      const cats = await getVisibleCategories();
      if (!cats.some(c => c.slug === category)) throw new ToolInputError(`Danh mục không hợp lệ: ${category}. Danh mục hiện có: ${cats.map(c => `${c.slug} (${c.label})`).join(', ')}.`);
      const res = await createProduct(viewer.id, {
        title: reqString(args, 'title', 200), summary: reqString(args, 'summary', 1000), category,
        description: optString(args, 'description', 20_000) ?? '', price: args.price as number,
        fullPrice: args.full_price === undefined || args.full_price === null ? null : (args.full_price as number),
        trialDays: typeof args.trial_days === 'number' ? args.trial_days : null,
        coverImage: null, version: optString(args, 'version', 20) ?? '', installGuide: optString(args, 'install_guide', 20_000) ?? '', privateLink: optString(args, 'private_link', 500) ?? '',
      });
      if (!res.success) throw new ToolInputError(res.error);
      const p = await findProduct(viewer, res.slug);
      const left = publishBlocker({ description: p.description, price: p.price, fullPrice: p.fullPrice, files: 0, installGuide: p.installGuide, privateLink: p.privateLink }, !!(await getPaymentAccount()));
      return productResult(viewer, p,
        `Đã tạo bản nháp sản phẩm "${p.title}" (id: ${p.id}). Hoàn tất trên Lenote (tải file, ảnh bìa, rồi Đăng bán): ${SITE_URL}/shop/manage/${p.id}${left ? `\nCòn thiếu để đăng bán: ${left}` : ''}\n\n`);
    },
  };

  return [...buyerTools, newProduct, createDraft];
}
