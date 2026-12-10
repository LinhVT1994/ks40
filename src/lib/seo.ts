/**
 * Centralized SEO constants. KHÔNG tạo fallback URL ở chỗ khác —
 * mọi file (layout, sitemap, robots, generateMetadata, JSON-LD) đều phải import từ đây.
 */

export const SITE_URL  = (process.env.NEXT_PUBLIC_BASE_URL ?? 'https://lenote.dev').replace(/\/+$/, '');
export const SITE_NAME = 'Lenote';
/** The other name the site is known by, for Google's site name (WebSite structured data): its domain. */
export const SITE_ALTERNATE_NAME = 'Lenote.dev';
export const SITE_DESCRIPTION =
  'Lenote: bài viết chuyên sâu bằng tiếng Việt về lập trình, AI, DevOps, dữ liệu, BIM/Revit và kết cấu, do người làm nghề viết. Kèm thuật ngữ chuyên ngành, công cụ và plugin cho kỹ sư.';
/** Short, keyword-first tagline used in the home page title. */
export const SITE_TAGLINE = 'Kiến thức lập trình, AI, DevOps và BIM bằng tiếng Việt';
export const SITE_KEYWORDS = [
  'Lenote',
  'Lenote.dev',
  'blog lập trình tiếng Việt',
  'học lập trình',
  'kiến thức lập trình',
  'trí tuệ nhân tạo',
  'AI cho lập trình viên',
  'DevOps',
  'Docker Kubernetes',
  'khoa học dữ liệu',
  'BIM',
  'Revit',
  'kỹ sư xây dựng',
  'kết cấu',
  'thuật ngữ công nghệ',
  'MCP server',
  'plugin Revit',
  'tài liệu kỹ thuật tiếng Việt',
];

/** Absolute URL of the generic share card (`/og`) for a page without its own picture. */
export function ogCardUrl(card: { title: string; topic?: string; desc?: string; author?: string }) {
  const params = new URLSearchParams(Object.entries(card).filter((e): e is [string, string] => !!e[1]));
  return `${SITE_URL}/og?${params}`;
}
