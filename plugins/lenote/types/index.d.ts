/** One article as the Lenote MCP server sends it in `structuredContent` (src/features/mcp/server/ui.ts). */
export type ArticleCard = {
  slug: string
  title: string
  summary: string | null
  url: string
  topic: string
  author: string
  publishedAt: string | null
  readTime: number
  audience: string
  locked: boolean
  image: string | null
  tags?: string[]
  series?: string | null
  /** The viewer's own article (get_my_article, list_my_articles). */
  id?: string
  status?: string | null
  note?: string | null
}

export type ArticleView =
  | { kind: 'article'; article: ArticleCard }
  | { kind: 'articles'; query: string | null; articles: ArticleCard[]; heading?: string }

declare module 'claude-code' {
  interface PluginState {
    /** Per tool call (`id` = tool_use_id): what to draw under that call's row. */
    'lenote': { view: ArticleView | null }
  }
}
