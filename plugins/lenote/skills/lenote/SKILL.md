---
name: lenote
description: Tra cứu kiến thức trên Lenote (lenote.dev) — bài viết, thuật ngữ chuyên ngành và cửa hàng sản phẩm của các tác giả, bằng tiếng Việt. Dùng khi người dùng nhắc tới Lenote hoặc một link lenote.dev, hỏi nghĩa một thuật ngữ chuyên ngành (CNTT, xây dựng & BIM, tài chính, y tế...), muốn tìm bài hướng dẫn tiếng Việt, hoặc tìm sản phẩm để mua.
---

# Lenote

Lenote là nền tảng bài viết, từ điển thuật ngữ và cửa hàng công cụ tiếng Việt. Plugin này kết nối MCP server `lenote` bằng tài khoản Lenote: lần đầu, người dùng gõ `/mcp`, chọn `lenote` → Authenticate, đăng nhập lenote.dev trên trình duyệt và bấm Cho phép. Sau đó đọc bài theo quyền tài khoản, xem bài của mình và viết bài. Nếu công cụ `lenote` chưa có hoặc báo cần xác thực, hướng dẫn người dùng làm bước trên.

## Công cụ

| Việc cần làm | Công cụ |
| --- | --- |
| Tìm bài theo từ khóa / chủ đề, hoặc xem bài mới | `search_articles` (`query`, `topic`, `limit`) |
| Đọc một bài (slug hoặc link `lenote.dev/article/...`) | `get_article` |
| Xem các chủ đề và slug | `list_topics` |
| Tra thuật ngữ | `search_glossary`, rồi `get_glossary_term` |
| Tìm sản phẩm trong cửa hàng | `search_products` (`category`: slug danh mục; slug sai sẽ trả về danh sách danh mục hiện có) |
| Xem giá, mô tả, lịch sử phiên bản của sản phẩm | `get_product` |
| Tài khoản đang kết nối và quyền | `get_my_account` |
| Bài của tôi (nháp, chờ duyệt, bị từ chối) | `list_my_articles`, `get_my_article` |
| Viết bài | `create_article_draft` → `update_article_draft` → `submit_article` (cần cho phép quyền viết khi đăng nhập) |
| Tải ảnh lên (link công khai hoặc ảnh nhỏ base64) | `upload_image` (`url` hoặc `data`, `alt`) |
| Gửi file ảnh trong máy bằng curl (mọi cỡ, tới 50MB) | `create_image_upload_link` |
| Đặt ảnh bìa, ảnh thẻ bài cho bản nháp | `set_article_cover` (`use_as`: both, cover, thumbnail) |
| Đăng ngay, không qua duyệt (chỉ quản trị viên) | `publish_article` (`audience`: PUBLIC, MEMBERS, PREMIUM) |
| Sửa title, meta description, ảnh chia sẻ, canonical | `update_article_seo` (quản trị viên sửa được cả bài đã đăng) |
| Hiệu suất bài đã đăng | `get_writing_analytics` (`days`: 7, 30, 90; `article`) |
| Đọc và đăng bình luận | `list_comments`, `post_comment` (`reply_to` để trả lời) |
| Quản lý bình luận trên bài của mình | `manage_comments`, `moderate_comment` |
| Đưa bình luận nháp cho người dùng duyệt trong khung | `propose_comment_replies` |

## Lệnh nhanh

| Lệnh | Việc làm |
| --- | --- |
| `/lenote:bai-cua-toi` | Danh sách bài của tôi và việc cần làm tiếp |
| `/lenote:viet-bai <chủ đề>` | Viết bài, lưu nháp, sửa theo góp ý, gửi duyệt khi đồng ý |
| `/lenote:dang-bai <file.md>` | Đăng bài có sẵn (file, nội dung dán vào) kèm ảnh và ảnh bìa |
| `/lenote:tra-loi-binh-luan` | Soạn trả lời cho bình luận chưa trả lời, duyệt rồi đăng |
| `/lenote:binh-luan <link bài>` | Soạn bình luận cho một bài, duyệt rồi đăng |
| `/lenote:phan-tich` | Hiệu suất bài viết và gợi ý |

**Bình luận hiện công khai và báo cho người khác: chỉ gọi `post_comment` sau khi người dùng đã duyệt nội dung.**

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
- Quản trị viên có `publish_article`: bài lên trang ngay và người theo dõi được báo, nên **chỉ gọi khi người dùng đã xem bản nháp và đồng ý đăng**, và hỏi ai được đọc (`audience`) nếu họ chưa nói.
- Bài bị từ chối: đọc lý do trong `list_my_articles`, sửa bằng `update_article_draft`, hỏi người dùng rồi gửi lại.

## Viết chuẩn SEO

Kết quả `create_article_draft`, `update_article_draft`, `get_my_article` có mục **SEO**: sửa hết các mục [Cần sửa] và càng nhiều [Nên sửa] càng tốt trước khi gửi duyệt hoặc đăng.

- **Từ khóa chính**: chọn 1 cụm người đọc hay tìm (ví dụ "Revit API cho người mới"), đặt trong tiêu đề, `summary`, `slug`, đoạn mở đầu và ít nhất một tiêu đề `##`.
- **Tiêu đề**: 30–65 ký tự, rõ lợi ích, không giật tít.
- **`summary`** (meta description): 110–160 ký tự, có từ khóa, nói rõ người đọc nhận được gì.
- **`slug`**: không dấu, 3–8 từ, ví dụ `revit-api-cho-nguoi-moi`.
- **Cấu trúc**: không dùng `#` (trang đã có H1); chia bằng `##`, mục con `###`; đoạn ngắn, có danh sách, bảng, ví dụ code khi hợp.
- **Độ dài**: từ 300 từ trở lên; bài hướng dẫn nên 800–2000 từ và trả lời trọn câu hỏi.
- **Link nội bộ**: 1–3 link tới bài hoặc thuật ngữ liên quan trên Lenote (tìm bằng `search_articles`, `search_glossary`), dạng `[chữ mô tả](https://lenote.dev/article/slug)`.
- **Ảnh**: luôn có alt, ví dụ `![Sơ đồ Revit API](url)`.
- **Thẻ**: 3–8 thẻ sát nội dung.
- Có thể thêm mục `## Câu hỏi thường gặp` với 3–5 câu hỏi ngắn ở cuối bài.

### Title, meta description, Open Graph, canonical

Mặc định trang dùng tiêu đề bài làm `<title>`, `summary` làm meta description, ảnh bìa (hoặc ảnh tạo tự động) làm ảnh chia sẻ, và `https://lenote.dev/article/<slug>` làm canonical. Khi cần khác đi, đặt trong `create_article_draft` / `update_article_draft` / `update_article_seo`:

- `seo_title`: ≤ 60 ký tự, từ khóa ở đầu, không thêm "| Lenote" (trang tự thêm). Dùng khi tiêu đề bài dài hoặc muốn tiêu đề tìm kiếm khác tiêu đề đọc.
- `seo_description`: 110–160 ký tự, khi muốn mô tả tìm kiếm khác `summary`.
- `og_image`: URL https ảnh 1200×630 cho Facebook, Zalo, X, LinkedIn.
- `canonical_url`: **chỉ** khi bài đăng lại từ nơi khác (blog cá nhân, Medium...), trỏ về bản gốc. Bài viết mới thì để trống.
- Chuỗi rỗng xóa giá trị, quay về mặc định. Kết quả công cụ có mục "Hiển thị trên Google / khi chia sẻ" để kiểm tra lại.

