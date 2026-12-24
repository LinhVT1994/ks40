import type { LinkCard } from '@/lib/lenote-markdown';

/** Ask the server for a page's card. `found` is false when the page could not be read: the card is then only the link. */
export async function requestLinkCard(input: string): Promise<{ card: LinkCard; found: boolean }> {
  const url = /^[a-z]+:/i.test(input) ? input : `https://${input}`;
  const res = await fetch('/api/link-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.card) throw new Error(data?.error ?? 'Không tạo được thẻ link');
  return data;
}
