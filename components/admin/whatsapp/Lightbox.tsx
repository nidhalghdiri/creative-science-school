"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

/** Full-screen image. A native modal dialog, so Esc and focus work as expected. */
export default function Lightbox({
  src,
  closeLabel,
  onClose,
}: {
  src: string;
  closeLabel: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={onClose}
      className="m-0 h-screen max-h-none w-screen max-w-none bg-black/85 p-6"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="absolute end-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/30"
      >
        <X className="h-5 w-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-full w-full object-contain" />
    </dialog>
  );
}
