import Link from 'next/link';
import type { Metadata } from 'next';
import { requireMemberPage } from '@/features/tools/prompts/server/guard';
import { getPromptTaskOptionsAction, getPromptTopicOptionsAction } from '@/features/tools/prompts/actions/manage';
import PromptForm from '@/features/tools/prompts/components/PromptForm';

export const metadata: Metadata = { title: 'Đóng góp prompt', robots: { index: false, follow: false } };

export default async function NewPromptPage() {
  await requireMemberPage('/tools/prompts/new');
  const [topics, tasks] = await Promise.all([getPromptTopicOptionsAction(), getPromptTaskOptionsAction()]);
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 md:px-8 animate-in fade-in duration-500">
      <nav className="pt-8 text-sm text-muted" aria-label="Breadcrumb">
        <Link href="/tools/prompts" className="hover:text-primary">Thư viện Prompt</Link> <span className="mx-1">›</span> <span className="text-ink">Đóng góp prompt</span>
      </nav>
      <header className="mt-6 mb-10 max-w-2xl">
        <h1 className="text-3xl font-display font-medium tracking-tight text-ink md:text-4xl">Đóng góp prompt<span className="text-primary">.</span></h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">
          Chia sẻ một prompt bạn hay dùng. Admin duyệt rồi đăng lên thư viện, kèm tên bạn.
          Bạn có thể lưu nháp và quay lại sửa trong <Link href="/tools/prompts/mine" className="text-primary hover:underline">Prompt của tôi</Link>.
        </p>
      </header>
      <PromptForm topics={topics} tasks={tasks} doneHref="/tools/prompts/mine" />
    </div>
  );
}
