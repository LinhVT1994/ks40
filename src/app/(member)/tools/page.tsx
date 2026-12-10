import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowUpRight, Lock } from 'lucide-react';
import { auth } from '@/auth';
import { SITE_URL, ogCardUrl } from '@/lib/seo';
import { TOOLS, TOOL_GROUPS, type Tool } from '@/features/tools/registry';

export const metadata: Metadata = {
  title: 'Tiện ích',
  description: 'Tiện ích trên Lenote: thư viện prompt tiếng Việt cho Claude, ChatGPT, Sổ note (ghi chú, sticky note, Kanban) và từ điển thuật ngữ chuyên ngành.',
  alternates: { canonical: '/tools' },
  openGraph: { title: 'Tiện ích trên Lenote', url: `${SITE_URL}/tools`, images: [ogCardUrl({ title: 'Tiện ích', topic: 'Lenote', desc: 'Thư viện prompt và thuật ngữ chuyên ngành tiếng Việt.' })] },
};

const ACCESS_LABEL: Record<Tool['access'], string | null> = { all: null, member: 'Cần đăng nhập', premium: 'Premium' };

function ToolCard({ tool, locked }: { tool: Tool; locked: boolean }) {
  const Icon = tool.icon;
  const note = ACCESS_LABEL[tool.access];
  return (
    <li className="ui-glass-card ui-author-card rounded-3xl">
      {tool.href && <Link href={tool.href} className="absolute inset-0 z-[1] rounded-[inherit]" aria-label={tool.name} />}
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Icon size={20} strokeWidth={1.8} />
        </span>
        {tool.badge ? (
          <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-white">{tool.badge}</span>
        ) : tool.href ? <ArrowUpRight size={18} className="text-muted" /> : null}
      </div>
      <h3 className="mt-4 text-[17px] font-semibold leading-tight tracking-tight text-ink">{tool.name}</h3>
      <p className="mt-2 text-[15px] leading-snug text-muted">{tool.desc}</p>
      {note && (
        <p className="mt-auto pt-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.05] px-2.5 py-0.5 text-xs text-ink/75 dark:bg-white/[0.08]">
            {locked && <Lock size={11} />}{note}
          </span>
        </p>
      )}
    </li>
  );
}

export default async function ToolsPage() {
  const session = await auth();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const canUse = (t: Tool) => t.access === 'all' || (t.access === 'member' ? !!session?.user : role === 'PREMIUM' || role === 'ADMIN');
  const tools = TOOLS.filter(t => !t.show || t.show(role));

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <header className="ui-shop-head">
        <h1>Tiện ích<span>.</span></h1>
        <p>Những công cụ nhỏ giúp bạn làm việc với AI và tra cứu kiến thức nhanh hơn.</p>
      </header>

      {TOOL_GROUPS.map(g => {
        const list = tools.filter(t => t.group === g.key);
        if (!list.length) return null;
        return (
          <section key={g.key} className="mt-16">
            <h2 className="text-xl font-semibold tracking-tight text-ink">{g.label}</h2>
            <p className="mt-1 text-[15px] text-muted">{g.desc}</p>
            <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {list.map(t => <ToolCard key={t.slug} tool={t} locked={!canUse(t)} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
