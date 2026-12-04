---
name: phan-tich
description: Xem hiệu suất các bài đã đăng của người dùng trên Lenote (lượt xem, người đọc, thích, bình luận, nguồn truy cập) và gợi ý nên làm gì tiếp. Dùng khi người dùng hỏi "bài nào nhiều view", "thống kê bài viết", "phân tích bài của tôi".
argument-hint: "[7 | 30 | 90 ngày] [tên bài]"
---

# Phân tích bài viết

Yêu cầu: $ARGUMENTS

1. Gọi `get_writing_analytics` với `days` là 7, 30 hoặc 90 (mặc định 30). Nếu người dùng nêu một bài, lấy `id` bài bằng `list_my_articles` rồi truyền `article`.
2. Tóm tắt trong vài dòng:
   - tổng lượt xem so với kỳ trước, số người đọc, số đăng ký mới;
   - 3 bài tốt nhất và 1–2 bài yếu nhất;
   - nguồn truy cập và thiết bị chính.
3. Đưa 2–3 gợi ý **cụ thể**, dựa trên số liệu chứ không nói chung chung. Ví dụ:
   - bài nhiều xem nhưng tỉ lệ đọc hết thấp: viết lại phần mở đầu;
   - bài có bình luận chưa trả lời: chạy `/lenote:tra-loi-binh-luan`;
   - chủ đề đang hút người đọc: chạy `/lenote:viet-bai` để viết tiếp.
4. Chỉ đọc số liệu, không sửa bài nào.
