import { SITE_URL } from '@/lib/seo';
import type { ConsultationEmail } from '@/lib/email';

/** Sent to the student when the teacher marks a session done: thanks, and an invitation to review it. */
export function completedEmail({ to, hostName, when }: { to: string; hostName: string; when: string }): ConsultationEmail {
  return {
    to,
    subject: `Buổi tư vấn với ${hostName} đã hoàn thành`,
    heading: 'Buổi tư vấn đã hoàn thành',
    lines: [
      `**${hostName}** đã đánh dấu buổi trò chuyện vào **${when}** là **hoàn thành**.`,
      'Bạn thấy buổi học thế nào? Một vài dòng đánh giá giúp người tư vấn làm tốt hơn và giúp những người đến sau chọn đúng người.',
    ],
    ctaUrl: `${SITE_URL}/consultations`,
    ctaLabel: 'Đánh giá buổi học',
  };
}
