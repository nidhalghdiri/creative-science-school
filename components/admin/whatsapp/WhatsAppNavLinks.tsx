"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageCircle, Receipt } from "lucide-react";
import { usePolling } from "./usePolling";

export default function WhatsAppNavLinks({ locale }: { locale: string }) {
  const [counts, setCounts] = useState({ unread: 0, receipts: 0 });

  usePolling(
    async (isStale) => {
      const res = await fetch("/api/whatsapp/counts");
      if (res.ok && !isStale()) setCounts(await res.json());
    },
    15_000,
    "counts",
  );

  const links = [
    { name: "WhatsApp", href: "whatsapp", icon: MessageCircle, count: counts.unread },
    {
      name: locale === "ar" ? "إيصالات الدفع" : "Payment receipts",
      href: "whatsapp/receipts",
      icon: Receipt,
      count: counts.receipts,
    },
  ];

  return links.map(({ name, href, icon: Icon, count }) => (
    <Link
      key={href}
      href={`/${locale}/admin/${href}`}
      className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-white/10 transition-colors"
    >
      <Icon className="w-5 h-5 text-csps-gold" />
      <span className="font-medium text-sm flex-1">{name}</span>
      {count > 0 && (
        <span className="min-w-[20px] rounded-full bg-csps-gold px-1.5 text-center text-[11px] font-bold leading-5 text-white">
          {count}
        </span>
      )}
    </Link>
  ));
}
