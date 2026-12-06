import { requireAdmin } from '@/lib/authorization';
import { db } from '@/lib/db';
import { onBrain, type BrainLiveEvent } from '@/features/brain/server/live';

export const dynamic = 'force-dynamic';

/*
 * Live Brain activity for the admin map (Server-Sent Events). ?user= keeps one user's.
 * Events are sent in batches every 300 ms ("event: brain", data: an array), each with the user's name so the
 * map can draw a user it has not seen yet. Names and counts only, as on the map itself.
 */

const BATCH_MS = 300;
const names = new Map<string, { name: string | null; email: string | null; at: number }>();

async function userOf(id: string) {
  const hit = names.get(id);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit;
  const u = await db.user.findUnique({ where: { id }, select: { name: true, email: true } });
  const v = { name: u?.name ?? null, email: u?.email ?? null, at: Date.now() };
  names.set(id, v);
  return v;
}

export async function GET(req: Request) {
  try { await requireAdmin(); } catch { return new Response('Forbidden', { status: 403 }); }
  const only = new URL(req.url).searchParams.get('user');
  const enc = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      let queue: BrainLiveEvent[] = [];
      let timer: ReturnType<typeof setTimeout> | null = null;
      const send = (chunk: string) => { try { c.enqueue(enc.encode(chunk)); } catch { stop(); } };
      const flush = async () => {
        timer = null;
        const batch = queue; queue = [];
        const users = await Promise.all([...new Set(batch.map(e => e.userId))].map(async id => [id, await userOf(id)] as const));
        const who = new Map(users);
        send(`event: brain\ndata: ${JSON.stringify(batch.map(e => ({ ...e, user: { name: who.get(e.userId)?.name ?? null, email: who.get(e.userId)?.email ?? null } })))}\n\n`);
      };
      const off = onBrain(e => {
        if (only && e.userId !== only) return;
        queue.push(e);
        if (queue.length > 500) queue.shift();
        timer ??= setTimeout(() => { void flush(); }, BATCH_MS);
      });
      const beat = setInterval(() => send(': heartbeat\n\n'), 25_000);
      send(`event: ready\ndata: {}\n\n`);
      stop = () => { off(); clearInterval(beat); if (timer) clearTimeout(timer); };
      req.signal.addEventListener('abort', () => { stop(); try { c.close(); } catch { /* already closed */ } });
    },
    cancel() { stop(); },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' },
  });
}
