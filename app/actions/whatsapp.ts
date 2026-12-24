"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
import { markRead } from "@/lib/whatsapp";
import { mirrorMessageMedia } from "@/lib/whatsappMedia";

/** Opening a chat clears its unread count and sends one read receipt. */
export async function openConversation(conversationId: string): Promise<void> {
  await requireAdmin();
  const { count } = await prisma.whatsAppConversation.updateMany({
    where: { id: String(conversationId), unreadCount: { gt: 0 } },
    data: { unreadCount: 0 },
  });
  if (count === 0) return;

  const latest = await prisma.whatsAppMessage.findFirst({
    where: { conversationId: String(conversationId), direction: "INBOUND", waMessageId: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { waMessageId: true },
  });
  // Best effort, after the response: markRead never throws.
  if (latest?.waMessageId) after(() => markRead(latest.waMessageId!));
}

export async function updateDisplayName(conversationId: string, name: string): Promise<void> {
  await requireAdmin();
  await prisma.whatsAppConversation.update({
    where: { id: String(conversationId) },
    data: { displayName: String(name).trim().slice(0, 120) || null },
  });
}

export async function setConversationDone(conversationId: string, done: boolean): Promise<void> {
  await requireAdmin();
  await prisma.whatsAppConversation.update({
    where: { id: String(conversationId) },
    data: { status: done ? "DONE" : "OPEN" },
  });
}

export async function setReceiptReviewed(messageId: string, reviewed: boolean): Promise<void> {
  const user = await requireAdmin();
  await prisma.whatsAppMessage.updateMany({
    where: { id: String(messageId), isPaymentReceipt: true },
    data: reviewed
      ? { receiptReviewed: true, reviewedBy: user.email, reviewedAt: new Date() }
      : { receiptReviewed: false, reviewedBy: null, reviewedAt: null },
  });
  revalidatePath("/[locale]/admin/whatsapp/receipts", "page");
}

/** Try again to fetch an inbound file whose download failed. */
export async function retryMedia(messageId: string): Promise<boolean> {
  await requireAdmin();
  const message = await prisma.whatsAppMessage.findUnique({
    where: { id: String(messageId) },
    select: {
      id: true,
      mediaId: true,
      mediaUrl: true,
      mediaMime: true,
      conversation: { select: { waId: true } },
    },
  });
  if (!message?.mediaId) return false;
  if (message.mediaUrl) return true;
  return mirrorMessageMedia({
    id: message.id,
    mediaId: message.mediaId,
    mediaMime: message.mediaMime,
    waId: message.conversation.waId,
  });
}
