import { SITE_URL } from '@/lib/seo';
import type { ConsultationEmail } from '@/lib/email';
import { completedEmail } from '@/features/consultations/lib/emails';
import { broadcastEmail, digestEmail, notificationEmail } from '@/features/notifications/lib/emails';

/**
 * Sample data for every email the app sends, written like the real call sites (grep `sendConsultationEmail`).
 * Only used by the /dev/emails preview.
 */
type Sample = Omit<ConsultationEmail, 'to'> & { id: string; group: string; sentWhen: string };

const when = '20:00 Thứ Ba, 08/12/2026 (giờ Việt Nam)';
const host = 'Lenote Admin';
const guest = 'TZ ui';
const consult = `${SITE_URL}/consultations`;

export const CONSULTATION_SAMPLES: Sample[] = [
  { id: 'request', group: 'Tư vấn', sentWhen: 'Người tư vấn nhận yêu cầu đặt lịch mới',
    subject: `Yêu cầu tư vấn mới từ ${guest}`, heading: 'Bạn có một yêu cầu tư vấn mới',
    lines: [`**${guest}** muốn trò chuyện với bạn vào **${when}**.`, 'Gói: **Buổi tư vấn**', 'Câu hỏi: Tôi muốn hiểu làm sao để làm AI'],
    ctaUrl: consult, ctaLabel: 'Xem và phản hồi' },
  { id: 'paid', group: 'Tư vấn', sentWhen: 'Admin xác nhận đã nhận tiền của học viên',
    subject: 'Đã nhận thanh toán LNTNKRF7', heading: 'Đã nhận thanh toán',
    lines: [`Chúng tôi đã nhận **100.000đ** cho buổi tư vấn với **${host}** vào **${when}**.`, 'Yêu cầu đã được gửi tới tác giả. Bạn sẽ nhận thông báo khi tác giả xác nhận.'],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'confirmed', group: 'Tư vấn', sentWhen: 'Người tư vấn chấp nhận lịch',
    subject: `Lịch tư vấn với ${host} đã được xác nhận`, heading: 'Lịch tư vấn đã được xác nhận 🎉',
    lines: [`**${host}** đã xác nhận buổi trò chuyện vào **${when}**.`, 'Link họp: **https://meet.google.com/abc-defg-hij**', 'File lịch (.ics) có trong trang Lịch hẹn của bạn.'],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'declined', group: 'Tư vấn', sentWhen: 'Người tư vấn từ chối lịch',
    subject: `${host} không thể nhận lịch tư vấn`, heading: 'Lịch tư vấn chưa thể diễn ra',
    lines: [`**${host}** không thể nhận buổi trò chuyện vào **${when}**.`, 'Lời nhắn: Tuần này mình bận, bạn chọn tuần sau nhé.', 'Khoản thanh toán của bạn sẽ được **hoàn lại**.', 'Bạn có thể chọn một khung giờ khác.'],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'link', group: 'Tư vấn', sentWhen: 'Người tư vấn đổi link họp',
    subject: `Link họp mới cho buổi tư vấn với ${host}`, heading: 'Link họp đã được cập nhật',
    lines: [`Buổi trò chuyện vào **${when}** có link họp mới:`, '**https://zoom.us/j/123456789**'],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'cancelled', group: 'Tư vấn', sentWhen: 'Một bên huỷ lịch',
    subject: `${guest} đã hủy lịch tư vấn`, heading: 'Lịch tư vấn đã bị hủy',
    lines: [`**${guest}** đã hủy buổi trò chuyện vào **${when}**.`, 'Khoản thanh toán của bạn sẽ được **hoàn lại**.'],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'completed', group: 'Tư vấn', sentWhen: 'Người tư vấn bấm “Đánh dấu đã xong”',
    ...completedEmail({ to: '', hostName: host, when }) },
  { id: 'unpaid', group: 'Thanh toán', sentWhen: 'Admin không tìm thấy khoản chuyển, huỷ giữ chỗ',
    subject: 'Lịch tư vấn LNTNKRF7 đã bị hủy', heading: 'Chưa nhận được thanh toán',
    lines: ['Chúng tôi chưa tìm thấy khoản chuyển với nội dung **LNTNKRF7**, nên chỗ giữ **đã được hủy**.', 'Lý do: Không thấy giao dịch sau 24 giờ', 'Nếu bạn đã chuyển tiền, hãy trả lời email này kèm ảnh chụp giao dịch.'],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'refunded', group: 'Thanh toán', sentWhen: 'Admin hoàn tiền buổi tư vấn',
    subject: 'Đã hoàn tiền LNTNKRF7', heading: 'Đã hoàn tiền',
    lines: [`Chúng tôi đã hoàn **100.000đ** cho buổi tư vấn với **${host}** (mã **LNTNKRF7**) về tài khoản bạn đã dùng để chuyển.`],
    ctaUrl: consult, ctaLabel: 'Xem lịch hẹn' },
  { id: 'monthly', group: 'Thanh toán', sentWhen: 'Admin trả thu nhập theo kỳ tháng (ngày 10 hằng tháng)',
    subject: 'Thu nhập tháng 11/2026: đã chuyển 850.000đ', heading: 'Thu nhập tháng 11/2026 đã được chuyển',
    lines: ['Chúng tôi đã chuyển **850.000đ** vào tài khoản nhận tiền của bạn (số tài khoản kết thúc bằng **6789**).',
      'Tháng 11/2026: **7** buổi tư vấn và sản phẩm, thu nhập **780.000đ** sau phí nền tảng.',
      'Khoản này gồm cả **70.000đ** cộng dồn từ các tháng trước.'],
    ctaUrl: `${SITE_URL}/earnings`, ctaLabel: 'Xem chi tiết thu nhập',
    footer: 'Bạn nhận email này vì có thu nhập từ tư vấn hoặc bán sản phẩm trên Lenote.dev.' },
  { id: 'payout', group: 'Thanh toán', sentWhen: 'Admin trả thu nhập ngoài kỳ (khoản lẻ)',
    subject: 'Đã chuyển 850.000đ thu nhập tư vấn', heading: 'Đã chuyển thu nhập tư vấn',
    lines: ['Chúng tôi đã chuyển **850.000đ** vào tài khoản nhận tiền của bạn.', 'Ghi chú: Thu nhập tháng 11/2026'],
    ctaUrl: `${SITE_URL}/earnings`, ctaLabel: 'Xem thu nhập' },
  { id: 'order', group: 'Cửa hàng', sentWhen: 'Admin xác nhận đơn hàng đã thanh toán',
    subject: 'Đơn hàng LS7K4Q9X đã được xác nhận', heading: 'Sản phẩm đã sẵn sàng',
    lines: ['Chúng tôi đã nhận **299.000đ** cho đơn **LS7K4Q9X**.', 'Bạn có thể tải file và xem hướng dẫn cài đặt trong trang **Đơn hàng**.'],
    ctaUrl: `${SITE_URL}/orders`, ctaLabel: 'Xem đơn hàng' },
  { id: 'release', group: 'Cửa hàng', sentWhen: 'Người bán phát hành bản cập nhật sản phẩm',
    subject: 'Revit MCP Server 1.2.0 đã phát hành', heading: 'Revit MCP Server có bản 1.2.0',
    lines: ['Sản phẩm bạn đã mua vừa có bản cập nhật. Bạn tải bản mới **miễn phí**.', 'Thêm lệnh tạo sheet hàng loạt', 'Sửa lỗi khi mở model lớn'],
    ctaUrl: `${SITE_URL}/shop/revit-mcp`, ctaLabel: 'Tải bản mới' },
  { id: 'digest', group: 'Thông báo', sentWhen: 'Email tóm tắt bài mới (mỗi ngày hoặc mỗi tuần, theo cài đặt)',
    ...digestEmail({ to: '', frequency: 'WEEKLY', articles: [
      { title: 'Claude Opus 4.7: Những cải tiến đáng chú ý', slug: 'claude-opus-47-nhung-cai-tien-dang-chu-y', authorName: 'Linh Vu', readTime: 4,
        image: 'https://lenotestore.blob.core.windows.net/uploads/images/1777343706573-sipw2q.webp',
        summary: 'Opus 4.7 nâng cấp tokenizer và cơ chế adaptive reasoning giúp suy luận ổn định hơn ở các tác vụ agent dài, đồng thời hỗ trợ ảnh tới 2576px cho computer use và đọc tài liệu.' },
      { title: 'Tìm hiểu về Terminal-Bench', slug: 'tim-hieu-ve-terminal-bench', authorName: 'Linh Vu', readTime: 2,
        image: 'https://lenotestore.blob.core.windows.net/uploads/images/1777600690539-jnigdw.webp',
        summary: 'Hành trình của Terminal-Bench, benchmark đo khả năng AI agent làm việc trong terminal, từ khi ra đời đến lần viết lại gần đây.' },
      { title: 'Hướng dẫn viết Markdown', slug: 'huong-dan-viet-markdown', authorName: 'Lenote Admin', readTime: 3,
        image: 'https://lenotestore.blob.core.windows.net/uploads/images/1777613533383-u9a0q0.webp', summary: 'Cú pháp Markdown cơ bản để viết bài trên Lenote: tiêu đề, danh sách, code và bảng.' },
      { title: 'RAG cho tài liệu kỹ thuật tiếng Việt', slug: 'rag-tieng-viet', authorName: 'Ks 4.0', readTime: 12,
        summary: 'Bài không có ảnh bìa sẽ dùng ảnh chia sẻ tự sinh của bài viết.' },
    ] }) },
  { id: 'broadcast', group: 'Tin từ Lenote', sentWhen: 'Admin gửi email cho nhiều người (Studio → Thông báo → Gửi email)',
    ...broadcastEmail({ subject: 'Lenote có cửa hàng sản phẩm', ctaLabel: 'Vào cửa hàng', ctaUrl: '/shop',
      content: 'Chào bạn,\n\nTừ hôm nay bạn mua được **công cụ, mẫu và tài liệu** của các tác giả ngay trên Lenote.\n\n## Có gì trong cửa hàng\n\n- Công cụ cho Revit và AutoCAD\n- Mẫu trang tính, bản vẽ\n- Nhiều sản phẩm có [bản dùng thử miễn phí](/shop)\n\n> Tác giả có thể đăng bán sản phẩm của mình.\n\n/shop/revit-mcp' },
      { '/shop/revit-mcp': { url: `${SITE_URL}/shop/revit-mcp`, title: 'Revit MCP', description: 'Điều khiển Revit bằng AI ngay trong Claude.', image: `${SITE_URL}/og/product/revit-mcp`, site: 'TZ ui · 499.000₫' } }),
    footerLink: { label: 'Hủy nhận email này', url: `${SITE_URL}/unsubscribe` } },
  { id: 'reply', group: 'Thông báo', sentWhen: 'Có người bình luận bài viết hoặc trả lời bình luận (nếu bật)',
    ...notificationEmail({ to: '', kind: 'replies', title: 'TZ ui đã trả lời bình luận của bạn', message: '"Mình cũng gặp lỗi này, bạn thử tắt cache xem sao nhé."', link: '/article/revit-family' }) },
  { id: 'review', group: 'Thông báo', sentWhen: 'Bài viết, buổi tư vấn hoặc sản phẩm được đánh giá (nếu bật)',
    ...notificationEmail({ to: '', kind: 'reviews', title: 'TZ ui đã đánh giá buổi tư vấn 5★', message: 'Anh giải thích rất dễ hiểu, chỉ ra đúng chỗ mình đang vướng khi bắt đầu học AI.', link: '/consultations' }) },
  { id: 'like', group: 'Thông báo', sentWhen: 'Có người thích bài viết (mặc định tắt)',
    ...notificationEmail({ to: '', kind: 'likes', title: 'TZ ui đã thích bài viết của bạn', link: '/article/revit-family' }) },
];
