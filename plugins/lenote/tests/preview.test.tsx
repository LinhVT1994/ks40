import { expect, test } from 'claude-code/testing'

const TOOL = 'mcp__plugin_lenote_lenote__get_article'
const ARTICLE = {
  kind: 'article',
  article: {
    slug: 'revit-api', title: 'Revit API cho người mới', summary: 'Bắt đầu với Revit API từ con số 0.',
    url: 'https://lenote.dev/article/revit-api', topic: 'BIM', author: 'Nguyễn A', publishedAt: null,
    readTime: 8, audience: 'Công khai', locked: false, image: null, tags: ['revit'],
  },
}
const LIST = {
  kind: 'articles', query: 'revit',
  articles: [ARTICLE.article, { ...ARTICLE.article, slug: 'b', title: 'Tự động hoá Revit', locked: true, audience: 'Dành cho hội viên' }],
}

const row = (tool: string, id: string) => ({
  plugin: 'lenote',
  component: 'ToolUse',
  requestId: id,
  props: { tool_use_id: id, tool, input: { slug: 'revit-api' }, isRunning: false, isErrored: false, isInterrupted: false },
}) as const

test('a Lenote article call gets its card under the row, on every surface', async ($, on) => {
  on('tool.call', () => ({ result: { content: [{ type: 'text', text: '# Revit API' }], structuredContent: ARTICLE } }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  await $.tool.call({ tool: TOOL, slug: 'revit-api', tool_use_id: 't1' } as never)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...row(TOOL, 't1'), surface } as never)
    expect((await ui.find({ type: 'Text', text: /engine row/ }))?.text).toBe('engine row')
    expect((await ui.find({ type: 'Text', text: /Revit API cho người mới/ }))?.text).toBe('Revit API cho người mới')
    expect((await ui.find({ type: 'Text', text: /8 phút đọc/ }))?.text).toBe('BIM · Nguyễn A · 8 phút đọc')
    await ui.unmount()
  }
})

test('a search shows the list with what is members-only', async ($, on) => {
  on('tool.call', () => ({ result: { structuredContent: LIST } }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  await $.tool.call({ tool: 'mcp__plugin_lenote_lenote__search_articles', query: 'revit', tool_use_id: 't2' } as never)

  const ui = await $.ui.mount({ ...row('mcp__plugin_lenote_lenote__search_articles', 't2'), surface: 'terminal' } as never)
  expect((await ui.find({ type: 'Text', text: /bài viết/ }))?.text).toBe('2 bài viết cho “revit”')
  expect((await ui.find({ type: 'Text', text: /hội viên/ }))?.text).toBe('BIM · Nguyễn A · 8 phút đọc · Dành cho hội viên')
  await ui.unmount()
})

test('other tools keep their own row', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine row</Text>
  })
  const ui = await $.ui.mount({ ...row('Bash', 't3'), surface: 'terminal' } as never)
  expect((await ui.find({ type: 'Text', text: /Lenote/ }))).toBeUndefined()
  await ui.unmount()
})
