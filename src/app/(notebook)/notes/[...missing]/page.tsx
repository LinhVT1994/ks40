import { notFound } from 'next/navigation';

/** Any address in Sổ note that no page answers: its own 404 (not-found.tsx beside it), in its frame. */
export default function Missing() {
  notFound();
}
