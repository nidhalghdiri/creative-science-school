// Processing of Meta webhook payloads (runs after the 200 has been sent).

import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { maskPhone, normalizeWaId } from "@/lib/whatsapp";
import { mirrorMessageMedia } from "@/lib/whatsappMedia";
import { applyStatus, type WaStatus } from "@/lib/whatsappStatus";

const MEDIA_TYPES = ["image", "video", "audio", "document", "sticker"] as const;
type WaMedia = { id?: string; caption?: string; mime_type?: string; filename?: string };

type WaMessage = {
  id: string;
  from?: string;
  timestamp?: string;
  type: string;
  context?: { id?: string };
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  reaction?: { message_id?: string; emoji?: string };
} & Partial<Record<(typeof MEDIA_TYPES)[number], WaMedia>>;

type WaValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: WaMessage[];
  statuses?: WaStatus[];
};

export type WebhookBody = {
  entry?: { id?: string; changes?: { field?: string; value?: WaValue }[] }[];
};

type MediaTask = Parameters<typeof mirrorMessageMedia>[0];

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** What to store for each inbound message type. */
function parseContent(msg: WaMessage): {
  type: string;
  body: string | null;
  media?: WaMedia;
  contextId?: string;
} {
  const contextId = msg.context?.id;
  switch (msg.type) {
    case "text":
      return { type: "text", body: msg.text?.body ?? null, contextId };
    case "button":
      return { type: "text", body: msg.button?.text ?? null, contextId };
    case "interactive": {
      const title = msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title;
      return title
        ? { type: "text", body: title, contextId }
        : { type: "unsupported", body: "interactive", contextId };
    }
    case "location": {
      const l = msg.location;
      const label = [l?.name, l?.address].filter(Boolean).join(" - ");
      return {
        type: "location",
        body: `${l?.latitude},${l?.longitude}${label ? `\n${label}` : ""}`,
        contextId,
      };
    }
    case "reaction":
      // An empty emoji means the parent removed the reaction.
      return {
        type: "reaction",
        body: msg.reaction?.emoji || null,
        contextId: msg.reaction?.message_id,
      };
    case "image":
    case "video":
    case "audio":
    case "document":
    case "sticker": {
      const media = msg[msg.type];
      return { type: msg.type, body: media?.caption ?? null, media, contextId };
    }
    default:
      return { type: "unsupported", body: msg.type ?? "unknown", contextId };
  }
}

/** Store one inbound message. Returns the media still to be downloaded, if any. */
async function handleInbound(msg: WaMessage, value: WaValue): Promise<MediaTask | null> {
  const waId = normalizeWaId(msg.from ?? "");
  if (!waId) throw new Error(`Message ${msg.id} has no sender number`);

  const seen = await prisma.whatsAppMessage.findUnique({
    where: { waMessageId: msg.id },
    select: { id: true },
  });
  if (seen) return null;

  const contact = value.contacts?.find((c) => normalizeWaId(c.wa_id ?? "") === waId);
  const profileName = contact?.profile?.name?.trim() || undefined;
  const { type, body, media, contextId } = parseContent(msg);

  const repliedTo = contextId
    ? await prisma.whatsAppMessage.findFirst({
        where: { waMessageId: contextId, direction: "OUTBOUND" },
        select: {
          netsuiteStudentId: true,
          netsuiteStudentName: true,
          installmentNo: true,
          amount: true,
        },
      })
    : null;

  const seconds = Number(msg.timestamp);
  const sentAt = seconds > 0 ? new Date(seconds * 1000) : new Date();

  const conversation = await prisma.whatsAppConversation.upsert({
    where: { waId },
    create: { waId, profileName, lastMessageAt: sentAt },
    update: profileName ? { profileName } : {},
  });
  // A late redelivery must not move these back.
  const latest = (current: Date | null) => (current && current > sentAt ? current : sentAt);

  let messageId: string;
  try {
    // One transaction, so a duplicate can't bump the unread count twice.
    const [message] = await prisma.$transaction([
      prisma.whatsAppMessage.create({
        data: {
          conversationId: conversation.id,
          direction: "INBOUND",
          source: "WEBHOOK",
          status: "RECEIVED",
          waMessageId: msg.id,
          type,
          body,
          mediaId: media?.id,
          mediaMime: media?.mime_type,
          mediaFilename: media?.filename,
          contextWaMessageId: contextId,
          isPaymentReceipt: type === "image" || type === "document",
          ...repliedTo,
          createdAt: sentAt,
        },
      }),
      prisma.whatsAppConversation.update({
        where: { id: conversation.id },
        data: {
          lastMessageAt: latest(conversation.lastMessageAt),
          lastInboundAt: latest(conversation.lastInboundAt),
          unreadCount: { increment: 1 },
          status: "OPEN",
        },
      }),
    ]);
    messageId = message.id;
  } catch (e) {
    if (isUniqueViolation(e)) return null; // a parallel redelivery stored it first
    throw e;
  }

  return media?.id
    ? { id: messageId, mediaId: media.id, mediaMime: media.mime_type ?? null, waId }
    : null;
}

export async function processWebhook(body: WebhookBody): Promise<void> {
  const mediaTasks: MediaTask[] = [];

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      const notes: string[] = [];
      let ok = true;

      // Stored before anything else: applyEarlyStatuses relies on it.
      const event = await prisma.whatsAppWebhookEvent
        .create({
          data: {
            field: change.field ?? "unknown",
            payload: { entryId: entry.id ?? null, value } as Prisma.InputJsonValue,
          },
        })
        .catch((e) => {
          console.error("[whatsapp] could not store the raw event:", errorText(e));
          return null;
        });

      const phoneNumberId = value.metadata?.phone_number_id;
      if (change.field !== "messages") {
        notes.push(`Ignored: field "${change.field}"`);
      } else if (!phoneNumberId || phoneNumberId !== process.env.WHATSAPP_PHONE_NUMBER_ID) {
        notes.push(`Ignored: phone_number_id ${phoneNumberId ?? "missing"} is not the school's`);
        console.warn(`[whatsapp] ${notes[0]}`);
      } else {
        for (const status of value.statuses ?? []) {
          try {
            await applyStatus(status);
          } catch (e) {
            ok = false;
            notes.push(`status ${status?.id}: ${errorText(e)}`);
          }
        }
        for (const message of value.messages ?? []) {
          try {
            const task = await handleInbound(message, value);
            if (task) mediaTasks.push(task);
          } catch (e) {
            ok = false;
            notes.push(`message ${message?.id}: ${errorText(e)}`);
            console.error(
              `[whatsapp] could not process a message from ${maskPhone(message?.from)}: ${errorText(e)}`,
            );
          }
        }
      }

      if (event) {
        await prisma.whatsAppWebhookEvent
          .update({
            where: { id: event.id },
            data: { processedOk: ok, error: notes.length ? notes.join("\n") : null },
          })
          .catch((e) => console.error("[whatsapp] could not update the raw event:", errorText(e)));
      }
    }
  }

  // Files last and in parallel: a slow download can't hold up storing messages.
  await Promise.all(mediaTasks.map(mirrorMessageMedia));
}
