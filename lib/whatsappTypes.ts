// Shapes and helpers shared by the inbox server code and client components.

export type StudentRef = { id: string; name: string };
export type MessageStatus = "RECEIVED" | "PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED";
export type Direction = "INBOUND" | "OUTBOUND";

export const INBOX_FILTERS = ["ALL", "UNREAD", "RECEIPT", "DONE"] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

export type ConversationListItem = {
  id: string;
  waId: string;
  name: string | null;
  status: "OPEN" | "DONE";
  unreadCount: number;
  hasUnreviewedReceipt: boolean;
  lastMessageAt: string;
  last: { direction: Direction; type: string; status: MessageStatus; body: string | null } | null;
};

export type ConversationHeader = {
  id: string;
  waId: string;
  displayName: string | null;
  profileName: string | null;
  status: "OPEN" | "DONE";
  unreadCount: number;
  students: StudentRef[];
  lastInboundAt: string | null;
};

export type InboxMessage = {
  id: string;
  direction: Direction;
  type: string;
  body: string | null;
  hasMedia: boolean;
  expectsMedia: boolean;
  mediaMime: string | null;
  mediaFilename: string | null;
  isReply: boolean;
  quoted: { direction: Direction; type: string; body: string | null } | null;
  sentBy: string | null;
  status: MessageStatus;
  error: string | null;
  studentName: string | null;
  installmentNo: number | null;
  amount: string | null;
  createdAt: string;
};

// WhatsApp only allows free-form messages within 24 hours of the parent's last one.
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
export function isWindowOpen(lastInboundAt: string | Date | null): boolean {
  return !!lastInboundAt && Date.now() - new Date(lastInboundAt).getTime() < SERVICE_WINDOW_MS;
}

export const STAFF_FILE_TYPES = ["image/jpeg", "image/png", "application/pdf"];
/** Vercel rejects request bodies over 4.5 MB; this leaves room for the form data. */
export const STAFF_FILE_MAX_BYTES = 4 * 1024 * 1024;

// Always school time: the server runs in UTC, and a fixed zone also keeps
// server and browser rendering identical.
const TIME_ZONE = "Asia/Muscat";
const intl = (locale: string) => (locale === "ar" ? "ar-OM-u-nu-latn" : "en-GB");

export const dayKey = (iso: string | Date) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  });

export const formatDateTime = (iso: string | Date, locale: string) =>
  new Date(iso).toLocaleString(intl(locale), {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function daysAgo(iso: string): number {
  return Math.round((Date.parse(dayKey(new Date())) - Date.parse(dayKey(iso))) / 86_400_000);
}

/** Day separator in a chat: today, yesterday, or the full date. */
export function formatDay(iso: string, locale: string): string {
  const days = daysAgo(iso);
  if (days === 0) return locale === "ar" ? "اليوم" : "Today";
  if (days === 1) return locale === "ar" ? "أمس" : "Yesterday";
  return new Date(iso).toLocaleDateString(intl(locale), {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Conversation list: the time today, otherwise the day. */
export function formatListTime(iso: string, locale: string): string {
  const days = daysAgo(iso);
  if (days === 0) return formatTime(iso);
  if (days === 1) return locale === "ar" ? "أمس" : "Yesterday";
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

const TYPE_LABELS: Record<string, { ar: string; en: string }> = {
  image: { ar: "صورة", en: "Photo" },
  document: { ar: "مستند", en: "Document" },
  audio: { ar: "رسالة صوتية", en: "Voice message" },
  video: { ar: "فيديو", en: "Video" },
  sticker: { ar: "ملصق", en: "Sticker" },
  location: { ar: "موقع", en: "Location" },
  template: { ar: "تذكير قسط", en: "Installment reminder" },
  reaction: { ar: "أزال التفاعل", en: "Removed a reaction" },
};

/** One-line summary, for the conversation list and quoted messages. */
export function messageSummary(m: { type: string; body: string | null }, locale: string): string {
  const lang = locale === "ar" ? "ar" : "en";
  if (m.type === "unsupported") {
    return lang === "ar" ? "رسالة غير مدعومة" : "Unsupported message";
  }
  if (m.type === "location") return TYPE_LABELS.location[lang];
  return m.body || TYPE_LABELS[m.type]?.[lang] || "";
}
