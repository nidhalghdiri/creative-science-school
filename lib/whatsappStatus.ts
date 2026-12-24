// Delivery receipts (Meta `statuses` callbacks).

import "server-only";
import type { WhatsAppMessageStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type WaStatus = {
  id?: string;
  status?: string; // sent | delivered | read | failed
  timestamp?: string; // Unix seconds
  errors?: unknown;
};

/**
 * Which current statuses each callback may replace. Meta can deliver callbacks
 * out of order, so a status only ever moves forward; FAILED always wins.
 */
const TRANSITIONS: Record<string, { to: WhatsAppMessageStatus; from: WhatsAppMessageStatus[] }> = {
  sent: { to: "SENT", from: ["PENDING"] },
  delivered: { to: "DELIVERED", from: ["PENDING", "SENT"] },
  read: { to: "READ", from: ["PENDING", "SENT", "DELIVERED"] },
  failed: { to: "FAILED", from: ["PENDING", "SENT", "DELIVERED", "READ"] },
};

/** No matching row is normal (the raw event is kept for applyEarlyStatuses). */
export async function applyStatus(status: WaStatus): Promise<void> {
  const transition = TRANSITIONS[status.status ?? ""];
  if (!status.id || !transition) return;
  const seconds = Number(status.timestamp);
  // The status check is part of the UPDATE, so concurrent callbacks can't
  // overwrite a newer status with an older one.
  await prisma.whatsAppMessage.updateMany({
    where: {
      waMessageId: status.id,
      direction: "OUTBOUND",
      status: { in: transition.from },
    },
    data: {
      status: transition.to,
      statusUpdatedAt: seconds > 0 ? new Date(seconds * 1000) : new Date(),
      ...(transition.to === "FAILED"
        ? { error: status.errors ? JSON.stringify(status.errors) : "Delivery failed" }
        : {}),
    },
  });
}

/**
 * A callback can arrive before the message row exists (NetSuite reports the
 * send afterwards, or Meta answers faster than we store the wamid). Call this
 * once the row is stored to apply whatever the raw event log already has.
 */
export async function applyEarlyStatuses(waMessageId: string): Promise<void> {
  const match = JSON.stringify({ value: { statuses: [{ id: waMessageId }] } });
  const events = await prisma.$queryRaw<{ payload: { value?: { statuses?: WaStatus[] } } }[]>`
    SELECT payload FROM whatsapp_webhook_events
    WHERE payload @> ${match}::jsonb
    ORDER BY "receivedAt" ASC`;
  for (const event of events) {
    for (const status of event.payload.value?.statuses ?? []) {
      if (status.id === waMessageId) await applyStatus(status);
    }
  }
}
