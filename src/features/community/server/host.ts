import 'server-only';

/**
 * Links for the community pages. Cộng đồng is served on Lenote itself (lenote.dev/community), so a community page
 * (c) and a Lenote page (m) are linked as they are; login signs in, then comes back to the page.
 */
export async function communityLinks() {
  return {
    /** A community page ("/community/x"). */
    c: (href: string) => href,
    /** A Lenote page (profile, settings, /mcp). */
    m: (href: string) => href,
    /** Sign in, then come back to this community page ("/community/x"). */
    login: (path: string) => `/login?callbackUrl=${encodeURIComponent(path)}`,
  };
}
