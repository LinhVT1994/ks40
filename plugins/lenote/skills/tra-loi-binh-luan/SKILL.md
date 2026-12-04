---
name: tra-loi-binh-luan
description: Tự động soạn câu trả lời cho các bình luận chưa được trả lời trên bài của người dùng ở Lenote, cho người dùng duyệt rồi mới đăng. Dùng khi người dùng nói "trả lời bình luận", "có ai bình luận không", "trả lời giúp tôi các comment".
argument-hint: "[tên bài, hoặc để trống = mọi bài của tôi]"
---

# Trả lời bình luận

Phạm vi: $ARGUMENTS (để trống nghĩa là mọi bài của người dùng)

## 1. Tìm bình luận cần trả lời
- Gọi `manage_comments` với `status: "visible"`. Nếu người dùng nêu một bài, tìm `id` bài trước (bằng `list_my_articles`) rồi truyền `article`.
- Nếu không có `manage_comments` (tài khoản không phải người viết), gọi `list_comments` cho bài người dùng nêu.
- Gọi `get_my_account` để biết tên người dùng. Chỉ giữ các bình luận **chưa có câu trả lời** (dòng không có "N trả lời"), **không phải của chính người dùng** (tên người bình luận khác tên tài khoản) và **có nội dung**. Bỏ qua bình luận trông như spam, và nêu riêng các bình luận đó để người dùng quyết định.
- Không còn bình luận nào thì báo như vậy rồi dừng.

## 2. Soạn câu trả lời
- Với mỗi bình luận, đọc bài (`get_article`) khi cần để trả lời đúng ý.
- Viết ngắn gọn, thân thiện, bằng giọng của tác giả và cùng ngôn ngữ với bình luận. Trả lời đúng câu hỏi, không quảng cáo, không hứa điều không chắc.
- Nếu đang ở nơi hiển thị được giao diện (Claude.ai, ứng dụng Claude), gọi `propose_comment_replies` để người dùng duyệt và tự bấm Đăng ngay trong khung. Khi đó **không** gọi `post_comment`.

## 3. Cho người dùng duyệt (trong Claude Code)
Liệt kê dạng đánh số:

```
1. [Tên bài] Người bình luận: "trích bình luận"
   → Câu trả lời đề xuất
```

Rồi hỏi: **"Đăng tất cả, đăng một số (ví dụ 1,3), hay sửa câu nào?"**

## 4. Đăng (chỉ những câu người dùng đồng ý)
- Với mỗi câu được duyệt, gọi `post_comment` với `article` (id bài), `content` và `reply_to` (id bình luận).
- Báo đã đăng bao nhiêu câu và câu nào lỗi. **Không đăng câu nào người dùng chưa duyệt.**
