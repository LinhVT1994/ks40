'use server';

import { db } from '@/lib/db';
import { teamsEnabled } from '../lib/enabled';

/** Counts a use of a team (copied, or opened in an assistant). Never throws. */
export async function countTeamCopyAction(teamId: string) {
  if (!teamsEnabled() || typeof teamId !== 'string' || !teamId) return;
  await db.aiTeam.update({ where: { id: teamId, status: 'PUBLISHED' }, data: { copyCount: { increment: 1 } } }).catch(() => null);
}
