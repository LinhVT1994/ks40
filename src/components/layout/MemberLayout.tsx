import * as React from "react";
import MemberHeader from "@/features/member/components/MemberHeader";
import MemberFooter from "@/features/member/components/MemberFooter";
import CodeThemeSync from "@/components/shared/CodeThemeSync";
import PageViewTracker from "@/components/shared/PageViewTracker";
import { getAnnouncementAction } from "@/features/admin/actions/config";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getSiteFeatures } from "@/lib/features";

export default async function MemberLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [announcement, features] = await Promise.all([getAnnouncementAction(), getSiteFeatures()]);

  const session = await auth();
  let codeTheme: string | null = null;
  if (session?.user?.id) {
    const prefs = await db.userOnboarding.findUnique({
      where: { userId: session.user.id },
      select: { codeTheme: true },
    });
    codeTheme = prefs?.codeTheme ?? null;
  }

  return (
    <div className="ui-member-shell flex flex-col bg-background-light dark:bg-background-dark font-sans text-zinc-800 dark:text-slate-100 min-h-screen relative">
      <CodeThemeSync codeTheme={codeTheme} />
      <PageViewTracker />

      <MemberHeader announcement={announcement} session={session} booksEnabled={features.books} />

      <main id="main-content" className="ui-member-main flex-1 flex flex-col relative z-10 min-w-0">
        {/* Main Content Dashboard */}
        <div data-focus-container className="w-full flex-1 flex flex-col">
          {children}
        </div>

        <MemberFooter booksEnabled={features.books} />
      </main>
    </div>
  );
}
