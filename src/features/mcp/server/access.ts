/** Which audiences a role may read in full; mirrors the article page. Shared by the article and comment tools. */
export function readableAudiences(role: string | undefined): string[] {
  if (role === 'ADMIN') return ['PUBLIC', 'MEMBERS', 'PREMIUM', 'PRIVATE'];
  if (role === 'PREMIUM') return ['PUBLIC', 'MEMBERS', 'PREMIUM'];
  if (role === 'MEMBER') return ['PUBLIC', 'MEMBERS'];
  return ['PUBLIC'];
}
