"use client";

import { useOptimistic, useState, useTransition } from "react";
import { FileText } from "lucide-react";
import { setReceiptReviewed } from "@/app/actions/whatsapp";
import Lightbox from "./Lightbox";

export function ReviewToggle({
  messageId,
  reviewed,
  label,
  errorLabel,
}: {
  messageId: string;
  reviewed: boolean;
  label: string;
  errorLabel: string;
}) {
  const [checked, setChecked] = useOptimistic(reviewed);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          setFailed(false);
          startTransition(async () => {
            setChecked(next);
            try {
              await setReceiptReviewed(messageId, next);
            } catch {
              setFailed(true);
            }
          });
        }}
        className="h-4 w-4 accent-csps-navy"
      />
      {label}
      {failed && (
        <span role="alert" className="text-xs text-red-700">
          {errorLabel}
        </span>
      )}
    </label>
  );
}

export function ReceiptThumbnail({
  messageId,
  isImage,
  openLabel,
  closeLabel,
}: {
  messageId: string;
  isImage: boolean;
  openLabel: string;
  closeLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const src = `/api/whatsapp/media/${messageId}`;
  const box = "flex h-14 w-14 items-center justify-center overflow-hidden rounded-lg bg-slate-100";
  if (!isImage) {
    return (
      <a
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={openLabel}
        title={openLabel}
        className={`${box} hover:bg-slate-200`}
      >
        <FileText className="h-6 w-6 text-csps-maroon" />
      </a>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={openLabel} className={box}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
      </button>
      {open && <Lightbox src={src} closeLabel={closeLabel} onClose={() => setOpen(false)} />}
    </>
  );
}
