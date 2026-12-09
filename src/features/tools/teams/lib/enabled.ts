/**
 * Đội AI is hidden for now: off /tools, the admin menu and the sitemap, its pages answer 404 and its actions refuse.
 * The code and the data stay; set NEXT_PUBLIC_AI_TEAMS=1 (then rebuild, the value is inlined in client code) to bring
 * it back.
 */
export const teamsEnabled = () => process.env.NEXT_PUBLIC_AI_TEAMS === '1';
