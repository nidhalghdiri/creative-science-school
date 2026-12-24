"use client";

// One open conversation: header actions, live messages and the composer.

import Link from "next/link";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, CheckCircle2, Pencil, RotateCcw, Users, X } from "lucide-react";
import { openConversation, setConversationDone, updateDisplayName } from "@/app/actions/whatsapp";
import {
  dayKey,
  formatDay,
  isWindowOpen,
  type ConversationHeader,
  type InboxMessage,
} from "@/lib/whatsappTypes";
import Composer from "./Composer";
import Lightbox from "./Lightbox";
import MessageBubble from "./MessageBubble";
import { usePolling } from "./usePolling";

export default function ChatPane({
  locale,
  initial,
}: {
  locale: string;
  initial: { conversation: ConversationHeader; messages: InboxMessage[]; cursor: string };
}) {
  const t = (ar: string, en: string) => (locale === "ar" ? ar : en);
  const [conversation, setConversation] = useState(initial.conversation);
  const [byId, setById] = useState(() => new Map(initial.messages.map((m) => [m.id, m])));
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [showStudents, setShowStudents] = useState(false);
  const [editingName, setEditingName] = useState<string | null>(null);
  const [actionFailed, setActionFailed] = useState(false);
  const cursor = useRef(initial.cursor);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const id = conversation.id;

  const merge = useCallback((incoming: InboxMessage[]) => {
    if (incoming.length === 0) return;
    setById((prev) => {
      const next = new Map(prev);
      for (const m of incoming) next.set(m.id, m);
      return next;
    });
  }, []);

  const messages = useMemo(
    () =>
      [...byId.values()].sort(
        (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
      ),
    [byId],
  );

  useEffect(() => {
    openConversation(id).catch(() => {});
  }, [id]);

  usePolling(
    async (isStale) => {
      const res = await fetch(
        `/api/whatsapp/messages?conversationId=${id}&after=${encodeURIComponent(cursor.current)}`,
      );
      if (!res.ok || isStale()) return;
      const data = (await res.json()) as typeof initial;
      if (isStale()) return;
      cursor.current = data.cursor;
      setConversation(data.conversation);
      merge(data.messages);
      // Staff are looking at the chat (polling stops in hidden tabs).
      if (data.conversation.unreadCount > 0) openConversation(id).catch(() => {});
    },
    3_000,
    id,
  );

  // Follow new messages and late-loading images, unless staff scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !content.current) return;
    const follow = () => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  const act = async (action: () => Promise<void>, patch: Partial<ConversationHeader>) => {
    setActionFailed(false);
    try {
      await action();
      setConversation((c) => ({ ...c, ...patch }));
    } catch {
      setActionFailed(true);
    }
  };

  const saveName = () => {
    const name = (editingName ?? "").trim();
    setEditingName(null);
    act(() => updateDisplayName(id, name), { displayName: name || null });
  };

  const name = conversation.displayName || conversation.profileName;
  const done = conversation.status === "DONE";
  const button =
    "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors";

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <Link
          href={`/${locale}/admin/whatsapp`}
          aria-label={t("رجوع إلى المحادثات", "Back to conversations")}
          className="p-1 text-slate-500 lg:hidden"
        >
          <ArrowRight className="h-5 w-5 ltr:-scale-x-100" />
        </Link>
        <div className="min-w-0 flex-1">
          {editingName !== null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
              className="flex items-center gap-1"
            >
              <input
                autoFocus
                value={editingName}
                maxLength={120}
                onChange={(e) => setEditingName(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setEditingName(null)}
                aria-label={t("اسم العرض", "Display name")}
                placeholder={t("مثال: ولي أمر أحمد سالم", "e.g. Father of Ahmed Salim")}
                className="w-64 max-w-full rounded-lg border border-slate-300 px-2 py-1 text-sm outline-none focus:border-csps-navy"
              />
              <button type="submit" aria-label={t("حفظ", "Save")} className="p-1.5 text-emerald-700">
                <Check className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setEditingName(null)}
                aria-label={t("إلغاء", "Cancel")}
                className="p-1.5 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1">
              <h1 className="truncate font-bold text-slate-800">
                {name ? <bdi>{name}</bdi> : <bdi dir="ltr">+{conversation.waId}</bdi>}
              </h1>
              <button
                type="button"
                onClick={() => setEditingName(conversation.displayName ?? "")}
                aria-label={t("تعديل الاسم", "Edit name")}
                title={t("تعديل الاسم", "Edit name")}
                className="p-1.5 text-slate-400 hover:text-csps-navy"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {name && (
            <p className="text-xs text-slate-500">
              <bdi dir="ltr">+{conversation.waId}</bdi>
            </p>
          )}
        </div>

        {conversation.students.length > 0 && (
          <div className="relative">
            <button
              type="button"
              aria-expanded={showStudents}
              onClick={() => setShowStudents((s) => !s)}
              className={`${button} bg-slate-100 text-slate-700 hover:bg-slate-200`}
            >
              <Users className="h-4 w-4" />
              {t("الطلاب", "Students")} ({conversation.students.length})
            </button>
            {showStudents && (
              <ul className="absolute end-0 top-full z-20 mt-1 w-72 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-lg">
                {conversation.students.map((s) => (
                  <li key={s.id} className="px-4 py-2.5 text-sm">
                    <p className="font-medium text-slate-800">
                      <bdi>{s.name}</bdi>
                    </p>
                    <p className="text-xs text-slate-500">
                      {t("رقم NetSuite:", "NetSuite ID:")} <bdi>{s.id}</bdi>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={() =>
            act(() => setConversationDone(id, !done), { status: done ? "OPEN" : "DONE" })
          }
          className={`${button} ${
            done
              ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
              : "bg-csps-navy text-white hover:bg-csps-navyLight"
          }`}
        >
          {done ? <RotateCcw className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          {done ? t("إعادة فتح", "Reopen") : t("إنهاء", "Mark done")}
        </button>
        {actionFailed && (
          <p role="alert" className="w-full text-xs text-red-700">
            {t("لم يتم حفظ التغيير، حاول مرة أخرى", "The change wasn't saved, try again")}
          </p>
        )}
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        }}
        className="flex-1 overflow-y-auto px-4 py-4 lg:px-8"
      >
        <div ref={content} className="space-y-2">
          {messages.map((m, i) => (
            <Fragment key={m.id}>
              {(i === 0 || dayKey(messages[i - 1].createdAt) !== dayKey(m.createdAt)) && (
                <p className="py-2 text-center text-xs text-slate-500">
                  {formatDay(m.createdAt, locale)}
                </p>
              )}
              <MessageBubble m={m} locale={locale} onOpenImage={setLightbox} />
            </Fragment>
          ))}
        </div>
      </div>

      <Composer
        locale={locale}
        conversationId={id}
        windowOpen={isWindowOpen(conversation.lastInboundAt)}
        onSent={(m) => {
          atBottom.current = true;
          merge([m]);
        }}
      />
      {lightbox && (
        <Lightbox
          src={lightbox}
          closeLabel={t("إغلاق", "Close")}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
