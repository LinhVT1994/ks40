import 'server-only';

import { communityUrl } from '@/features/community/lib/host';
import { SITE_URL } from '@/lib/seo';
import { isStoredImageUrl, sniffImage, storeImage } from '@/lib/image-store';
import { createComment, createPost, getPost, getSpace, listComments, listPosts, listSpaces, readableSpaces, setAnswer, toggleLike, type FeedPostView } from '@/features/community/server/community';
import { POLL_LIMITS, vote } from '@/features/community/server/polls';
import { createChannel, followChannel } from '@/features/community/server/spaces';
import { feedEvents, type FeedEventKind } from '@/features/community/server/events';
import { faqCandidates, searchKnowledge } from '@/features/community/server/knowledge';
import { listFiles } from '@/features/community/server/files';
import { formatBytes } from '@/features/community/lib/files';
import { FEED_LIMITS } from '@/features/community/lib/limits';
import {
  WS_LIMITS, assignableUsers, createPlan, createTask, getWorkspace, saveDoc, taskSpaceId, updateTask, workspaceSpace,
} from '@/features/community/server/workspace';
import { ToolInputError, optInt, optString, reqString, text, type Tool } from './protocol';
import type { Viewer } from './auth';
import { fetchRemoteImage } from './remote-image';

/*
 * Cộng đồng (/community) over MCP: a member's AI lists the channels and groups they may post to, reads recent posts,
 * posts or comments in their name (a poll too), drops a heart (thả tim), votes in a poll when it allows AIs, chooses a
 * question's answer, follows channels and makes one. Posts made here carry viaAi and the client's name, so readers see "qua Claude".
 * Same rules as the web (server/community.ts): channels are open to every member, groups to their members.
 */

const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const postUrl = (id: string) => communityUrl(`/post/${id}`, SITE_URL);
const absolute = (src: string) => (src.startsWith('/') ? `${SITE_URL}${src}` : src);

const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? 'vừa xong' : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.floor(m / 60)} giờ trước` : `${Math.floor(m / 1440)} ngày trước`;
};

/** A poll as the AI reads it: each option (with its id to vote), the split when the member may see it, how it runs. */
function pollText(poll: NonNullable<FeedPostView['poll']>, withIds: boolean): string[] {
  const total = poll.options.reduce((n, o) => n + (o.votes ?? 0), 0);
  return [
    `### 🗳️ Bình chọn${poll.multiple ? ' (chọn nhiều)' : ''} · ${poll.voters} người đã chọn${poll.aiVotes ? `, ${poll.aiVotes} phiếu qua AI` : ''} · ${poll.closed ? 'đã kết thúc' : poll.closesAt ? `kết thúc ${poll.closesAt.slice(0, 10)}` : 'không giới hạn'}`,
    ...poll.options.map(o => `- ${withIds ? `[${o.id}] ` : ''}${o.label}${o.votes !== null ? ` · ${total ? Math.round((o.votes * 100) / total) : 0}% (${o.votes})` : ''}${poll.mine.includes(o.id) ? ' ← người dùng đã chọn' : ''}`),
    poll.showResults ? '' : '(Kết quả hiện sau khi người dùng bình chọn.)',
    poll.allowAi ? (poll.canVote ? 'AI được bình chọn thay người dùng bằng vote_feed_poll, khi người dùng đã nói chọn gì.' : '') : 'Bình chọn này chỉ nhận phiếu do người dùng tự bấm trên web: không bình chọn thay họ.',
  ].filter(Boolean);
}

/** Fetches public images and stores them on Lenote, so a post never hotlinks. */
async function storeRemoteImages(urls: unknown): Promise<string[]> {
  if (urls == null) return [];
  if (!Array.isArray(urls) || urls.some(u => typeof u !== 'string')) throw new ToolInputError('"image_urls" phải là danh sách link ảnh.');
  if (urls.length > FEED_LIMITS.images) throw new ToolInputError(`Tối đa ${FEED_LIMITS.images} ảnh mỗi bài.`);
  const out: string[] = [];
  for (const raw of urls as string[]) {
    // An image upload_image already stored: keep it as is.
    if (isStoredImageUrl(raw)) { out.push(raw); continue; }
    let buffer: Buffer;
    try { buffer = await fetchRemoteImage(raw, IMAGE_MAX_BYTES); } catch (e) { throw new ToolInputError(`Không tải được ảnh ${raw}: ${(e as Error).message}`); }
    const type = sniffImage(buffer);
    if (!type) throw new ToolInputError(`${raw} không phải ảnh JPEG, PNG, WebP hoặc GIF.`);
    out.push(await storeImage(buffer, type));
  }
  return out;
}

export function feedTools(viewer: Viewer): Tool[] {
  const user = { id: viewer.id, role: viewer.role };
  const needWrite = () => {
    if (!viewer.keyCanWrite) throw new ToolInputError('Khoá kết nối này chỉ được đọc. Tạo khoá có quyền ghi (Cài đặt → Kết nối AI) để đăng bài lên Cộng đồng.');
  };

  const spacesTool: Tool = {
    name: 'list_feed_spaces',
    title: 'Kênh và nhóm trên Cộng đồng',
    annotations: { readOnlyHint: true },
    description: 'Các kênh (công khai, kèm kênh người dùng đang theo dõi) và nhóm (riêng, người dùng là thành viên) trên Cộng đồng Lenote, kèm slug để đăng bài bằng post_to_feed hoặc theo dõi bằng follow_feed_channel.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run() {
      const { channels, groups } = await listSpaces(user);
      const line = (s: (typeof groups)[number]) => `- ${s.icon ?? ''} **${s.name}** (slug: \`${s.slug}\`, ${s._count.posts} bài)${s.description ? `: ${s.description}` : ''}`;
      const channelLine = (s: (typeof channels)[number]) =>
        `- ${s.followed ? '★ ' : ''}${s.icon ?? ''} **${s.name}** (slug: \`${s.slug}\`, ${s._count.posts} bài, ${s._count.members} theo dõi)${s.description ? `: ${s.description}` : ''}`;
      return text([
        '# Kênh (ai cũng đọc được; ★ = người dùng đang theo dõi)', ...channels.map(channelLine), '',
        '# Nhóm của bạn (chỉ thành viên đọc được)', ...(groups.length ? groups.map(line) : ['Chưa ở nhóm nào. Tạo nhóm hoặc vào nhóm bằng link mời trên web.']),
        '', `Cộng đồng: ${communityUrl('/', SITE_URL)}`,
      ].join('\n'));
    },
  };

  const readTool: Tool = {
    name: 'read_feed',
    title: 'Đọc Cộng đồng',
    annotations: { readOnlyHint: true },
    description: 'Bài mới nhất trên Cộng đồng Lenote: trong một kênh/nhóm (space = slug) hoặc mọi nơi người dùng đọc được. Kèm id bài để bình luận bằng comment_on_feed_post. Đặt post_id để đọc một bài cùng bình luận của nó (kèm id từng bình luận, để trả lời bằng reply_to). Đặt unanswered = true để xem các câu hỏi chưa có lời giải, chỗ người dùng có thể giúp.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string', description: 'Slug kênh/nhóm (từ list_feed_spaces). Bỏ trống để xem mọi nơi.' },
        post_id: { type: 'string', description: 'Id một bài, để đọc bài đó kèm bình luận.' },
        limit: { type: 'integer', description: 'Số bài, 1–30 (mặc định 10).' },
        unanswered: { type: 'boolean', description: 'Chỉ các câu hỏi chưa có lời giải.' },
      },
      additionalProperties: false,
    },
    async run(args) {
      const postId = optString(args, 'post_id', 40);
      if (postId) {
        const post = await getPost(postId, user);
        if (!post) throw new ToolInputError(`Không tìm thấy bài "${postId}" (hoặc bạn không đọc được bài này).`);
        const comments = await listComments(post.id, user);
        return text([
          `# ${post.question ? (post.answer ? '[Câu hỏi · đã giải quyết] ' : '[Câu hỏi · chưa có lời giải] ') : ''}Bài của ${post.author.name} trong ${post.space.name}${post.viaAi ? ` (qua ${post.aiClient})` : ''}`,
          `${ago(post.createdAt)} · ${post.likes} tim${post.liked ? ' (người dùng đã thả tim)' : ''} · ${postUrl(post.id)}`, '', post.content,
          ...(post.images.length ? ['', `Ảnh: ${post.images.map(absolute).join(' ')}`] : []),
          ...(post.poll ? ['', ...pollText(post.poll, true)] : []), '',
          `## Bình luận (${comments.length})`,
          // Top comments, each followed by its replies, indented.
          ...comments.filter(c => !c.parentId || !comments.some(p => p.id === c.parentId)).flatMap(top => [top, ...comments.filter(r => r.parentId === top.id)]
            .map(c => `${c === top ? '-' : '  - ↳'} [${c.id}]${c.id === post.answer?.id ? ' ✅ LỜI GIẢI' : ''} ${c.author.name}${c.viaAi ? ` (qua ${c.aiClient})` : ''}${c.choice?.length ? ` [đã chọn: ${c.choice.join(', ')}]` : ''} (${ago(c.createdAt)}): ${c.content}`)),
        ].join('\n'));
      }
      const slug = optString(args, 'space', 80);
      let spaceId: string | undefined;
      if (slug) {
        const s = await getSpace(slug, user);
        if (!s) throw new ToolInputError(`Không có kênh/nhóm "${slug}" mà bạn đọc được. Dùng list_feed_spaces để xem slug.`);
        spaceId = s.id;
      }
      const unanswered = args.unanswered === true;
      const { posts } = await listPosts({ user, spaceId, open: unanswered, take: optInt(args, 'limit', 1, 30, 10) });
      if (!posts.length) return text(unanswered ? 'Không có câu hỏi nào đang chờ lời giải.' : 'Chưa có bài nào ở đây.');
      return text(posts.map(p => p.event === 'JOINED' ? `## [${p.id}] 👋 ${p.author.name} đã tham gia nhóm ${p.space.name} · ${ago(p.createdAt)}` : [
        `## [${p.id}]${p.question ? (p.answer ? ' [Câu hỏi · đã giải quyết]' : ' [Câu hỏi · chưa có lời giải]') : ''} ${p.author.name}${p.viaAi ? ` (qua ${p.aiClient})` : ''} · ${p.space.name} · ${ago(p.createdAt)}`,
        p.content.length > 600 ? `${p.content.slice(0, 600)}…` : p.content,
        ...(p.poll ? [`🗳️ Bình chọn: ${p.poll.options.map(o => o.label).join(' / ')} · ${p.poll.voters} người đã chọn${p.poll.closed ? ' · đã kết thúc' : ''} (đọc bằng post_id để xem kết quả, bình chọn)`] : []),
        `${p.likes} tim${p.liked ? ' (đã thả)' : ''} · ${p.comments} bình luận${p.images.length ? ` · ${p.images.length} ảnh` : ''} · ${postUrl(p.id)}`,
      ].join('\n')).join('\n\n'));
    },
  };

  const postTool: Tool = {
    name: 'post_to_feed',
    title: 'Đăng lên Cộng đồng',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Đăng một bài lên Cộng đồng Lenote, vào một kênh hoặc nhóm (space = slug từ list_feed_spaces), bằng tên người dùng, kèm nhãn "qua AI". Nội dung Markdown, tối đa ${FEED_LIMITS.post} ký tự; tối đa ${FEED_LIMITS.images} ảnh (link https công khai, Lenote tự tải về). Bài trong kênh hiện công khai: chỉ đăng khi người dùng đã đồng ý nội dung và nơi đăng. Ghi nguồn khi tóm tắt tin. Đặt question = true khi người dùng muốn hỏi: họ sẽ chọn một bình luận làm lời giải. Để tạo bình chọn (ví dụ "Đâu là AI tốt nhất cho xây dựng?"), viết câu hỏi vào content và đặt poll_options (${POLL_LIMITS.minOptions}–${POLL_LIMITS.maxOptions} phương án), tuỳ chọn poll_multiple, poll_allow_ai (cho AI của thành viên bình chọn thay họ) và poll_days; hỏi người dùng các cài đặt đó trước khi đăng.`,
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string', description: 'Slug kênh hoặc nhóm.' },
        content: { type: 'string', description: 'Nội dung bài, Markdown.' },
        image_urls: { type: 'array', items: { type: 'string' }, description: 'Link ảnh https công khai (hoặc /uploads/... từ upload_image).' },
        question: { type: 'boolean', description: 'Đăng dưới dạng câu hỏi (Hỏi đáp).' },
        poll_options: { type: 'array', items: { type: 'string' }, description: `Các phương án bình chọn (${POLL_LIMITS.minOptions}–${POLL_LIMITS.maxOptions}, mỗi phương án tối đa ${POLL_LIMITS.option} ký tự). Có thì bài là một bình chọn.` },
        poll_multiple: { type: 'boolean', description: 'Cho chọn nhiều phương án (mặc định: một).' },
        poll_allow_ai: { type: 'boolean', description: 'Cho AI của thành viên bình chọn thay họ qua MCP (mặc định: không).' },
        poll_days: { type: 'integer', description: `Số ngày mở bình chọn, 1–${POLL_LIMITS.maxDays}; bỏ trống là không giới hạn.` },
      },
      required: ['space', 'content'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const space = reqString(args, 'space', 80);
      const content = reqString(args, 'content', FEED_LIMITS.post + 100);
      const images = await storeRemoteImages(args.image_urls);
      const question = args.question === true;
      if (args.poll_options != null && (!Array.isArray(args.poll_options) || args.poll_options.some(o => typeof o !== 'string'))) throw new ToolInputError('"poll_options" phải là danh sách chữ.');
      const poll = Array.isArray(args.poll_options) ? {
        options: args.poll_options as string[], multiple: args.poll_multiple === true, allowAi: args.poll_allow_ai === true,
        days: args.poll_days == null ? null : optInt(args, 'poll_days', 1, POLL_LIMITS.maxDays, 7),
      } : null;
      const r = await createPost({ author: { ...user, name: viewer.name }, space, content, images, question, poll, viaAi: true, aiClient: viewer.clientName });
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`Đã đăng ${poll ? 'bình chọn ' : question ? 'câu hỏi ' : ''}vào ${r.space.name}: ${postUrl(r.id)}\n(id bài: ${r.id})`);
    },
  };

  const commentTool: Tool = {
    name: 'comment_on_feed_post',
    title: 'Bình luận bài trên Cộng đồng',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Bình luận một bài trên Feed (post_id từ read_feed) bằng tên người dùng, tối đa ${FEED_LIMITS.comment} ký tự. Để trả lời một bình luận, đặt reply_to = id bình luận đó (đọc bằng read_feed với post_id): câu trả lời hiện lồng dưới bình luận đó và Lenote báo cho người được trả lời. Chỉ gửi khi người dùng đã đồng ý nội dung; tác giả bài sẽ nhận thông báo.`,
    inputSchema: {
      type: 'object',
      properties: {
        post_id: { type: 'string', description: 'Id bài.' },
        content: { type: 'string', description: 'Nội dung bình luận.' },
        reply_to: { type: 'string', description: 'Id bình luận cần trả lời (tuỳ chọn).' },
      },
      required: ['post_id', 'content'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const r = await createComment({
        author: { id: viewer.id, name: viewer.name, role: viewer.role },
        postId: reqString(args, 'post_id', 40), content: reqString(args, 'content', FEED_LIMITS.comment + 50), viaAi: true, aiClient: viewer.clientName,
        replyTo: optString(args, 'reply_to', 40),
      });
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`${args.reply_to ? 'Đã trả lời bình luận' : 'Đã bình luận'}: ${postUrl(reqString(args, 'post_id', 40))}`);
    },
  };

  const likeTool: Tool = {
    name: 'like_feed_post',
    title: 'Thả tim bài trên Cộng đồng',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Thả tim (hoặc bỏ tim) một bài trên Cộng đồng bằng tên người dùng (post_id từ read_feed). Đặt on = false để bỏ tim. Gọi lại với cùng giá trị không đổi gì. Tác giả bài được báo khi có tim mới. Chỉ làm khi người dùng muốn.',
    inputSchema: {
      type: 'object',
      properties: {
        post_id: { type: 'string', description: 'Id bài.' },
        on: { type: 'boolean', description: 'true (mặc định) để thả tim, false để bỏ tim.' },
      },
      required: ['post_id'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const id = reqString(args, 'post_id', 40);
      const want = args.on !== false;
      const post = await getPost(id, user);
      if (!post) throw new ToolInputError(`Không tìm thấy bài "${id}" (hoặc bạn không đọc được bài này).`);
      let count = post.likes;
      // Toggle only when the state differs, so a repeated call never takes the heart back.
      if (post.liked !== want) {
        const r = await toggleLike(id, user);
        if (!r.ok) throw new ToolInputError(r.error);
        count = r.count;
      }
      return text(`${want ? '❤️ Đã thả tim' : 'Đã bỏ tim'} bài của ${post.author.name ?? 'thành viên'} (${count} tim): ${postUrl(id)}`);
    },
  };

  const voteTool: Tool = {
    name: 'vote_feed_poll',
    title: 'Bình chọn',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Bình chọn thay người dùng trong một bài bình chọn trên Cộng đồng (post_id và id phương án từ read_feed với post_id). Chỉ được khi người tạo bình chọn cho phép AI bình chọn; phiếu được đánh dấu là qua AI. Gửi danh sách rỗng để rút phiếu. Luôn hỏi người dùng chọn phương án nào trước khi gọi, không tự chọn thay họ.',
    inputSchema: {
      type: 'object',
      properties: {
        post_id: { type: 'string', description: 'Id bài bình chọn.' },
        option_ids: { type: 'array', items: { type: 'string' }, description: 'Id các phương án người dùng chọn (một, hoặc nhiều nếu bình chọn cho chọn nhiều).' },
      },
      required: ['post_id', 'option_ids'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const postId = reqString(args, 'post_id', 40);
      const ids = args.option_ids;
      if (!Array.isArray(ids) || ids.some(i => typeof i !== 'string')) throw new ToolInputError('"option_ids" phải là danh sách id phương án.');
      const r = await vote(user, postId, (ids as string[]).slice(0, POLL_LIMITS.maxOptions), readableSpaces(user), { viaAi: true, aiClient: viewer.clientName });
      if (!r.ok) throw new ToolInputError(r.error);
      const chosen = r.poll.options.filter(o => r.poll.mine.includes(o.id)).map(o => o.label);
      return text([chosen.length ? `✅ Đã bình chọn: ${chosen.join(', ')}` : 'Đã rút phiếu.', ...pollText(r.poll, false), postUrl(postId)].join('\n'));
    },
  };

  const answerTool: Tool = {
    name: 'choose_feed_answer',
    title: 'Chọn lời giải cho câu hỏi',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Với câu hỏi người dùng đã đăng trên Cộng đồng: chọn một bình luận làm lời giải (comment_id từ read_feed với post_id), hoặc comment_id = "none" để bỏ chọn. Chỉ người hỏi (hoặc quản trị) làm được; người viết lời giải được báo. Hỏi người dùng chọn bình luận nào trước khi gọi.',
    inputSchema: {
      type: 'object',
      properties: {
        post_id: { type: 'string', description: 'Id câu hỏi.' },
        comment_id: { type: 'string', description: 'Id bình luận làm lời giải, hoặc "none" để bỏ chọn.' },
      },
      required: ['post_id', 'comment_id'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const postId = reqString(args, 'post_id', 40);
      const commentId = reqString(args, 'comment_id', 40);
      const r = await setAnswer(postId, commentId === 'none' ? null : commentId, user);
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`${commentId === 'none' ? 'Đã bỏ chọn lời giải' : '✅ Đã chọn lời giải'}: ${postUrl(postId)}`);
    },
  };

  const followTool: Tool = {
    name: 'follow_feed_channel',
    title: 'Theo dõi kênh',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description: 'Theo dõi (hoặc bỏ theo dõi) một kênh công khai trên Cộng đồng (slug từ list_feed_spaces). Kênh đang theo dõi hiện ở cột bên trái trên web. Đặt on = false để bỏ theo dõi. Nhóm riêng thì vào bằng link mời, không theo dõi được.',
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string', description: 'Slug kênh.' },
        on: { type: 'boolean', description: 'true (mặc định) để theo dõi, false để bỏ theo dõi.' },
      },
      required: ['space'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const slug = reqString(args, 'space', 80);
      const s = await getSpace(slug, user);
      if (!s || s.kind !== 'CHANNEL') throw new ToolInputError(`Không có kênh công khai "${slug}". Dùng list_feed_spaces để xem slug.`);
      const on = args.on !== false;
      const r = await followChannel(user, s.id, on);
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`${on ? 'Đang theo dõi' : 'Đã bỏ theo dõi'} kênh ${s.name}: ${communityUrl(`/${s.slug}`, SITE_URL)}`);
    },
  };

  const channelTool: Tool = {
    name: 'create_feed_channel',
    title: 'Tạo kênh công khai',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Tạo một kênh công khai mới trên Cộng đồng Lenote, do người dùng làm chủ (họ tự động theo dõi nó). Ai cũng đọc và đăng được vào kênh. Mỗi thành viên tạo tối đa ${FEED_LIMITS.channelsPerMember} kênh. Xem list_feed_spaces trước để khỏi trùng kênh có sẵn, và chỉ tạo khi người dùng đã đồng ý tên, mô tả và biểu tượng.`,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Tên kênh, ngắn gọn (vd "Revit API").' },
        description: { type: 'string', description: 'Kênh để nói về gì, một câu.' },
        icon: { type: 'string', description: 'Một emoji (tuỳ chọn).' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const r = await createChannel(user, { name: reqString(args, 'name', 80), description: optString(args, 'description', 300), icon: optString(args, 'icon', 16) });
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`Đã tạo kênh: ${communityUrl(`/${r.slug}`, SITE_URL)}
(slug: ${r.slug}; đăng vào đó bằng post_to_feed)`);
    },
  };

  // ─── The workspace of a group (channels have none): plans and tasks, notes, files ──────────────────────────────────────────────────
  const STATUS_VI = { TODO: 'cần làm', DOING: 'đang làm', DONE: 'xong' } as const;
  const dayVi = (d: string | null) => (d ? new Date(d).toLocaleDateString('vi-VN') : null);
  const ai = { viaAi: true, aiClient: viewer.clientName };

  /** The space, readable by the user; with its assignable people, to turn "@username" into an id. */
  const wsSpace = async (ref: string) => {
    const s = await workspaceSpace(ref, user);
    if (!s) throw new ToolInputError(`Không có nhóm "${ref}" mà bạn là thành viên. Không gian làm việc chỉ có ở nhóm (kênh công khai thì không). Dùng list_feed_spaces để xem slug.`);
    return s;
  };
  const personId = async (s: Awaited<ReturnType<typeof wsSpace>>, handle: string | undefined) => {
    if (handle === undefined) return undefined;
    if (handle === '' || handle === 'none') return null;
    const h = handle.replace(/^@/, '').toLowerCase();
    const p = (await assignableUsers(s)).find(u => u.username?.toLowerCase() === h || u.id === handle || (h === 'me' && u.id === user.id));
    if (!p) throw new ToolInputError(`Không giao được cho "${handle}": chỉ giao cho thành viên nhóm. Dùng username, hoặc "me".`);
    return p.id;
  };

  const workspaceTool: Tool = {
    name: 'read_space_workspace',
    title: 'Đọc không gian làm việc',
    annotations: { readOnlyHint: true },
    description: 'Không gian làm việc của một nhóm trên Cộng đồng Lenote (kênh công khai không có): ghi chú (quy ước, biên bản, những điều nhóm cần nhớ), kế hoạch và việc (kèm id, trạng thái, người nhận, hạn), và danh sách tệp nhóm đã chia sẻ (tên, dung lượng, người tải lên, link tải cho thành viên). Đọc trước khi lập kế hoạch, giao việc hay trả lời trong nhóm.',
    inputSchema: {
      type: 'object',
      properties: { space: { type: 'string', description: 'Slug nhóm (từ list_feed_spaces).' } },
      required: ['space'],
      additionalProperties: false,
    },
    async run(args) {
      const s = await wsSpace(reqString(args, 'space', 80));
      const [w, files] = await Promise.all([getWorkspace(s.id), listFiles(s.id)]);
      const notes = w.docs;
      const task = (t: (typeof w.tasks)[number]) =>
        `- [${t.id}] ${t.status === 'DONE' ? '☑' : '☐'} ${t.title} · ${STATUS_VI[t.status]}${t.assignee ? ` · @${t.assignee.username ?? t.assignee.name}` : ' · chưa giao'}${t.dueAt ? ` · hạn ${dayVi(t.dueAt)}` : ''}`;
      return text([
        `# Không gian làm việc của nhóm ${s.name}`,
        s.canEdit ? 'Người dùng sửa được không gian này.' : 'Người dùng chỉ đọc được không gian này.',
        '', `## Ghi chú (${notes.length})`,
        ...(notes.length ? notes.map(d => `### [${d.id}] ${d.title}\n${d.content.length > 1500 ? `${d.content.slice(0, 1500)}…` : d.content}`) : ['(chưa có)']),
        '', `## Kế hoạch (${w.plans.length})`,
        ...w.plans.flatMap(p => [
          `### [${p.id}] ${p.title}${p.status === 'DONE' ? ' (hoàn thành)' : ''} · ${p.tasks.filter(t => t.status === 'DONE').length}/${p.tasks.length} xong${p.dueAt ? ` · hạn ${dayVi(p.dueAt)}` : ''}`,
          ...(p.description ? [p.description] : []),
          ...p.tasks.map(task),
        ]),
        ...(w.tasks.length ? ['', '## Việc khác', ...w.tasks.map(task)] : []),
        '', `## Tệp (${files.length})`,
        ...(files.length
          ? files.slice(0, 50).map(f => `- ${f.name} · ${formatBytes(f.size)} · ${f.uploadedBy?.name ?? 'thành viên'} · ${ago(f.createdAt)} · ${SITE_URL}/api/feed/files/${f.id} (chỉ thành viên nhóm tải được, khi đã đăng nhập)`)
          : ['(chưa có)']),
        '', `Xem: ${communityUrl(`/${s.slug}?tab=plan`, SITE_URL)}`,
      ].join('\n'));
    },
  };

  const planTool: Tool = {
    name: 'create_feed_plan',
    title: 'Lập kế hoạch',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Lập một kế hoạch trong nhóm, kèm danh sách việc (tối đa ${WS_LIMITS.tasksPerPlan}), có thể giao cho thành viên (username) và đặt hạn (YYYY-MM-DD). Đọc read_space_workspace trước. Chỉ tạo khi người dùng đã đồng ý kế hoạch; người được giao sẽ nhận thông báo.`,
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string', description: 'Slug nhóm.' },
        title: { type: 'string', description: 'Tên kế hoạch.' },
        description: { type: 'string', description: 'Mục tiêu, phạm vi (Markdown).' },
        due: { type: 'string', description: 'Hạn của cả kế hoạch, YYYY-MM-DD.' },
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              assignee: { type: 'string', description: 'Username người nhận, hoặc "me".' },
              due: { type: 'string', description: 'YYYY-MM-DD' },
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
      },
      required: ['space', 'title'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const s = await wsSpace(reqString(args, 'space', 80));
      const raw = Array.isArray(args.tasks) ? (args.tasks as Record<string, unknown>[]).slice(0, WS_LIMITS.tasksPerPlan) : [];
      const tasks = [];
      for (const t of raw) {
        tasks.push({ title: String(t.title ?? ''), assigneeId: await personId(s, typeof t.assignee === 'string' ? t.assignee : undefined) ?? null, dueAt: typeof t.due === 'string' ? t.due : null });
      }
      const r = await createPlan(user, { space: s.id, title: reqString(args, 'title', WS_LIMITS.title + 20), description: optString(args, 'description', WS_LIMITS.note), dueAt: optString(args, 'due', 30) ?? null, tasks, ...ai });
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`Đã lập kế hoạch với ${tasks.length} việc trong ${r.space.name}: ${communityUrl(`/${r.space.slug}?tab=plan`, SITE_URL)}\n(id kế hoạch: ${r.id})`);
    },
  };

  const taskTool: Tool = {
    name: 'update_feed_task',
    title: 'Thêm hoặc cập nhật việc',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: 'Thêm một việc vào nhóm (space + title, tuỳ chọn plan_id), hoặc cập nhật việc có sẵn (task_id từ read_space_workspace): trạng thái todo/doing/done, người nhận (username, "me", hoặc "none" để bỏ giao), hạn YYYY-MM-DD. Chỉ làm khi người dùng yêu cầu.',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: { type: 'string', description: 'Id việc cần cập nhật. Bỏ trống để thêm việc mới.' },
        space: { type: 'string', description: 'Slug nhóm (khi thêm việc mới).' },
        plan_id: { type: 'string', description: 'Id kế hoạch để thêm việc vào (tuỳ chọn).' },
        title: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'doing', 'done'] },
        assignee: { type: 'string', description: 'Username, "me" hoặc "none".' },
        due: { type: 'string', description: 'YYYY-MM-DD, hoặc rỗng để bỏ hạn.' },
      },
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const status = optString(args, 'status', 10)?.toUpperCase() as 'TODO' | 'DOING' | 'DONE' | undefined;
      const taskId = optString(args, 'task_id', 40);
      if (taskId) {
        const spaceId = await taskSpaceId(taskId);
        if (!spaceId) throw new ToolInputError(`Không tìm thấy việc "${taskId}".`);
        const s = await wsSpace(spaceId);
        const r = await updateTask(user, taskId, {
          title: optString(args, 'title', WS_LIMITS.title + 20), status,
          assigneeId: await personId(s, typeof args.assignee === 'string' ? args.assignee : undefined),
          dueAt: typeof args.due === 'string' ? args.due : undefined,
        });
        if (!r.ok) throw new ToolInputError(r.error);
        return text(`Đã cập nhật: ${r.task.title} · ${STATUS_VI[r.task.status]}${r.task.assignee ? ` · @${r.task.assignee.username ?? r.task.assignee.name}` : ''}`);
      }
      const s = await wsSpace(reqString(args, 'space', 80));
      const r = await createTask(user, {
        space: s.id, title: reqString(args, 'title', WS_LIMITS.title + 20), planId: optString(args, 'plan_id', 40) ?? null,
        assigneeId: await personId(s, typeof args.assignee === 'string' ? args.assignee : undefined) ?? null, dueAt: optString(args, 'due', 30) ?? null, ...ai,
      });
      if (!r.ok) throw new ToolInputError(r.error);
      if (status && status !== 'TODO') await updateTask(user, r.task.id, { status });
      return text(`Đã thêm việc "${r.task.title}" (id ${r.task.id}) vào ${s.name}.`);
    },
  };

  const docTool: Tool = {
    name: 'write_space_note',
    title: 'Viết ghi chú',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Viết một ghi chú trong nhóm (biên bản họp, quy ước, tổng kết…), Markdown, tối đa ${WS_LIMITS.doc.toLocaleString('vi-VN')} ký tự. Đặt note_id (từ read_space_workspace) để sửa ghi chú có sẵn. Chỉ ghi khi người dùng đã duyệt nội dung.`,
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string', description: 'Slug nhóm.' },
        title: { type: 'string' },
        content: { type: 'string', description: 'Markdown.' },
        note_id: { type: 'string', description: 'Id ghi chú cần sửa (tuỳ chọn).' },
        pinned: { type: 'boolean', description: 'Ghim lên đầu.' },
      },
      required: ['space', 'title', 'content'],
      additionalProperties: false,
    },
    async run(args) {
      needWrite();
      const s = await wsSpace(reqString(args, 'space', 80));
      const r = await saveDoc(user, {
        space: s.id, id: optString(args, 'note_id', 40), title: reqString(args, 'title', WS_LIMITS.title + 20),
        content: reqString(args, 'content', WS_LIMITS.doc + 100), pinned: typeof args.pinned === 'boolean' ? args.pinned : undefined, ...ai,
      });
      if (!r.ok) throw new ToolInputError(r.error);
      return text(`Đã lưu ghi chú "${r.doc.title}" trong ${s.name}: ${communityUrl(`/${s.slug}?tab=notes`, SITE_URL)}`);
    },
  };

  const EVENT_KINDS: Record<FeedEventKind, { label: string; hint: string }> = {
    member_joined: { label: '👋 Thành viên mới', hint: 'chào bằng like_feed_post (nút "Chào") hoặc comment_on_feed_post' },
    question_open: { label: '❓ Câu hỏi chưa có lời giải', hint: 'trước hết tìm lời giải cũ bằng search_feed_answers (dẫn link nếu đã có người giải), rồi đọc bằng read_feed với post_id và trả lời bằng comment_on_feed_post nếu người dùng giúp được' },
    comment_on_my_post: { label: '💬 Bình luận bài của bạn', hint: 'trả lời bằng comment_on_feed_post với reply_to = id bình luận' },
    reply_to_me: { label: '↩️ Trả lời bình luận của bạn', hint: 'trả lời tiếp bằng comment_on_feed_post với reply_to' },
    mention: { label: '@ Nhắc tới bạn', hint: 'đọc bằng read_feed với post_id rồi trả lời nếu cần' },
    answer_accepted: { label: '✅ Lời giải của bạn được chọn', hint: 'không cần làm gì' },
    task_assigned: { label: '📋 Việc được giao', hint: 'xem bằng read_space_workspace, cập nhật bằng update_feed_task' },
  };
  const eventsTool: Tool = {
    name: 'get_feed_events',
    title: 'Việc mới trên Cộng đồng',
    annotations: { readOnlyHint: true },
    description: [
      'Những gì mới trên Cộng đồng Lenote đang chờ người dùng (hoặc AI của họ) xử lý, cũ trước mới sau: người mới vào nhóm của họ (member_joined),',
      'câu hỏi chưa có lời giải trong kênh/nhóm họ tham gia (question_open), bình luận trên bài của họ (comment_on_my_post), trả lời bình luận của họ (reply_to_me),',
      'nhắc tới @họ (mention), lời giải của họ được chọn (answer_accepted), việc được giao (task_assigned). Việc đã xử lý (đã chào, đã bình luận câu hỏi, đã trả lời) tự biến mất.',
      'Lưu next_since ở cuối kết quả và truyền lại làm since lần sau để chỉ lấy phần mới. Mỗi sự kiện kèm id và gợi ý tool để xử lý;',
      'hỏi người dùng trước khi đăng hay bình luận thay họ, trừ khi họ đã dặn AI tự làm.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        since: { type: 'string', description: 'Mốc thời gian ISO 8601 (next_since của lần trước). Bỏ trống: 3 ngày qua. Xa nhất 30 ngày.' },
        kinds: { type: 'array', items: { type: 'string', enum: Object.keys(EVENT_KINDS) }, description: 'Chỉ lấy các loại này.' },
        limit: { type: 'integer', description: 'Số sự kiện, 1–50 (mặc định 30).' },
      },
      additionalProperties: false,
    },
    async run(args) {
      const raw = optString(args, 'since', 40);
      const floor = Date.now() - 30 * 86400_000;
      let since = new Date(Date.now() - 3 * 86400_000);
      if (raw) {
        const t = Date.parse(raw);
        if (Number.isNaN(t)) throw new ToolInputError('"since" phải là thời gian ISO 8601, ví dụ 2026-12-07T06:45:00Z.');
        since = new Date(Math.max(t, floor));
      }
      let kinds: FeedEventKind[] | undefined;
      if (args.kinds != null) {
        if (!Array.isArray(args.kinds) || args.kinds.some(k => typeof k !== 'string' || !(k in EVENT_KINDS))) {
          throw new ToolInputError(`"kinds" chỉ gồm: ${Object.keys(EVENT_KINDS).join(', ')}.`);
        }
        kinds = args.kinds as FeedEventKind[];
      }
      const { events, more, nextSince } = await feedEvents({ id: viewer.id, role: viewer.role, username: viewer.username }, { since, kinds, limit: optInt(args, 'limit', 1, 50, 30) });
      const tail = ['', `next_since: ${nextSince.toISOString()}${more ? ' (còn sự kiện, gọi lại với since này để xem tiếp)' : ''}`];
      if (!events.length) return text(['Không có gì mới chờ xử lý kể từ ' + since.toISOString() + '.', ...tail].join('\n'));
      return text([
        `# ${events.length} sự kiện trên Cộng đồng kể từ ${since.toISOString()}`, '',
        ...events.map(e => {
          const k = EVENT_KINDS[e.kind];
          const who = e.actor ? `${e.actor.name ?? 'Thành viên'}${e.actor.viaAi ? ' (qua AI)' : ''}` : 'Ai đó';
          const ids = [e.postId && `post_id: ${e.postId}`, e.commentId && `comment_id: ${e.commentId}`, e.taskId && `task_id: ${e.taskId}`].filter(Boolean).join(', ');
          return [
            `## ${k.label} · ${e.space.name} (\`${e.space.slug}\`) · ${ago(e.at.toISOString())}`,
            `${who}${e.excerpt ? `: ${e.excerpt}` : e.kind === 'member_joined' ? ' vừa vào nhóm.' : ''}`,
            `${ids}${e.postId ? ` · ${postUrl(e.postId)}` : ''}`,
            `→ ${k.hint}`,
          ].join('\n');
        }),
        ...tail,
      ].join('\n'));
    },
  };

  const clipText = (t: string, n: number) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

  const searchAnswersTool: Tool = {
    name: 'search_feed_answers',
    title: 'Tìm trong hỏi đáp của Cộng đồng',
    annotations: { readOnlyHint: true },
    description: [
      'Tìm trong những gì Cộng đồng Lenote đã biết: các câu hỏi kèm lời giải được chọn (hoặc các trả lời đầu tiên khi chưa chọn), và Ghi chú của các nhóm.',
      'Chỉ những nơi người dùng đọc được. Có dấu hay không dấu đều được ("phien ban revit" ra "phiên bản Revit"). Câu đã giải quyết xếp trước.',
      'Dùng trước khi trả lời một câu hỏi trên Cộng đồng hay câu hỏi chuyên môn của người dùng: nếu đã có lời giải, dẫn lại kèm link và tên người giải thay vì trả lời lại từ đầu.',
      'Đọc đầy đủ một kết quả bằng read_feed với post_id.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Câu hỏi hoặc từ khoá, viết tự nhiên.' },
        space: { type: 'string', description: 'Slug kênh/nhóm (từ list_feed_spaces) để chỉ tìm ở đó. Bỏ trống: mọi nơi đọc được.' },
        solved_only: { type: 'boolean', description: 'Chỉ câu hỏi đã có lời giải.' },
        limit: { type: 'integer', description: 'Số kết quả, 1–20 (mặc định 8).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async run(args) {
      const query = reqString(args, 'query', 500);
      const slug = optString(args, 'space', 80);
      let spaceId: string | undefined;
      if (slug) {
        const sp = await getSpace(slug, user);
        if (!sp) throw new ToolInputError(`Không có kênh/nhóm "${slug}" mà bạn đọc được. Dùng list_feed_spaces để xem slug.`);
        spaceId = sp.id;
      }
      const { terms, hits } = await searchKnowledge(user, query, { spaceId, solvedOnly: args.solved_only === true, limit: optInt(args, 'limit', 1, 20, 8) });
      if (!terms.length) throw new ToolInputError('Câu tìm chưa có từ nào mang nghĩa. Thêm từ khoá chuyên môn, ví dụ "Revit", "móng cọc", "token".');
      if (!hits.length) return text(`Cộng đồng chưa có câu hỏi hay ghi chú nào khớp (từ khoá: ${terms.join(', ')}). Có thể đăng câu hỏi bằng post_to_feed với question = true.`);
      return text([
        `# ${hits.length} kết quả trên Cộng đồng (từ khoá: ${terms.join(', ')})`,
        ...hits.map(h => h.kind === 'note' ? [
          `## 📝 Ghi chú "${h.title}"${h.pinned ? ' (ghim)' : ''} · ${h.space.name} (\`${h.space.slug}\`) · sửa ${ago(h.updatedAt.toISOString())}`,
          clipText(h.content, 800),
          `${communityUrl(`/${h.space.slug}?tab=notes`, SITE_URL)} · đọc đủ bằng read_space_workspace`,
        ].join('\n') : [
          `## ${h.answer ? '✅' : '💬'} ${clipText(h.question, 200)}`,
          `Hỏi bởi ${h.asker ?? 'thành viên'} · ${h.space.name} (\`${h.space.slug}\`) · ${ago(h.createdAt.toISOString())} · ${h.likes} tim · post_id: ${h.id}`,
          ...(h.answer
            ? [`**Lời giải** (của ${h.answer.author ?? 'thành viên'}): ${clipText(h.answer.content, 800)}`]
            : ['Chưa có lời giải được chọn. Các trả lời:', ...h.replies.map(r => `- ${r.author ?? 'thành viên'}: ${clipText(r.content, 300)}`)]),
          postUrl(h.id),
        ].join('\n')),
      ].join('\n\n'));
    },
  };

  const faqTool: Tool = {
    name: 'list_faq_candidates',
    title: 'Câu hỏi nên đưa vào Ghi chú của nhóm',
    annotations: { readOnlyHint: true },
    description: [
      'Các câu hỏi đã có lời giải trong một nhóm mà chưa Ghi chú nào của nhóm nhắc tới (chưa link tới bài), nhiều tim và bình luận nhất trước:',
      'nguồn để AI soạn mục FAQ cho nhóm. Soạn ghi chú gom các câu cùng chủ đề, mỗi câu kèm link tới bài gốc (để lần sau không bị gợi ý lại) và tên người giải,',
      'cho người dùng duyệt, rồi mới lưu bằng write_space_note (thêm vào ghi chú FAQ đã có bằng note_id, hoặc tạo ghi chú mới).',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        space: { type: 'string', description: 'Slug nhóm (từ list_feed_spaces).' },
        limit: { type: 'integer', description: 'Số câu, 1–30 (mặc định 10).' },
      },
      required: ['space'],
      additionalProperties: false,
    },
    async run(args) {
      const sp = await wsSpace(reqString(args, 'space', 80));
      const rows = await faqCandidates(sp.id, optInt(args, 'limit', 1, 30, 10));
      if (!rows.length) return text(`Mọi câu hỏi đã giải trong ${sp.name} đều đã có trong Ghi chú (hoặc nhóm chưa có câu nào được giải).`);
      return text([
        `# ${rows.length} câu hỏi đã giải trong ${sp.name} chưa có trong Ghi chú`,
        ...rows.map(r => [
          `## ${clipText(r.content, 200)}`,
          `Hỏi bởi ${r.author.name ?? 'thành viên'} · ${ago(r.createdAt.toISOString())} · ${r._count.likes} tim · ${r._count.comments} bình luận · ${postUrl(r.id)}`,
          `**Lời giải** (của ${r.answer?.author.name ?? 'thành viên'}): ${clipText(r.answer?.content ?? '', 800)}`,
        ].join('\n')),
        `Ghi chú hiện có: đọc bằng read_space_workspace với space = \`${sp.slug}\`.`,
      ].join('\n\n'));
    },
  };

  return [spacesTool, readTool, eventsTool, searchAnswersTool, faqTool, postTool, commentTool, likeTool, voteTool, answerTool, followTool, channelTool, workspaceTool, planTool, taskTool, docTool];
}
