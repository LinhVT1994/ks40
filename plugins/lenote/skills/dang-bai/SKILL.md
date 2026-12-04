---
name: dang-bai
description: Đăng một bài người dùng đã có sẵn lên Lenote, kèm ảnh: từ file Markdown hoặc văn bản trong máy, nội dung dán vào chat, hoặc công việc vừa làm trong phiên. Claude chuẩn hoá nội dung, tải ảnh lên, đặt ảnh bìa, lưu bản nháp, cho xem trước; chỉ gửi duyệt hoặc đăng khi người dùng đồng ý. Dùng khi người dùng nói "đăng bài này", "đăng file ... lên Lenote", "up bài lên Lenote", "đăng lại bài ...".
argument-hint: "<đường dẫn file .md, hoặc để trống rồi dán nội dung>"
---

# Đăng bài lên Lenote

Nguồn bài: $ARGUMENTS

Bám theo các quy tắc viết và SEO trong skill `lenote`. Khác với `/lenote:viet-bai`, ở đây bài là **của người dùng**: giữ ý, giọng văn và cấu trúc của họ. Chỉ sửa định dạng, lỗi chính tả rõ ràng và phần SEO. Muốn viết lại câu chữ thì hỏi trước.

## 1. Chuẩn bị
- Gọi `get_my_account`. Không có quyền viết thì dừng và nói rõ lý do, theo đúng câu công cụ trả về. Ghi nhớ người dùng có phải quản trị viên không.
- Lấy nội dung bài:
  - Có đường dẫn file: đọc file. Ảnh trong bài được tính theo đường dẫn tương đối so với thư mục của file.
  - Không có: dùng nội dung người dùng dán. Nếu họ nói "đăng bài về việc vừa làm" thì viết bài từ những gì đã làm trong phiên, cho họ xem dàn ý trước.
  - Không có gì cả: hỏi một câu xin file hoặc nội dung.
- **Đăng lại hay đăng mới:**
  - Front-matter của file có `lenote_id`: đọc bài bằng `get_my_article`, sang bước 5 để cập nhật.
  - Bài đã được duyệt: báo người dùng sửa trên web, vì MCP không sửa được bài đã đăng.

## 2. Chuẩn hoá nội dung
- **Front-matter:** bỏ khỏi nội dung. Dùng `title`, `summary` hoặc `description`, `tags`, `topic` trong đó nếu có.
- **Tiêu đề:** dòng `# Tiêu đề` đầu tiên thành `title`, rồi bỏ khỏi nội dung. Các mục dùng `##`, mục con dùng `###`. Không nhảy cấp.
- **Code:** khối code có ghi ngôn ngữ (```ts, ```bash, ...).
- **Không đưa lên bài:** ghi chú riêng, TODO, đường dẫn tuyệt đối trong máy và bí mật như khoá API, mật khẩu, `.env`. Thấy bí mật thì dừng lại hỏi.
- **Link:** link tới file khác trong máy không dùng được trên web. Báo người dùng, rồi bỏ link (giữ chữ) hoặc thay bằng link bài Lenote nếu có.

## 3. Ảnh
Liệt kê mọi ảnh trong bài (`![alt](...)` và `<img src>`), kèm ảnh bìa nếu người dùng chỉ định hoặc front-matter có `cover`. Tải từng ảnh lên rồi thay link trong nội dung bằng link Lenote trả về:

| Ảnh ở đâu | Cách tải |
| --- | --- |
| Link http(s) công khai | `upload_image` với `url` |
| File trong máy, có chạy được lệnh shell | Gọi `create_image_upload_link` **một lần**, rồi gửi từng file bằng lệnh curl trong kết quả. Phản hồi là `{"url": ...}`. |
| File trong máy ≤ 350KB, không có shell | `upload_image` với `data` (base64) |
| Đã là link Lenote (`lenote.dev`, `/uploads/...`, `blob.core.windows.net`) | Giữ nguyên |

- **Tìm file:** đường dẫn tương đối tính theo thư mục của file bài. Không tìm thấy file thì báo, không tự bỏ ảnh.
- **Alt text:** ảnh chưa có alt thì viết alt ngắn mô tả đúng nội dung ảnh.
- **Ảnh định dạng khác** (SVG, HEIC, ...): Lenote không nhận. Đổi sang PNG hoặc WebP trước nếu máy có công cụ (`sips`, `magick`), không thì báo người dùng.
- **Token tải ảnh:** không in ra cho người dùng, chỉ dùng trong lệnh.

## 4. Thông tin bài và lưu nháp
- **Tiêu đề và slug:** tiêu đề 30–65 ký tự, chứa từ khoá chính. Gợi ý slug không dấu 3–8 từ.
- **Summary:** 110–160 ký tự. Lấy từ bài nếu có, không thì viết mới.
- **Chủ đề và thẻ:** chọn chủ đề bằng `list_topics`, ưu tiên chủ đề con. Thêm 3–8 thẻ.
- **Bài liên quan:** gọi `search_articles` để chèn 1–3 link nội bộ vào chỗ hợp ngữ cảnh. Nếu đã có bài gần như trùng thì báo trước khi đăng.
- **Lưu:** gọi `create_article_draft`. Có ảnh bìa thì gọi tiếp `set_article_cover` với `id` vừa tạo.
- **Ghi id vào file:** nếu nguồn là file trong máy, thêm `lenote_id: <id>` vào front-matter của file (tạo front-matter nếu chưa có), để lần sau đăng lại sẽ cập nhật bài này. Nói cho người dùng biết đã ghi.
- **Trình bày cho người dùng:**
  - tiêu đề, summary, chủ đề, thẻ;
  - số ảnh đã tải, ảnh nào lỗi;
  - các mục [Cần sửa] trong kiểm tra SEO, nếu có;
  - link xem và sửa trên web.
- Rồi hỏi: **"Gửi duyệt luôn (hoặc Đăng, nếu là quản trị viên), hay cần sửa gì?"**

## 5. Sửa hoặc đăng lại
- Đọc bản mới nhất bằng `get_my_article`, vì người dùng có thể đã sửa trên web.
- Làm lại bước 2–3 với nội dung mới. Ảnh đã là link Lenote thì không tải lại.
- Gọi `update_article_draft`, chỉ gửi các trường thay đổi. Đổi ảnh bìa thì gọi `set_article_cover`.
- Tóm tắt đã đổi gì, rồi hỏi lại như bước 4.

## 6. Gửi đi (chỉ khi người dùng đồng ý rõ ràng)
- **Người viết:** gọi `submit_article`. Bài lên trang sau khi quản trị viên duyệt.
- **Quản trị viên:** gọi `publish_article`. Hỏi ai được đọc (`audience`: PUBLIC, MEMBERS hoặc PREMIUM) nếu người dùng chưa nói.
  - Có thể đề nghị chỉnh SEO bằng `update_article_seo`: seo_title, mô tả, và `canonical_url` nếu bài đã đăng ở nơi khác trước.
- **Thế nào là đồng ý:** câu "ok", "được" ngay sau câu hỏi ở bước 4 được tính là đồng ý. Ngoài trường hợp đó, **không bao giờ tự gửi duyệt hay tự đăng**.
