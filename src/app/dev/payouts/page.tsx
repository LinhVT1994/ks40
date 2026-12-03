import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import MonthlyPayouts from '@/features/consultations/components/admin/MonthlyPayouts';
import type { MonthlyPayouts as Data, PayoutItem } from '@/features/consultations/actions/earnings';

export const metadata: Metadata = { title: 'Xem trước kỳ trả tháng', robots: { index: false, follow: false } };

const item = (id: string, date: string, kind: PayoutItem['kind'], title: string | null, counterpart: string, net: number): PayoutItem =>
  ({ id, date: `${date}T05:00:00.000Z`, kind, title, counterpart, net });

const SAMPLE: Data = {
  period: '2026-11', date: '10/12/2026', schedule: { day: 10, minimum: 100_000 },
  rows: [
    { hostId: 'a', name: 'Linh Vu', email: null, payoutAccount: { bankBin: '970436', accountNumber: '0123456789', accountName: 'VU TUAN LINH' },
      amount: 1_170_000, itemsTotal: 1_170_000, earnedInMonth: 1_080_000, credit: 0, paid: false, paidAt: null, belowMinimum: false,
      items: [
        item('1', '2026-10-28', 'consultation', 'Buổi tư vấn', 'Trần Minh', 90_000),
        item('2', '2026-11-04', 'consultation', 'Gói 3 buổi', 'Lê Hoa', 450_000),
        item('3', '2026-11-12', 'shop', 'Revit MCP Server', 'Phạm An', 180_000),
        item('4', '2026-11-19', 'consultation', 'Buổi tư vấn', 'Ngô Bình', 270_000),
        item('5', '2026-11-27', 'shop', 'Template bản vẽ kết cấu', 'Đỗ Quân', 180_000),
      ] },
    { hostId: 'b', name: 'Ks 4.0', email: null, payoutAccount: { bankBin: '970422', accountNumber: '9988776655', accountName: 'NGUYEN VAN KS' },
      amount: 330_000, itemsTotal: 360_000, earnedInMonth: 360_000, credit: 30_000, paid: false, paidAt: null, belowMinimum: false,
      items: [item('6', '2026-11-08', 'consultation', 'Buổi tư vấn', 'Vũ Lan', 180_000), item('7', '2026-11-22', 'consultation', 'Buổi tư vấn', 'Hà My', 180_000)] },
    { hostId: 'c', name: 'Tuấn BIM', email: null, payoutAccount: null,
      amount: 270_000, itemsTotal: 270_000, earnedInMonth: 270_000, credit: 0, paid: false, paidAt: null, belowMinimum: false,
      items: [item('8', '2026-11-15', 'shop', 'Dynamo script đánh số phòng', 'Lý Khoa', 270_000)] },
    { hostId: 'd', name: 'Mai Anh', email: null, payoutAccount: { bankBin: '970407', accountNumber: '1903456789', accountName: 'TRAN MAI ANH' },
      amount: 45_000, itemsTotal: 45_000, earnedInMonth: 45_000, credit: 0, paid: false, paidAt: null, belowMinimum: true,
      items: [item('9', '2026-11-25', 'shop', 'Checklist nghiệm thu', 'Bùi Long', 45_000)] },
    { hostId: 'e', name: 'Hoàng Kiến Trúc', email: null, payoutAccount: { bankBin: '970418', accountNumber: '2111222333', accountName: 'HOANG VAN KIEN' },
      amount: 540_000, itemsTotal: 540_000, earnedInMonth: 540_000, credit: 0, paid: true, paidAt: '2026-12-02T03:00:00.000Z', belowMinimum: false,
      items: [item('10', '2026-11-06', 'consultation', 'Buổi tư vấn', 'Đinh Tú', 270_000), item('11', '2026-11-18', 'consultation', 'Buổi tư vấn', 'Mạc Hùng', 270_000)] },
  ],
};

/** Dev-only preview of the admin monthly payout run with sample data (buttons call real actions, so don't click Trả). */
export default function PayoutsPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <main className="mx-auto max-w-[960px] px-6 py-12">
      <h1 className="mb-1 text-2xl font-semibold">Xem trước: kỳ trả tháng (admin)</h1>
      <p className="mb-6 text-sm text-zinc-500">Dữ liệu mẫu. Giao diện thật ở /admin/payments → tab Thu nhập.</p>
      <MonthlyPayouts data={SAMPLE} />
    </main>
  );
}
