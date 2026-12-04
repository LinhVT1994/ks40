---
name: binh-luan
description: Đọc một bài trên Lenote và soạn bình luận cho bài đó, cho người dùng duyệt rồi mới đăng. Dùng khi người dùng nói "bình luận bài này", "viết comment cho bài...", hoặc dán link lenote.dev/article và muốn để lại bình luận.
argument-hint: "<link hoặc tên bài> [ý muốn nói]"
---

# Bình luận một bài

Bài và ý muốn nói: $ARGUMENTS

1. Tìm bài: nếu là link hoặc slug thì gọi `get_article`, nếu là tên bài thì gọi `search_articles` trước. Bài chỉ dành cho hội viên thì chỉ có tóm tắt, nên dựa vào phần đó và nói rõ cho người dùng.
2. Gọi `list_comments` để xem các bình luận đã có, tránh hỏi lại điều đã được hỏi hay trả lời.
3. Soạn một bình luận (một đoạn ngắn, tự nhiên, bằng giọng người dùng): nói điều cụ thể thấy hay, bổ sung kinh nghiệm, hoặc đặt một câu hỏi đáng hỏi. Không khen chung chung, không tự quảng cáo. Nếu người dùng đã nêu ý muốn nói thì bám theo ý đó.
4. Cho người dùng duyệt:
   - Ở nơi hiển thị được giao diện: gọi `propose_comment_replies` với `article` và `reply`. Người dùng tự bấm Đăng trong khung.
   - Trong Claude Code: hiện bình luận rồi hỏi **"Đăng, hay sửa gì?"**
5. Chỉ khi người dùng đồng ý mới gọi `post_comment` (`article`, `content`). Không bao giờ tự đăng.
