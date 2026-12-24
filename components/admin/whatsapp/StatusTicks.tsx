import { Check, CheckCheck, CircleAlert, Clock } from "lucide-react";
import type { MessageStatus } from "@/lib/whatsappTypes";

const LABELS: Record<MessageStatus, { ar: string; en: string }> = {
  RECEIVED: { ar: "", en: "" },
  PENDING: { ar: "قيد الإرسال", en: "Sending" },
  SENT: { ar: "تم الإرسال", en: "Sent" },
  DELIVERED: { ar: "تم التسليم", en: "Delivered" },
  READ: { ar: "تمت القراءة", en: "Read" },
  FAILED: { ar: "فشل الإرسال", en: "Failed" },
};

/** Delivery state of an outbound message; the error shows on hover. */
export default function StatusTicks({
  status,
  locale,
  error,
}: {
  status: MessageStatus;
  locale: string;
  error?: string | null;
}) {
  if (status === "RECEIVED") return null;
  const label = LABELS[status][locale === "ar" ? "ar" : "en"];
  const [Icon, color] = {
    PENDING: [Clock, "text-slate-400"] as const,
    SENT: [Check, "text-slate-400"] as const,
    DELIVERED: [CheckCheck, "text-slate-400"] as const,
    READ: [CheckCheck, "text-sky-500"] as const,
    FAILED: [CircleAlert, "text-red-600"] as const,
  }[status];
  return (
    <span
      title={error ? `${label}: ${error}` : label}
      role="img"
      aria-label={label}
      data-status={status}
      className="shrink-0"
    >
      <Icon className={`w-4 h-4 ${color}`} />
    </span>
  );
}
