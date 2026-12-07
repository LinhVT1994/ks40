'use client';

/**
 * Links for the community's client components: Cộng đồng is served on Lenote itself (lenote.dev/community), so a
 * community page (c) and a Lenote page (m) are linked as they are; login signs in, then comes back to the page.
 * The same shape as communityLinks() on the server.
 */
const LINKS = {
  c: (href: string) => href,
  m: (href: string) => href,
  /** Sign in, then come back to this community page ("/community/x"). */
  login: (path: string) => `/login?callbackUrl=${encodeURIComponent(path)}`,
};

export function useCommunityLinks() {
  return LINKS;
}
