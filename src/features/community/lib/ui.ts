/** The one card look of Cộng đồng: a soft white panel, a hairline border and a whisper of shadow. */
export const CARD = 'rounded-3xl border border-line/70 bg-white/85 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_12px_32px_-24px_rgb(15_23_42/0.18)] dark:bg-white/[0.035]';

/** Opens the composer's dialog on the current page (the feed's top box, the "n" key). Detail: { question?, poll?, photo? }. */
export const COMPOSE_EVENT = 'community:compose';
export type ComposeDetail = { question?: boolean; poll?: boolean; photo?: boolean };

/**
 * Thành viên đăng bài từ trang web (ô soạn bài, nút "Đăng bài", nút + trên điện thoại). Đặt false để chỉ cho AI của họ
 * đăng qua MCP (post_to_feed); bình luận vẫn mở.
 */
export const WEB_POSTING = true;
