import { BookOpen, NotebookPen, Sparkles, Users, type LucideIcon } from 'lucide-react';
import { teamsEnabled } from './teams/lib/enabled';
import { notesEntryUrl } from '../notes/host';

/*
 * The tools on /tools. Each tool lives in its own feature folder; this list only says how to show it.
 * Adding a tool: build its page, then add one entry here (and a group in TOOL_GROUPS if it needs one).
 */

export type ToolGroup = 'ai' | 'work' | 'lookup';

export type Tool = {
  slug: string;
  name: string;
  desc: string;
  /** Its page; a tool without one opens elsewhere. */
  href?: string;
  icon: LucideIcon;
  group: ToolGroup;
  /** Who can use it; everyone can still see the card. */
  access: 'all' | 'member' | 'premium';
  badge?: string;
  /** Hides the card from some users, e.g. a tool still in private preview. */
  show?: (role?: string) => boolean;
};

export const TOOL_GROUPS: { key: ToolGroup; label: string; desc: string }[] = [
  { key: 'ai', label: 'Làm việc với AI', desc: teamsEnabled() ? 'Prompt mẫu và đội bot AI theo chủ đề, dùng ngay với Claude, ChatGPT.' : 'Prompt mẫu theo chủ đề, dùng ngay với Claude, ChatGPT.' },
  { key: 'work', label: 'Ghi chú & sắp xếp việc', desc: 'Ghi chép, dán note, chia việc theo cột và theo lịch.' },
  { key: 'lookup', label: 'Tra cứu', desc: 'Tra nhanh khái niệm chuyên ngành khi đọc tài liệu, làm việc.' },
];

export const TOOLS: Tool[] = [
  { slug: 'prompts', name: 'Thư viện Prompt', desc: 'Prompt mẫu theo chủ đề: điền thông tin của bạn, copy hoặc mở thẳng trong Claude, ChatGPT.',
    href: '/tools/prompts', icon: Sparkles, group: 'ai', access: 'all', ...(teamsEnabled() ? {} : { badge: 'Mới' }) },
  ...(teamsEnabled() ? [{ slug: 'teams', name: 'Đội AI', desc: 'Nhiều bot làm nối tiếp nhau, bot trước giao kết quả cho bot sau. Copy từng bot hoặc chạy cả đội trong một lần.',
    href: '/tools/teams', icon: Users, group: 'ai' as const, access: 'all' as const, badge: 'Mới' }] : []),
  { slug: 'notes', name: 'Sổ note', desc: 'Ghi chú online, bảng dán sticky note, Kanban và lịch. Dùng thử ngay, không cần tài khoản.',
    href: notesEntryUrl() === '/notes' ? '/ghi-chu' : notesEntryUrl(), icon: NotebookPen, group: 'work', access: 'all', badge: 'Mới' },
  { slug: 'glossary', name: 'Thuật ngữ', desc: 'Từ điển thuật ngữ chuyên ngành bằng tiếng Việt: CNTT, BIM, xây dựng, tài chính, y tế…',
    href: '/glossary', icon: BookOpen, group: 'lookup', access: 'all' },
];
