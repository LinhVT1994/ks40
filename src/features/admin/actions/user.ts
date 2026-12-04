'use server';

import { auth } from '@/auth';
import { db } from '@/lib/db';
import { NotificationType, Role, UserStatus } from '@prisma/client';
import { createNotificationAction } from '@/lib/notifications';
import { revalidatePath } from 'next/cache';

async function requireAdmin() {
  const session = await auth();
  const role    = (session?.user as { role?: string })?.role;
  if (role !== 'ADMIN') throw new Error('Unauthorized');
}

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  status: UserStatus;
  canWrite: boolean;
  canConsult: boolean;
  canSell: boolean;
  createdAt: Date;
  _count: { articles: number; readHistories: number };
  /** Their request to write for Lenote, if they made one (fields as topic labels). */
  contributor: { fields: string[]; description: string; status: 'PENDING' | 'APPROVED' | 'DECLINED'; createdAt: Date } | null;
};

export async function getAdminUsersAction(options: {
  search?: string;
  role?: Role;
  status?: UserStatus;
  page?: number;
  limit?: number;
} = {}) {
  await requireAdmin();

  const { search, role, status, page = 1, limit = 10 } = options;

  const where = {
    ...(role   && { role }),
    ...(status && { status }),
    ...(search && {
      OR: [
        { name:  { contains: search, mode: 'insensitive' as const } },
        { email: { contains: search, mode: 'insensitive' as const } },
      ],
    }),
  };

  const [users, total, adminCount, premiumCount, memberCount, activeCount, lockedCount] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip:    (page - 1) * limit,
      take:    limit,
      select: {
        id: true, name: true, email: true, image: true,
        role: true, status: true, canWrite: true, canConsult: true, canSell: true, createdAt: true,
        _count: { select: { articles: true, readHistories: true } },
        contributorApplication: { select: { topicIds: true, description: true, status: true, createdAt: true } },
      },
    }),
    db.user.count({ where }),
    db.user.count({ where: { ...where, role: Role.ADMIN   } }),
    db.user.count({ where: { ...where, role: Role.PREMIUM } }),
    db.user.count({ where: { ...where, role: Role.MEMBER  } }),
    db.user.count({ where: { ...where, status: UserStatus.ACTIVE } }),
    db.user.count({ where: { ...where, status: UserStatus.LOCKED } }),
  ]);

  const fieldIds = [...new Set(users.flatMap(u => u.contributorApplication?.topicIds ?? []))];
  const fieldLabels = new Map(
    (fieldIds.length ? await db.topic.findMany({ where: { id: { in: fieldIds } }, select: { id: true, label: true } }) : [])
      .map(t => [t.id, t.label] as const),
  );

  return {
    users: users.map(({ contributorApplication: app, ...u }) => ({
      ...u,
      contributor: app ? {
        fields: app.topicIds.map(id => fieldLabels.get(id)).filter((l): l is string => !!l),
        description: app.description, status: app.status, createdAt: app.createdAt,
      } : null,
    })) as AdminUser[],
    total,
    totalPages: Math.ceil(total / limit),
    page,
    counts: { all: total, Admin: adminCount, Premium: premiumCount, Member: memberCount, active: activeCount, locked: lockedCount },
  };
}

export async function updateUserRoleAction(id: string, role: Role) {
  await requireAdmin();
  await db.user.update({ where: { id }, data: { role } });
  revalidatePath('/admin/users');
}

export async function toggleUserStatusAction(id: string) {
  await requireAdmin();
  const user = await db.user.findUnique({ where: { id }, select: { status: true } });
  if (!user) throw new Error('User not found');
  const next = user.status === 'ACTIVE' ? UserStatus.LOCKED : UserStatus.ACTIVE;
  await db.user.update({ where: { id }, data: { status: next } });
  revalidatePath('/admin/users');
}

export async function toggleUserCanWriteAction(id: string) {
  await requireAdmin();
  const user = await db.user.findUnique({
    where: { id },
    select: { canWrite: true, contributorApplication: { select: { status: true } } },
  });
  if (!user) throw new Error('User not found');
  const canWrite = !user.canWrite;
  await db.user.update({ where: { id }, data: { canWrite } });

  // Granting writing to someone who asked for it answers their request.
  if (canWrite && user.contributorApplication?.status === 'PENDING') {
    await db.contributorApplication.update({ where: { userId: id }, data: { status: 'APPROVED', reviewedAt: new Date() } });
    await createNotificationAction(id, NotificationType.SYSTEM, 'Bạn đã trở thành cộng tác viên của Lenote', {
      message: 'Quyền viết bài đã được bật. Bắt đầu bài viết đầu tiên của bạn nhé!',
      link: '/write',
    });
  }
  revalidatePath('/admin/users');
}

/** Declines a pending request to write for Lenote and lets the member know. */
export async function declineContributorAction(id: string) {
  await requireAdmin();
  const app = await db.contributorApplication.findUnique({ where: { userId: id }, select: { status: true } });
  if (app?.status !== 'PENDING') return;
  await db.contributorApplication.update({ where: { userId: id }, data: { status: 'DECLINED', reviewedAt: new Date() } });
  await createNotificationAction(id, NotificationType.SYSTEM, 'Về đăng ký cộng tác viên của bạn', {
    message: 'Lenote chưa thể nhận thêm cộng tác viên ở lĩnh vực này lúc này. Cảm ơn bạn đã quan tâm!',
  });
  revalidatePath('/admin/users');
}

export async function toggleUserCanConsultAction(id: string) {
  await requireAdmin();
  const user = await db.user.findUnique({ where: { id }, select: { canConsult: true, username: true } });
  if (!user) throw new Error('User not found');
  await db.user.update({ where: { id }, data: { canConsult: !user.canConsult } });
  revalidatePath('/admin/users');
  // The booking button lives on the public profile.
  revalidatePath(`/@${user.username || id}`);
}

export async function toggleUserCanSellAction(id: string) {
  await requireAdmin();
  const user = await db.user.findUnique({ where: { id }, select: { canSell: true } });
  if (!user) throw new Error('User not found');
  await db.user.update({ where: { id }, data: { canSell: !user.canSell } });
  revalidatePath('/admin/users');
  revalidatePath('/shop');
}
