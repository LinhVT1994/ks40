import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Loading from '../loading';
import ThemeFlip from './ThemeFlip';

export const metadata: Metadata = { title: 'Xem trước màn hình tải', robots: { index: false, follow: false } };

/** Shows the app's loading screen on its own, to look at it without waiting for a slow page. Development only. */
export default function LoadingPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <>
      <Loading />
      <ThemeFlip />
    </>
  );
}
