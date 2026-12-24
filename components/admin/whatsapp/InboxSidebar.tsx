"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Receipt, Search } from "lucide-react";
import {
  formatListTime,
  INBOX_FILTERS,
  messageSummary,
  type ConversationListItem,
  type InboxFilter,
} from "@/lib/whatsappTypes";
import StatusTicks from "./StatusTicks";
import { usePolling } from "./usePolling";

const FILTER_LABELS: Record<InboxFilter, { ar: string; en: string }> = {
  ALL: { ar: "الكل", en: "All" },
  UNREAD: { ar: "غير مقروءة", en: "Unread" },
  RECEIPT: { ar: "إيصال غير مراجع", en: "Unreviewed receipt" },
  DONE: { ar: "منتهية", en: "Done" },
};
const PAGE_SIZE = 50;

type ListState = {
  conversations: ConversationListItem[];
  hasMore: boolean;
  counts: { unread: number; receipts: number };
};

export default function InboxSidebar({
  locale,
  activeId,
}: {
  locale: string;
  activeId?: string;
}) {
  const lang = locale === "ar" ? "ar" : "en";
  const t = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const [filter, setFilter] = useState<InboxFilter>("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [data, setData] = useState<ListState | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const params = new URLSearchParams({ filter, q: query, limit: String(limit) }).toString();
  usePolling(
    async (isStale) => {
      try {
        const res = await fetch(`/api/whatsapp/conversations?${params}`);
        if (!res.ok) throw new Error(String(res.status));
        const next = (await res.json()) as ListState;
        if (isStale()) return;
        setData(next);
        setFailed(false);
      } catch {
        if (!isStale()) setFailed(true);
      }
    },
    5_000,
    params,
  );

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b border-slate-200 p-3">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("ابحث بالاسم أو الرقم أو الطالب", "Search name, number or student")}
            aria-label={t("بحث في المحادثات", "Search conversations")}
            className="w-full rounded-lg border border-slate-300 py-2 pe-3 ps-9 text-sm outline-none focus:border-csps-navy focus:ring-2 focus:ring-csps-navy/20"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {INBOX_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setLimit(PAGE_SIZE);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filter === f
                  ? "bg-csps-navy text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {FILTER_LABELS[f][lang]}
              {f === "UNREAD" && !!data?.counts.unread && ` (${data.counts.unread})`}
            </button>
          ))}
        </div>
      </div>

      {failed && (
        <p role="alert" className="bg-amber-50 px-4 py-2 text-xs text-amber-800">
          {t("تعذر تحديث المحادثات، تجري إعادة المحاولة", "Couldn't refresh conversations, retrying")}
        </p>
      )}

      <div className="flex-1 overflow-y-auto">
        {data?.conversations.length === 0 && (
          <p className="px-6 py-12 text-center text-sm text-slate-500">
            {query || filter !== "ALL"
              ? t("لا توجد محادثات مطابقة", "No matching conversations")
              : t(
                  "تظهر المحادثات هنا عند إرسال تذكير أو وصول رسالة من ولي أمر",
                  "Conversations appear here once a reminder is sent or a parent writes",
                )}
          </p>
        )}

        {data?.conversations.map((c) => (
          <Link
            key={c.id}
            href={`/${locale}/admin/whatsapp/${c.id}`}
            aria-current={c.id === activeId ? "page" : undefined}
            className={`block border-b border-slate-100 px-4 py-3 transition-colors ${
              c.id === activeId ? "bg-csps-steelBg" : "hover:bg-slate-50"
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate text-sm font-bold text-slate-800">
                {c.name ? <bdi>{c.name}</bdi> : <bdi dir="ltr">+{c.waId}</bdi>}
              </span>
              <span className="shrink-0 text-[11px] text-slate-500">
                {formatListTime(c.lastMessageAt, locale)}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              {c.last?.direction === "OUTBOUND" && (
                <StatusTicks status={c.last.status} locale={locale} />
              )}
              <span
                dir="auto"
                className={`flex-1 truncate text-start text-[13px] ${
                  c.unreadCount > 0 ? "font-medium text-slate-800" : "text-slate-500"
                }`}
              >
                {c.last && messageSummary(c.last, locale)}
              </span>
              {c.hasUnreviewedReceipt && (
                <span
                  title={t("إيصال لم تتم مراجعته", "Unreviewed receipt")}
                  role="img"
                  aria-label={t("إيصال لم تتم مراجعته", "Unreviewed receipt")}
                >
                  <Receipt className="h-4 w-4 text-csps-gold" />
                </span>
              )}
              {c.unreadCount > 0 && (
                <span className="min-w-[20px] rounded-full bg-emerald-600 px-1.5 text-center text-[11px] font-bold leading-5 text-white">
                  {c.unreadCount}
                </span>
              )}
            </div>
          </Link>
        ))}

        {data?.hasMore && (
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE_SIZE)}
            className="w-full py-3 text-sm font-medium text-csps-navy hover:bg-slate-50"
          >
            {t("عرض المزيد", "Show more")}
          </button>
        )}
      </div>
    </div>
  );
}
