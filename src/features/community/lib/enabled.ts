/**
 * Cộng đồng is hidden for now: off the menus, search shortcuts, sitemap and MCP tools, and its pages answer 404. The code
 * stays; set NEXT_PUBLIC_COMMUNITY=1 (then rebuild, the value is inlined in client code) to bring it back.
 */
export const communityEnabled = () => process.env.NEXT_PUBLIC_COMMUNITY === '1';
