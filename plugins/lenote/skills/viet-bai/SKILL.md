---
name: viet-bai
description: Viết bài mới (hoặc sửa bản nháp) trên Lenote theo chủ đề người dùng đưa ra. Claude viết trọn bài, lưu thành bản nháp, cho người dùng duyệt; sửa theo góp ý; chỉ gửi duyệt hoặc đăng khi người dùng xác nhận. Dùng khi người dùng nói "viết bài về...", "tạo bài mới", "sửa bản nháp".
argument-hint: "<chủ đề hoặc ý tưởng bài viết>"
---

# Viết bài trên Lenote

Yêu cầu: $ARGUMENTS

Bám theo các quy tắc viết và SEO trong skill `lenote`.

## 1. Chuẩn bị
- Gọi `get_my_account` để biết người dùng có quyền viết không và có phải quản trị viên không. Không có quyền viết thì dừng lại và nói rõ lý do.
- Thiếu chủ đề thì hỏi một câu. Nếu chỉ thiếu người đọc hay độ dài thì tự chọn hợp lý, không hỏi.
- Gọi `list_topics` để chọn slug chủ đề, ưu tiên chủ đề con. Gọi `search_articles` để tìm 1–3 bài liên quan làm link nội bộ, và tránh viết trùng một bài đã có.
- Nếu yêu cầu là **sửa** một bài có sẵn: tìm bài bằng `list_my_articles`, đọc bằng `get_my_article`, rồi sang bước 3.

## 2. Viết và lưu bản nháp
- Viết trọn bài bằng Markdown, tiếng Việt có dấu: `##` cho các mục, có ví dụ, đủ dài để trả lời trọn câu hỏi.
- Gọi `create_article_draft` với `title`, `content`, `topic`, `summary`, `tags`.
- Trình bày cho người dùng:
  - tiêu đề, summary và dàn ý (các mục `##`);
  - kết quả kiểm tra SEO, chỉ nêu các mục [Cần sửa] nếu có;
  - link xem và sửa trên web.
- Rồi hỏi: **"Gửi duyệt luôn (hoặc Đăng, nếu là quản trị viên), hay cần sửa gì?"**

## 3. Sửa theo góp ý
- Đọc bản mới nhất bằng `get_my_article`, vì người dùng có thể đã tự sửa trên web. Sau đó sửa bằng `update_article_draft`, chỉ gửi các trường cần đổi.
- Tóm tắt đã đổi gì, rồi hỏi lại như bước 2. Lặp đến khi người dùng hài lòng.

## 4. Gửi đi (chỉ khi người dùng đồng ý rõ ràng)
- Người viết: gọi `submit_article`. Bài chỉ lên trang sau khi quản trị viên duyệt.
- Quản trị viên: gọi `publish_article`. Hỏi ai được đọc (`audience`: PUBLIC, MEMBERS hoặc PREMIUM) nếu người dùng chưa nói.
- Câu "ok", "được" khi bạn vừa hỏi ở bước 2 được tính là đồng ý. Ngoài trường hợp đó, **không bao giờ tự gửi duyệt hay tự đăng**.
