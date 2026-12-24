"use client";

import { useRef, useState } from "react";
import { FileText, Loader2, Paperclip, SendHorizontal, X } from "lucide-react";
import { STAFF_FILE_MAX_BYTES, STAFF_FILE_TYPES, type InboxMessage } from "@/lib/whatsappTypes";

const WINDOW_CLOSED = {
  ar: "لا يمكن إرسال رسالة حرة بعد 24 ساعة من آخر رسالة لولي الأمر — يلزم قالب معتمد",
  en: "Free-form messages can't be sent more than 24 hours after the parent's last message. An approved template is required.",
};
const ERRORS: Record<string, { ar: string; en: string }> = {
  WINDOW_CLOSED,
  FILE_TYPE: { ar: "يمكن إرسال الصور وملفات PDF فقط", en: "Only photos and PDF files can be sent" },
  FILE_TOO_LARGE: { ar: "الملف أكبر من 4 ميغابايت", en: "The file is larger than 4 MB" },
  TEXT_TOO_LONG: { ar: "النص أطول من المسموح", en: "The text is too long" },
  STORAGE: {
    ar: "تعذر حفظ الملف، ولم يتم إرساله. حاول مرة أخرى",
    en: "The file couldn't be saved, so it wasn't sent. Try again",
  },
};
const GENERIC = {
  ar: "تعذر الإرسال. تحقق من المحادثة ثم حاول مرة أخرى",
  en: "Couldn't send. Check the conversation, then try again",
};

/** Phone photos are often over the limit or HEIC/WebP: re-encode those as JPEG. */
async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (STAFF_FILE_TYPES.includes(file.type) && file.size <= STAFF_FILE_MAX_BYTES) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("Image could not be encoded");
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
}

export default function Composer({
  locale,
  conversationId,
  windowOpen,
  onSent,
}: {
  locale: string;
  conversationId: string;
  windowOpen: boolean;
  onSent: (message: InboxMessage) => void;
}) {
  const lang = locale === "ar" ? "ar" : "en";
  const t = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const pickFile = async (picked: File) => {
    setError(null);
    try {
      const ready = await prepareFile(picked);
      if (!STAFF_FILE_TYPES.includes(ready.type)) return setError(ERRORS.FILE_TYPE[lang]);
      if (ready.size > STAFF_FILE_MAX_BYTES) return setError(ERRORS.FILE_TOO_LARGE[lang]);
      setFile(ready);
    } catch {
      setError(ERRORS.FILE_TYPE[lang]);
    }
  };

  const send = async () => {
    if (sending || !windowOpen || (!text.trim() && !file)) return;
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("conversationId", conversationId);
      form.set("text", text.trim());
      if (file) form.set("file", file);
      const res = await fetch("/api/whatsapp/send", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError((ERRORS[data.error] ?? GENERIC)[lang]);
        return;
      }
      // A message WhatsApp refused comes back as FAILED and shows in its bubble.
      onSent(data.message);
      setText("");
      setFile(null);
    } catch {
      setError(GENERIC[lang]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-slate-200 bg-white p-3">
      {!windowOpen && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {WINDOW_CLOSED[lang]}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {file && (
        <div className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm">
          <FileText className="h-4 w-4 shrink-0 text-slate-500" />
          <span className="flex-1 truncate" dir="auto">
            {file.name}
          </span>
          <button
            type="button"
            onClick={() => setFile(null)}
            aria-label={t("إزالة الملف", "Remove file")}
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={fileInput}
          type="file"
          accept="image/*,application/pdf"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) pickFile(picked);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={!windowOpen || sending}
          onClick={() => fileInput.current?.click()}
          aria-label={t("إرفاق صورة أو PDF", "Attach a photo or PDF")}
          title={t("إرفاق صورة أو PDF", "Attach a photo or PDF")}
          className="rounded-lg p-2.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
        >
          <Paperclip className="h-5 w-5" />
        </button>
        <textarea
          value={text}
          rows={Math.min(6, text.split("\n").length)}
          dir="auto"
          maxLength={file ? 1024 : 4096}
          disabled={!windowOpen}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={t("اكتب رسالة", "Type a message")}
          aria-label={t("اكتب رسالة", "Type a message")}
          className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-csps-navy focus:ring-2 focus:ring-csps-navy/20 disabled:bg-slate-100"
        />
        <button
          type="button"
          onClick={send}
          disabled={!windowOpen || sending || (!text.trim() && !file)}
          aria-label={t("إرسال", "Send")}
          className="rounded-lg bg-csps-navy p-2.5 text-white hover:bg-csps-navyLight disabled:opacity-40"
        >
          {sending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <SendHorizontal className="h-5 w-5 rtl:-scale-x-100" />
          )}
        </button>
      </div>
    </div>
  );
}
