/* Sổ note's landing page words that are also its structured data (prices, questions): one source for both. Pure. */

import { NOTES_PLANS } from '../premium/plan';

/** Premium's prices, in đồng: the plans the subscribe page sells. */
export const NOTES_PRICES = { month: NOTES_PLANS.MONTH.price, year: NOTES_PLANS.YEAR.price } as const;

export const NOTES_TITLE = 'Sổ note: ghi chú online, bảng dán sticky note, Kanban và lịch';
export const NOTES_DESCRIPTION =
  'Ứng dụng ghi chú tiếng Việt miễn phí: dán sticky note lên bảng, vẽ và trang trí, bảng Kanban, lịch, gom highlight khi đọc. Dùng ngay trên trình duyệt, không cần đăng ký.';
export const NOTES_KEYWORDS = [
  'ghi chú online', 'app ghi chú', 'sticky note online', 'bảng dán note', 'giấy nhớ online', 'bảng kanban miễn phí',
  'lịch ghi chú', 'note online tiếng Việt', 'whiteboard online', 'Sổ note', 'Lenote',
];

export const NOTES_FAQ: { q: string; a: string }[] = [
  { q: 'Sổ note có miễn phí không?', a: 'Có. Ghi chú, highlight và một bảng dán note tự do đều miễn phí, không giới hạn số note. Gói Premium mở thêm nhiều bảng, bảng Kanban, bảng lịch và note dán trên mọi trang Lenote.' },
  { q: 'Có cần tạo tài khoản không?', a: 'Không. Bạn mở bảng dán là dùng được ngay, note được lưu trong trình duyệt. Khi đăng nhập bằng tài khoản Lenote, note sẽ được lưu vào tài khoản và theo bạn sang mọi máy.' },
  { q: 'Premium giá bao nhiêu và thanh toán thế nào?', a: `Premium ${NOTES_PRICES.month.toLocaleString('vi-VN')}đ/tháng hoặc ${NOTES_PRICES.year.toLocaleString('vi-VN')}đ/năm. Bạn thanh toán bằng chuyển khoản ngân hàng (quét mã VietQR); Premium được bật ngay khi khoản tiền được xác nhận.` },
  { q: 'Hết hạn Premium thì note của tôi có mất không?', a: 'Không mất gì cả. Bạn trở về gói Miễn phí: bảng đầu tiên vẫn dùng bình thường, các bảng khác vẫn được giữ nguyên và mở lại ngay khi bạn gia hạn.' },
  { q: 'Có đổi được giao diện note không?', a: 'Có 10 phong cách: giấy dán pastel, bảng bần, sổ tay kẻ dòng, bảng phấn, tối giản, vẽ tay, Excalidraw, ngộ nghĩnh, bản vẽ kỹ thuật và pixel 8-bit. Đổi bất cứ lúc nào, miễn phí.' },
  { q: 'Dùng được trên điện thoại không?', a: 'Được. Sổ note chạy trên trình duyệt của máy tính, máy tính bảng và điện thoại, không cần cài ứng dụng.' },
];
