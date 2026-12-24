"use client";

import { useState } from "react";
import { Download, FileText, MapPin, RotateCw } from "lucide-react";
import { retryMedia } from "@/app/actions/whatsapp";
import { formatTime, messageSummary, type InboxMessage } from "@/lib/whatsappTypes";
import StatusTicks from "./StatusTicks";

const DOWNLOAD_GRACE_MS = 2 * 60 * 1000;

function Media({
  m,
  locale,
  onOpenImage,
}: {
  m: InboxMessage;
  locale: string;
  onOpenImage: (src: string) => void;
}) {
  const t = (ar: string, en: string) => (locale === "ar" ? ar : en);
  const [retrying, setRetrying] = useState(false);
  const src = `/api/whatsapp/media/${m.id}`;

  if (!m.hasMedia) {
    if (!m.expectsMedia) return null;
    const waiting = !m.error && Date.now() - new Date(m.createdAt).getTime() < DOWNLOAD_GRACE_MS;
    if (waiting) {
      return (
        <p className="mb-1 text-xs text-slate-500">{t("جارٍ تنزيل الملف…", "Downloading file…")}</p>
      );
    }
    return (
      <div className="mb-1 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" title={m.error ?? ""}>
        <p>{t("تعذر تنزيل الملف", "Couldn't download the file")}</p>
        <button
          type="button"
          disabled={retrying}
          onClick={async () => {
            setRetrying(true);
            // Success or a new error arrives with the next poll.
            await retryMedia(m.id).catch(() => {});
            setRetrying(false);
          }}
          className="mt-1 inline-flex items-center gap-1 font-bold underline disabled:opacity-50"
        >
          <RotateCw className={`h-3 w-3 ${retrying ? "animate-spin" : ""}`} />
          {t("إعادة المحاولة", "Try again")}
        </button>
      </div>
    );
  }

  switch (m.type) {
    case "image":
    case "sticker":
      return (
        <button
          type="button"
          onClick={() => onOpenImage(src)}
          aria-label={t("تكبير الصورة", "Enlarge photo")}
          className="mb-1 block"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            className={`rounded-lg object-cover ${
              m.type === "sticker" ? "w-28" : "max-h-72 min-h-24 min-w-32 max-w-full bg-slate-200"
            }`}
          />
        </button>
      );
    case "video":
      return <video src={src} controls preload="metadata" className="mb-1 max-h-72 rounded-lg" />;
    case "audio":
      return <audio src={src} controls className="mb-1 w-64 max-w-full" />;
    default:
      return (
        <a
          href={`${src}?download=1`}
          className="mb-1 flex items-center gap-3 rounded-lg bg-black/5 px-3 py-2.5 hover:bg-black/10"
        >
          <FileText className="h-6 w-6 shrink-0 text-csps-maroon" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">
            {m.mediaFilename || t("مستند", "Document")}
          </span>
          <Download className="h-4 w-4 shrink-0 text-slate-500" />
        </a>
      );
  }
}

export default function MessageBubble({
  m,
  locale,
  onOpenImage,
}: {
  m: InboxMessage;
  locale: string;
  onOpenImage: (src: string) => void;
}) {
  const t = (ar: string, en: string) => (locale === "ar" ? ar : en);
  const inbound = m.direction === "INBOUND";
  const [place, ...placeLabel] = m.type === "location" ? (m.body ?? "").split("\n") : [];
  const reference = [
    m.studentName,
    m.installmentNo !== null && `${t("القسط", "Installment")} ${m.installmentNo}`,
    m.amount !== null && `${m.amount} ${t("ر.ع.", "OMR")}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={`flex ${inbound ? "justify-start" : "justify-end"}`}>
      <div
        className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-relaxed text-slate-900 shadow-sm lg:max-w-[65%] ${
          inbound ? "rounded-ss-sm bg-white" : "rounded-se-sm bg-sky-100"
        } ${m.status === "FAILED" ? "ring-1 ring-red-300" : ""}`}
      >
        {!inbound && m.sentBy && (
          <p className="mb-0.5 text-[11px] text-slate-500">
            <bdi>{m.sentBy}</bdi>
          </p>
        )}
        {reference && (
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            {m.type === "template" && (
              <span className="rounded bg-csps-gold px-1.5 py-0.5 font-bold text-white">
                {t("تذكير قسط", "Installment reminder")}
              </span>
            )}
            <span>{reference}</span>
          </div>
        )}
        {m.isReply && m.type !== "reaction" && (
          <p
            dir="auto"
            className="mb-1.5 line-clamp-3 rounded-lg bg-black/5 px-2.5 py-1.5 text-xs text-slate-600"
          >
            {m.quoted
              ? messageSummary(m.quoted, locale)
              : t("رد على رسالة غير محفوظة هنا", "Reply to a message not stored here")}
          </p>
        )}

        <Media m={m} locale={locale} onOpenImage={onOpenImage} />

        {m.type === "location" ? (
          <a
            href={`https://maps.google.com/?q=${encodeURIComponent(place)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 font-medium text-csps-blue underline"
          >
            <MapPin className="h-4 w-4 shrink-0" />
            {placeLabel.join(" ") || t("فتح الموقع على الخريطة", "Open location in Maps")}
          </a>
        ) : m.type === "unsupported" ? (
          <p className="italic text-slate-500">
            {t("رسالة غير مدعومة، افتحها من الهاتف", "Unsupported message")} ({m.body})
          </p>
        ) : m.type === "reaction" ? (
          <p>
            {m.body ? (
              <>
                <span className="text-xl">{m.body}</span>{" "}
                <span className="text-xs text-slate-500">
                  {t("تفاعل مع", "Reacted to")}{" "}
                  {m.quoted ? `"${messageSummary(m.quoted, locale).slice(0, 50)}"` : ""}
                </span>
              </>
            ) : (
              messageSummary(m, locale)
            )}
          </p>
        ) : (
          m.body && (
            <p dir="auto" className="whitespace-pre-wrap break-words">
              {m.body}
            </p>
          )
        )}

        <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-500">
          <span>{formatTime(m.createdAt)}</span>
          {!inbound && <StatusTicks status={m.status} locale={locale} error={m.error} />}
        </div>
        {m.status === "FAILED" && (
          <p className="mt-1 text-xs font-medium text-red-700" title={m.error ?? ""}>
            {t("لم تصل الرسالة", "Not delivered")}
            {m.error && `: ${readableError(m.error)}`}
          </p>
        )}
      </div>
    </div>
  );
}

/** Pull the human-readable part out of Meta's error JSON. */
function readableError(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    const e = Array.isArray(parsed) ? parsed[0] : (parsed.error ?? parsed);
    return e?.error_data?.details || e?.message || e?.title || raw.slice(0, 200);
  } catch {
    return raw.slice(0, 200);
  }
}
