import { atom, memberOf, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { ArticleCard, ArticleView } from '../types'

/*
 * A card under the row of each Lenote article call (get_article, search_articles from the lenote
 * MCP server, through the plugin or a server added by hand): title, topic, author, read time,
 * summary and a link to read it on Lenote. The server sends the data as `structuredContent`; the
 * text the model reads is untouched.
 */

const LENOTE_ARTICLE_TOOL = /^mcp__[^_].*lenote.*__(get_article|search_articles|get_my_article|list_my_articles)$/i
const LIST_MAX = 5

// One member per tool call: a ToolUse row's requestId is its call's tool_use_id.
const views = atom({ plugin: 'lenote', key: 'view' } as const, null)

/** The article view in an MCP result, wherever the engine keeps it. */
function viewIn(value: unknown): ArticleView | null {
  if (!value || typeof value !== 'object') return null
  const v = value as { kind?: unknown; structuredContent?: unknown }
  if (v.kind === 'article' || v.kind === 'articles') return value as ArticleView
  return v.structuredContent ? viewIn(v.structuredContent) : null
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const meta = (a: ArticleCard) =>
  [a.status ?? '', a.topic, a.author, a.readTime ? `${a.readTime} phút đọc` : '', a.locked ? a.audience : ''].filter(Boolean).join(' · ')

export const register: Register = on => {
  // Keep the view of each Lenote call so its row can draw it.
  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if (!LENOTE_ARTICLE_TOOL.test(e.tool) || ran.deny !== undefined || ran.isError) return ran

    const found = viewIn(ran.result)
    if (found) {
      await update($, memberOf(views, { requestId: e.tool_use_id }), () => found)
      return ran
    }
    // The engine kept only the text: ask the server once more for the data, without holding up the model.
    const [, server, ...rest] = e.tool.split('__')
    if (!server) return ran
    const input = e as unknown as Record<string, unknown>
    const args: Record<string, unknown> = {}
    for (const k of ['slug', 'query', 'topic', 'limit', 'id', 'status']) if (input[k] !== undefined) args[k] = input[k]
    void $.mcp
      .call(server, rest.join('__'), args)
      .then(r => {
        const view = viewIn(r)
        return view ? update($, memberOf(views, { requestId: e.tool_use_id }), () => view) : undefined
      })
      .catch(() => undefined)
    return ran
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const p = e.props
    if (!LENOTE_ARTICLE_TOOL.test(p.tool) || p.isRunning || p.isErrored || p.isInterrupted) return next(e)
    const view = (await read($, memberOf(views, e))) ?? viewIn(p.output)
    if (!view) return next(e)

    const row = await next(e)
    const { Box, Text, Link } = $.ui.resolve(e)
    const brand = (
      <Text dimColor>
        <Text bold>Lenote</Text>
        <Text color="#2997ff">.dev</Text>
        <Text> · Tri thức & công nghệ</Text>
      </Text>
    )

    if (view.kind === 'article') {
      const a = view.article
      return (
        <Box flexDirection="column">
          {row}
          <Box borderStyle="round" borderColor="#2997ff" flexDirection="column" paddingX={1} marginLeft={2}>
            {brand}
            <Text bold>{a.title}</Text>
            <Text dimColor>{meta(a)}</Text>
            {a.summary ? <Text>{clip(a.summary, 280)}</Text> : null}
            {a.tags && a.tags.length > 0 ? <Text dimColor>{a.tags.map(t => `#${t}`).join('  ')}</Text> : null}
            {a.note ? <Text color="yellow">Lý do từ chối: {a.note}</Text> : null}
            {a.locked ? <Text color="yellow">Toàn văn dành cho {a.audience.replace(/^Dành cho /, '').toLowerCase()}, đọc đầy đủ trên Lenote.</Text> : null}
            <Link href={a.url} label={a.status && a.status !== 'Đã đăng' ? 'Sửa trên Lenote ↗' : 'Đọc trên Lenote ↗'} />
          </Box>
        </Box>
      )
    }

    const shown = view.articles.slice(0, LIST_MAX)
    return (
      <Box flexDirection="column">
        {row}
        <Box borderStyle="round" borderColor="#2997ff" flexDirection="column" paddingX={1} marginLeft={2}>
          {brand}
          <Text dimColor>
            {view.heading ? `${view.heading} · ${view.articles.length} bài` : `${view.articles.length} bài viết${view.query ? ` cho “${view.query}”` : ' mới nhất'}`}
          </Text>
          {shown.map((a, i) => (
            <Box flexDirection="column" marginTop={1}>
              <Text bold>
                {i + 1}. {a.title}
              </Text>
              <Text dimColor>{meta(a)}</Text>
              <Link href={a.url} label={a.url} />
            </Box>
          ))}
          {view.articles.length > shown.length ? <Text dimColor>… và {view.articles.length - shown.length} bài khác</Text> : null}
        </Box>
      </Box>
    )
  })
}
