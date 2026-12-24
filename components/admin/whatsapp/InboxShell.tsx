"use client";

// Split view: the conversation list stays while the chat pane changes. On small
// screens it shows one at a time. The negative margin cancels the admin padding.

import { useParams } from "next/navigation";
import InboxSidebar from "./InboxSidebar";

export default function InboxShell({
  locale,
  children,
}: {
  locale: string;
  children: React.ReactNode;
}) {
  const activeId = useParams<{ id?: string }>().id;
  return (
    <div className="-m-8 flex h-[calc(100vh-4rem)] overflow-hidden bg-white">
      <aside
        className={`w-full lg:w-[340px] shrink-0 border-e border-slate-200 ${
          activeId ? "hidden lg:block" : ""
        }`}
      >
        <InboxSidebar locale={locale} activeId={activeId} />
      </aside>
      <section className={`flex-1 min-w-0 bg-slate-100 ${activeId ? "" : "hidden lg:block"}`}>
        {children}
      </section>
    </div>
  );
}
