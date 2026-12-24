// Payment receipts sent by parents: the accounting team's work queue.

import Link from "next/link";
import { requireAdminPage } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
import { parseStudentRefs, unreviewedReceipt } from "@/lib/whatsappInbox";
import { formatDateTime } from "@/lib/whatsappTypes";
import { ReceiptThumbnail, ReviewToggle } from "@/components/admin/whatsapp/ReceiptCells";

const PAGE_SIZE = 50;
const FILTERS = [
  { key: "unreviewed", ar: "لم تتم المراجعة", en: "Unreviewed", where: unreviewedReceipt },
  {
    key: "reviewed",
    ar: "تمت المراجعة",
    en: "Reviewed",
    where: { isPaymentReceipt: true, receiptReviewed: true },
  },
  { key: "all", ar: "الكل", en: "All", where: { isPaymentReceipt: true } },
];

export default async function ReceiptsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ filter?: string; page?: string }>;
}) {
  const { locale } = await params;
  await requireAdminPage(locale);
  const query = await searchParams;
  const lang = locale === "ar" ? "ar" : "en";
  const t = (ar: string, en: string) => (lang === "ar" ? ar : en);

  const filter = FILTERS.find((f) => f.key === query.filter) ?? FILTERS[0];
  const page = Math.min(Math.max(Math.trunc(Number(query.page)) || 1, 1), 10_000);

  const [receipts, total] = await Promise.all([
    prisma.whatsAppMessage.findMany({
      where: filter.where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { conversation: true },
    }),
    prisma.whatsAppMessage.count({ where: filter.where }),
  ]);
  const href = (f: string, p = 1) =>
    `/${locale}/admin/whatsapp/receipts?filter=${f}${p > 1 ? `&page=${p}` : ""}`;
  const pageLink =
    "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">
          {t("إيصالات الدفع", "Payment receipts")}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {t(
            "الصور والملفات التي أرسلها أولياء الأمور عبر واتساب",
            "Photos and files parents sent on WhatsApp",
          )}
        </p>
      </div>

      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={href(f.key)}
            aria-current={f.key === filter.key ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              f.key === filter.key
                ? "bg-csps-navy text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            {f[lang]}
          </Link>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              {[
                t("الإيصال", "Receipt"),
                t("ولي الأمر", "Parent"),
                t("الطالب", "Student"),
                t("القسط", "Installment"),
                t("المبلغ (ر.ع.)", "Amount (OMR)"),
                t("وقت الاستلام", "Received"),
                t("المراجعة", "Review"),
              ].map((h) => (
                <th key={h} className="whitespace-nowrap px-4 py-3 text-start font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {receipts.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                  {filter.key === "unreviewed"
                    ? t("لا توجد إيصالات بانتظار المراجعة", "No receipts waiting for review")
                    : t("لا توجد إيصالات", "No receipts")}
                </td>
              </tr>
            )}
            {receipts.map((r) => {
              const c = r.conversation;
              const name = c.displayName || c.profileName;
              const students = parseStudentRefs(c.studentRefs);
              return (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    {r.mediaUrl ? (
                      <ReceiptThumbnail
                        messageId={r.id}
                        isImage={r.type === "image"}
                        openLabel={t("عرض الإيصال", "View receipt")}
                        closeLabel={t("إغلاق", "Close")}
                      />
                    ) : (
                      <span className="text-xs text-red-700" title={r.error ?? ""}>
                        {t("الملف غير متوفر، افتح المحادثة", "File unavailable, open the chat")}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/${locale}/admin/whatsapp/${c.id}`}
                      className="font-bold text-csps-navy hover:underline"
                    >
                      {name ? <bdi>{name}</bdi> : t("فتح المحادثة", "Open chat")}
                    </Link>
                    <p className="text-xs text-slate-500">
                      <bdi dir="ltr">+{c.waId}</bdi>
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {r.netsuiteStudentName ? (
                      <>
                        <p className="font-medium text-slate-800">
                          <bdi>{r.netsuiteStudentName}</bdi>
                        </p>
                        <p className="text-xs text-slate-500">
                          <bdi>{r.netsuiteStudentId}</bdi>
                        </p>
                      </>
                    ) : (
                      // Sent without replying to a reminder: show who it could be for.
                      <div className="text-xs text-slate-500">
                        <p>{t("غير مرتبط بتذكير", "Not linked to a reminder")}</p>
                        {students.length > 0 && (
                          <p>
                            {t("طلاب هذا الرقم:", "Students on this number:")}{" "}
                            {students.map((s) => s.name).join(t("، ", ", "))}
                          </p>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">{r.installmentNo ?? "-"}</td>
                  <td className="px-4 py-3">{r.amount?.toFixed(3) ?? "-"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    {formatDateTime(r.createdAt, locale)}
                  </td>
                  <td className="px-4 py-3">
                    <ReviewToggle
                      messageId={r.id}
                      reviewed={r.receiptReviewed}
                      label={t("تمت المراجعة", "Reviewed")}
                      errorLabel={t("لم يتم الحفظ", "Not saved")}
                    />
                    {r.reviewedBy && r.reviewedAt && (
                      <p className="mt-1 text-xs text-slate-500">
                        <bdi>{r.reviewedBy}</bdi>
                        <br />
                        {formatDateTime(r.reviewedAt, locale)}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {(page > 1 || total > page * PAGE_SIZE) && (
        <div className="flex gap-2">
          {page > 1 && (
            <Link href={href(filter.key, page - 1)} className={pageLink}>
              {t("السابق", "Previous")}
            </Link>
          )}
          {total > page * PAGE_SIZE && (
            <Link href={href(filter.key, page + 1)} className={pageLink}>
              {t("التالي", "Next")}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
