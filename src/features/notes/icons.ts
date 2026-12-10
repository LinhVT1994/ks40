/*
 * The icon library boards and lanes pick from: emojis in groups, and line icons (stored as "i:<Name>", drawn by
 * NoteIcon.tsx). Plain data, for the server's checks as well as the picker.
 */
import { BOARD_EMOJIS, LANE_EMOJIS } from './lib';

export const EMOJI_GROUPS = [
  { key: 'work', name: 'Công việc', tab: '📌', items: ['📌', '📍', '🧷', '✅', '☑️', '📝', '✍️', '🗂️', '📋', '📎', '🗓️', '⏳', '⌛', '⏰', '🔔', '📥', '📤', '🚧', '🛠️', '🔧', '⚙️', '🧩', '🎯', '🏁', '🚩', '💼', '📦', '🗃️'] },
  { key: 'learn', name: 'Học & viết', tab: '📚', items: ['📚', '📖', '🔖', '📓', '📒', '📔', '🎓', '✏️', '🖊️', '🖍️', '💡', '🧠', '🔬', '🧪', '🧮', '💻', '⌨️', '🖥️', '🗣️', '💬', '📰', '🧾', '📊', '📈', '🔍', '🌐', '🧑‍💻', '📐'] },
  { key: 'mood', name: 'Cảm xúc', tab: '😊', items: ['😀', '😄', '😊', '🥰', '😎', '🤩', '🤔', '😴', '😭', '😤', '😱', '🥳', '🤯', '😇', '🙃', '😅', '👀', '👍', '👏', '🙌', '💪', '🙏', '❤️', '✨', '💖', '💤', '🫶', '😌'] },
  { key: 'nature', name: 'Thiên nhiên', tab: '🌿', items: ['🌱', '🌿', '🍀', '🌸', '🌼', '🌻', '🌷', '🍁', '🌵', '🌲', '🌊', '🔥', '⭐', '🌙', '☀️', '🌈', '❄️', '⚡', '🐱', '🐶', '🐻', '🐼', '🦊', '🐝', '🦋', '🐢', '🐳', '🍄'] },
  { key: 'food', name: 'Ăn uống', tab: '☕', items: ['☕', '🍵', '🧋', '🍜', '🍕', '🍔', '🍣', '🍙', '🍰', '🍩', '🍪', '🍫', '🍎', '🍓', '🍉', '🥑', '🥐', '🍞', '🧁', '🍦', '🍷', '🍺', '🥤', '🍿', '🥗', '🍱', '🥟', '🍡'] },
  { key: 'play', name: 'Hoạt động', tab: '🚀', items: ['🚀', '🎨', '🎵', '🎧', '🎮', '🎬', '📷', '🏃', '🚴', '🏋️', '⚽', '🏀', '🎾', '🧘', '✈️', '🏖️', '⛺', '🗺️', '🛒', '🎁', '🎉', '🎊', '🏆', '🥇', '🎲', '🎸', '🏠', '🚗'] },
  { key: 'mark', name: 'Ký hiệu', tab: '💎', items: ['💎', '🔮', '🧿', '🔑', '🔒', '🛡️', '⚠️', '❗', '❓', '💯', '🆕', '🆗', '🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '⚫', '⚪', '🔺', '🔷', '♻️', '➕', '⛔', '🔁', '📣', '🏷️'] },
] as const;

/** Line icons (lucide), by name; NoteIcon.tsx draws them. */
export const LINE_ICONS = [
  'Rocket', 'Lightbulb', 'Target', 'Flag', 'Star', 'Heart', 'Flame', 'Zap', 'Sparkles', 'Trophy', 'Medal', 'Crown',
  'CircleCheck', 'CircleDot', 'Circle', 'Clock', 'Hourglass', 'Calendar', 'Timer', 'AlarmClock', 'Bell', 'Inbox',
  'Send', 'Archive', 'Bookmark', 'BookOpen', 'Library', 'GraduationCap', 'PenLine', 'Pencil', 'Brush', 'Palette',
  'Code', 'Terminal', 'Bug', 'Wrench', 'Hammer', 'Settings', 'Cpu', 'Database', 'Cloud', 'Server', 'Globe', 'Map',
  'Compass', 'Plane', 'Car', 'House', 'Building2', 'Briefcase', 'Wallet', 'PiggyBank', 'ShoppingCart', 'Gift', 'Coffee',
  'Utensils', 'Apple', 'Leaf', 'Sprout', 'TreePine', 'Sun', 'Moon', 'CloudRain', 'Snowflake', 'Music', 'Headphones',
  'Camera', 'Film', 'Gamepad2', 'Dumbbell', 'Bike', 'Smile', 'Laugh', 'Frown', 'Users', 'User', 'MessageCircle', 'Mail',
  'Phone', 'Lock', 'Key', 'Shield', 'Eye', 'Search', 'Filter', 'ChartBar', 'ChartPie', 'TrendingUp', 'Layers', 'Package',
  'Box', 'Puzzle', 'Brain', 'Atom', 'FlaskConical', 'Microscope', 'Stethoscope', 'Pill', 'Paperclip', 'Pin', 'Tag', 'Hash',
  'Link', 'Anchor', 'Feather', 'Ghost', 'Cat', 'Dog', 'Bird', 'Fish', 'Rabbit', 'Snail', 'Turtle', 'Pause', 'Play', 'Ban',
  'CircleAlert', 'CircleHelp', 'Hand', 'ThumbsUp',
] as const;
export type LineIcon = (typeof LINE_ICONS)[number];

export const LINE_PREFIX = 'i:';
const EMOJIS = new Set<string>([...EMOJI_GROUPS.flatMap(g => g.items), ...BOARD_EMOJIS, ...LANE_EMOJIS, '⭐', '🧷', '🗂️']);
const LINES = new Set<string>(LINE_ICONS);

/** Whether a board or a lane may wear this icon. */
export const isNoteIcon = (v: unknown): v is string =>
  typeof v === 'string' && (EMOJIS.has(v) || (v.startsWith(LINE_PREFIX) && LINES.has(v.slice(LINE_PREFIX.length))));

/** The icon in plain text (a status chip, Markdown): an emoji as it is; a line icon has no text, so nothing. */
export const iconText = (v: string) => (v.startsWith(LINE_PREFIX) ? '' : v);
