---
name: bai-cua-toi
description: Xem danh sách bài viết của chính người dùng trên Lenote (bản nháp, chờ duyệt, bị từ chối, đã đăng) và việc cần làm tiếp với từng bài. Dùng khi người dùng hỏi "bài của tôi", "bài nháp của tôi", "bài nào đang chờ duyệt", "bài bị từ chối".
argument-hint: "[nháp | chờ duyệt | bị từ chối | đã đăng]"
---

# Bài viết của tôi

Lọc theo yêu cầu (nếu có): $ARGUMENTS

1. Gọi `list_my_articles`. Nếu người dùng nêu trạng thái thì truyền `status` tương ứng: nháp = `DRAFT`, chờ duyệt = `PENDING`, bị từ chối = `REJECTED`, đã đăng = `PUBLISHED`. Nếu công cụ chưa có hoặc báo cần xác thực, hướng dẫn: gõ `/mcp`, chọn `lenote`, bấm Authenticate.
2. Trình bày theo nhóm trạng thái: tiêu đề, chủ đề, ngày cập nhật hoặc ngày đăng, kèm link. Giữ `id` để dùng tiếp nhưng không cần đọc to cho người dùng.
3. Cuối danh sách, gợi ý **việc cần làm tiếp**, ngắn gọn:
   - Bài **bị từ chối**: nêu lý do và đề nghị sửa (`/lenote:viet-bai sửa <tên bài>`).
   - **Bản nháp**: đề nghị xem lại rồi gửi duyệt.
   - Bài **đã đăng**: đề nghị xem phân tích (`/lenote:phan-tich`) hoặc trả lời bình luận (`/lenote:tra-loi-binh-luan`).
4. Người dùng muốn xem một bài cụ thể thì gọi `get_my_article` với `id` của bài đó.

Không sửa, gửi duyệt hay đăng bài nào trong lệnh này.
