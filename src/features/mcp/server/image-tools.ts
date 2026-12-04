import 'server-only';

import { db } from '@/lib/db';
import { SITE_URL } from '@/lib/seo';
import { allowApiRequest } from '@/lib/rate-limit';
import { sniffImage, storeImage } from '@/lib/image-store';
import { updateDraft } from '@/features/member/server/articles';
import { ToolInputError, optString, reqString, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { fetchRemoteImage } from './remote-image';
import { signUploadToken } from './upload-token';

/*
 * Images for articles over MCP. Three ways in, for different clients:
 * - upload_image with `url`: the server fetches a public image (any client);
 * - upload_image with `data`: a small image sent inline as base64 (clients without a shell);
 * - create_image_upload_link: a 15-minute link to POST a file to, e.g. with curl from Claude Code (any size).
 * set_article_cover then makes an uploaded image the cover and card image of a draft.
 */

const URL_MAX_BYTES = 15 * 1024 * 1024;
// The MCP request body is capped at 512 KB, so inline base64 is for small images only.
const INLINE_MAX_BYTES = 350 * 1024;
const RATE = { limit: 60, windowMs: 60 * 60_000 };

/** An image URL that Lenote serves or that is public https: what an article's cover may point to. */
function coverUrl(raw: string): string {
  const v = raw.trim();
  if (/^\/uploads\/[\w./-]+$/.test(v) && !v.includes('..')) return v;
  try {
    const u = new URL(v);
    if (u.protocol === 'https:') return u.toString();
  } catch { /* fall through */ }
  throw new ToolInputError('"image_url" phải là link https hoặc đường dẫn /uploads/... do upload_image trả về.');
}

const absolute = (url: string) => (url.startsWith('/') ? `${SITE_URL}${url}` : url);
const altText = (raw: string | undefined) => (raw ?? '').replace(/[[\]\n]/g, ' ').trim().slice(0, 200);

export function imageTools(viewer: Viewer): Tool[] {
  const limited = async () => {
    if (!(await allowApiRequest('mcp-image', viewer.id, RATE.limit, RATE.windowMs))) {
      throw new ToolInputError('Bạn đã tải quá nhiều ảnh trong một giờ. Thử lại sau.');
    }
  };

  const upload: Tool = {
    name: 'upload_image',
    title: 'Tải ảnh lên',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Tải một ảnh (JPEG, PNG, WebP, GIF) lên Lenote để chèn vào bài hoặc làm ảnh bìa. Truyền đúng một trong hai: "url" (link ảnh công khai, tối đa 15MB, Lenote tự tải về) hoặc "data" (ảnh nhỏ dạng base64, tối đa 350KB). Ảnh trong máy người dùng mà lớn hơn thì dùng create_image_upload_link. Trả về link ảnh và đoạn Markdown để chèn vào nội dung.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Link http(s) công khai tới ảnh.' },
        data: { type: 'string', description: 'Nội dung ảnh mã hoá base64 (có hoặc không có tiền tố data:image/...;base64,).' },
        alt: { type: 'string', description: 'Mô tả ngắn nội dung ảnh, dùng làm alt text (tốt cho SEO và người dùng trình đọc màn hình).' },
      },
      additionalProperties: false,
    },
    async run(args) {
      const url = optString(args, 'url', 2000);
      const data = typeof args.data === 'string' ? args.data : undefined;
      if (!url === !data) throw new ToolInputError('Truyền đúng một trong hai: "url" hoặc "data".');
      await limited();

      let buffer: Buffer;
      if (url) {
        try { buffer = await fetchRemoteImage(url, URL_MAX_BYTES); } catch (e) { throw new ToolInputError((e as Error).message); }
      } else {
        const b64 = data!.replace(/^data:[^;,]*;base64,/, '').replace(/\s+/g, '');
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new ToolInputError('"data" không phải base64 hợp lệ.');
        buffer = Buffer.from(b64, 'base64');
        if (buffer.length > INLINE_MAX_BYTES) throw new ToolInputError(`Ảnh ${Math.round(buffer.length / 1024)}KB, quá 350KB để gửi trực tiếp. Dùng create_image_upload_link.`);
      }

      const type = sniffImage(buffer);
      if (!type) throw new ToolInputError('Không phải ảnh JPEG, PNG, WebP hoặc GIF.');
      const stored = await storeImage(buffer, type);
      const alt = altText(optString(args, 'alt', 300));
      return text([
        `Đã tải ảnh lên (${type.ext.toUpperCase()}, ${Math.max(1, Math.round(buffer.length / 1024))}KB).`,
        `- Link: ${stored}`,
        `- Xem: ${absolute(stored)}`,
        `- Markdown để chèn vào bài: ![${alt}](${stored})`,
        '',
        'Muốn làm ảnh bìa thì gọi set_article_cover với link này.',
      ].join('\n'));
    },
  };

  const link: Tool = {
    name: 'create_image_upload_link',
    title: 'Tạo link tải ảnh lên',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Tạo link tạm (15 phút) để gửi một file ảnh trong máy lên Lenote bằng HTTP POST multipart (trường "file", tối đa 50MB), ví dụ bằng curl. Dùng khi bạn chạy được lệnh shell (như Claude Code) và ảnh nằm trong máy người dùng. Phản hồi của POST là JSON {"url": "..."}: dùng link đó trong Markdown hoặc với set_article_cover. Một link dùng được cho nhiều ảnh trong 15 phút. Không hiện token cho người dùng.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      await limited();
      const { token, expiresAt } = signUploadToken(viewer.id);
      const endpoint = `${SITE_URL}/api/upload`;
      return text([
        `Link tải ảnh, hết hạn lúc ${expiresAt.toISOString()}:`,
        `- POST ${endpoint}`,
        `- Header: Authorization: Bearer ${token}`,
        '',
        'Ví dụ (thay đường dẫn file):',
        '```bash',
        `curl -sS -H "Authorization: Bearer ${token}" -F "file=@/duong/dan/anh.png" ${endpoint}`,
        '```',
        'Kết quả: {"url":"..."}. Lỗi thì có {"error":"..."}.',
      ].join('\n'));
    },
  };

  const cover: Tool = {
    name: 'set_article_cover',
    title: 'Đặt ảnh bìa',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Đặt ảnh bìa cho một bài chưa được duyệt của bạn, từ link upload_image hoặc create_image_upload_link trả về. "use_as": cover = ảnh banner đầu bài, thumbnail = ảnh trên thẻ bài ở danh sách, both (mặc định) = cả hai. Ảnh nên ngang, khoảng 1600×900.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'id bài viết (từ list_my_articles hoặc create_article_draft).' },
        image_url: { type: 'string', description: 'Link ảnh: /uploads/... hoặc https://...' },
        use_as: { type: 'string', enum: ['both', 'cover', 'thumbnail'] },
      },
      required: ['id', 'image_url'],
      additionalProperties: false,
    },
    async run(args) {
      const id = reqString(args, 'id', 50);
      const image = coverUrl(reqString(args, 'image_url', 2000));
      const useAs = optString(args, 'use_as', 10) ?? 'both';
      if (!['both', 'cover', 'thumbnail'].includes(useAs)) throw new ToolInputError('"use_as" phải là both, cover hoặc thumbnail.');

      const a = await db.article.findUnique({ where: { id }, select: { id: true, title: true, authorId: true, status: true } });
      if (!a || a.authorId !== viewer.id) throw new ToolInputError(`Không có bài viết "${id}" của bạn. Dùng list_my_articles để lấy id.`);
      if (a.status === 'PUBLISHED' || a.status === 'SCHEDULED') throw new ToolInputError('Bài đã được duyệt, không đổi ảnh bìa qua MCP được. Sửa trên web.');

      const res = await updateDraft(viewer, a.id, {
        ...(useAs !== 'thumbnail' && { cover: image }),
        ...(useAs !== 'cover' && { thumbnail: image }),
      });
      if (!res.success) throw new ToolInputError(res.error);
      const what = useAs === 'both' ? 'ảnh bìa và ảnh thẻ bài' : useAs === 'cover' ? 'ảnh bìa' : 'ảnh thẻ bài';
      return text(`Đã đặt ${what} cho "${a.title}".\n- Ảnh: ${absolute(image)}\n- Xem và chỉnh vị trí ảnh trên web: ${SITE_URL}/write/${a.id}`);
    },
  };

  return [upload, link, cover];
}
