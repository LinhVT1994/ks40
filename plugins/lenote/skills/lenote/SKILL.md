---
name: lenote
description: Tra cứu kiến thức trên Lenote (lenote.dev) — bài viết, thuật ngữ chuyên ngành và công cụ (MCP server, plugin) bằng tiếng Việt. Dùng khi người dùng nhắc tới Lenote hoặc một link lenote.dev, hỏi nghĩa một thuật ngữ chuyên ngành (CNTT, xây dựng & BIM, tài chính, y tế...), muốn tìm bài hướng dẫn tiếng Việt, hoặc tìm MCP server / plugin để mua.
---

# Lenote

Lenote là nền tảng bài viết, từ điển thuật ngữ và cửa hàng công cụ tiếng Việt. Plugin này kết nối MCP server `lenote`. Không có khóa thì chỉ đọc nội dung công khai; đặt biến môi trường `LENOTE_API_KEY` (tạo trong Cài đặt → MCP & API trên lenote.dev) để dùng tài khoản: đọc bài theo quyền, xem bài của mình và viết bài.

## Công cụ

| Việc cần làm | Công cụ |
| --- | --- |
| Tìm bài theo từ khóa / chủ đề, hoặc xem bài mới | `search_articles` (`query`, `topic`, `limit`) |
| Đọc một bài (slug hoặc link `lenote.dev/article/...`) | `get_article` |
| Xem các chủ đề và slug | `list_topics` |
| Tra thuật ngữ | `search_glossary`, rồi `get_glossary_term` |
| Tìm MCP server, plugin, template, script | `search_products` (`category`: mcp, plugin, template, script, other) |
| Xem giá, mô tả, lịch sử phiên bản của sản phẩm | `get_product` |
| Tài khoản đang kết nối và quyền | `get_my_account` (chỉ khi có khóa) |
| Bài của tôi (nháp, chờ duyệt, bị từ chối) | `list_my_articles`, `get_my_article` |
| Viết bài | `create_article_draft` → `update_article_draft` → `submit_article` (khóa phải có quyền viết) |

## Cách dùng tốt

- Người dùng dán link `lenote.dev/...`: gọi thẳng `get_article`, `get_glossary_term` hoặc `get_product` với link đó.
- Hỏi nghĩa một thuật ngữ: thử `search_glossary` trước; nếu không có, tìm bài liên quan bằng `search_articles`.
- Muốn lọc theo ngành: gọi `list_topics` để lấy slug, rồi `search_articles` với `topic`.
- Bài **dành cho hội viên** chỉ có tóm tắt: nói rõ điều đó và đưa link để người dùng đọc trên web, đừng tự bịa phần còn lại.
- Luôn dẫn link gốc trên lenote.dev khi trích hoặc tóm tắt nội dung.
- Sản phẩm: chỉ có thông tin công khai; việc mua và tải file làm trên web (link trong kết quả).

## Viết bài

- Viết nội dung bằng Markdown, dùng `##` cho các mục; không lặp lại tiêu đề bài ở đầu `content`. Viết tiếng Việt có dấu, rõ ràng, có ví dụ.
- Chọn chủ đề bằng `list_topics` (ưu tiên chủ đề con), thêm `summary` 1–2 câu và vài `tags`.
- `create_article_draft` chỉ tạo bản nháp. Đưa link sửa trên web cho người dùng xem lại.
- **Chỉ gọi `submit_article` khi người dùng đã đồng ý gửi duyệt.** Bài lên trang sau khi quản trị viên duyệt.
- Bài bị từ chối: đọc lý do trong `list_my_articles`, sửa bằng `update_article_draft`, hỏi người dùng rồi gửi lại.

