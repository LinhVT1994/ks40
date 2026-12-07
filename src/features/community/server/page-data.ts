import 'server-only';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { listSpaces } from './community';

/** Who is reading a feed page (from the database, so a locked account reads as signed out) and where they may post. */
export async function feedViewer() {
  const id = (await auth())?.user?.id;
  const u = id ? await db.user.findUnique({ where: { id }, select: { id: true, name: true, image: true, role: true, status: true } }) : null;
  const user = u && u.status === 'ACTIVE' ? u : null;
  const { channels, groups } = await listSpaces(user);
  const spaces = [...channels, ...groups].map(s => ({ slug: s.slug, name: s.name, icon: s.icon, kind: s.kind }));
  return { user, isAdmin: user?.role === 'ADMIN', spaces, me: user ? { name: user.name, image: user.image } : null };
}
