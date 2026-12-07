import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireMemberPage } from '@/features/tools/prompts/server/guard';
import { getPromptForEditAction, getPromptTaskOptionsAction, getPromptTopicOptionsAction } from '@/features/tools/prompts/actions/manage';
import PromptForm from '@/features/tools/prompts/components/PromptForm';

export const metadata: Metadata = { title: 'Sửa prompt', robots: { index: false, follow: false } };

export default async function EditMyPromptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireMemberPage(`/tools/prompts/mine/${id}`);
  const [prompt, topics, tasks] = await Promise.all([getPromptForEditAction(id), getPromptTopicOptionsAction(), getPromptTaskOptionsAction()]);
  if (!prompt) notFound();
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 md:px-8">
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools/prompts/mine" className="hover:text-primary">Prompt của tôi</Link> <span className="mx-1">›</span> <span className="text-ink">Sửa</span>
      </nav>
      <h1 className="mt-6 mb-10 text-3xl font-display font-medium tracking-tight text-ink">Sửa prompt</h1>
      <div><PromptForm initial={prompt} topics={topics} tasks={tasks} doneHref="/tools/prompts/mine" /></div>
    </div>
  );
}
