import * as React from "react";
import AdminSidebar from "@/features/admin/components/AdminSidebar";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="ui-admin flex bg-canvas font-sans text-ink h-screen overflow-hidden">
      <React.Suspense fallback={<div className="ui-admin-sidebar hidden w-60 shrink-0 lg:block" />}>
        <AdminSidebar />
      </React.Suspense>
      <main data-note-surface className="flex-1 flex flex-col h-screen overflow-y-auto overflow-x-auto w-full relative">
        {children}
      </main>
    </div>
  );
}
