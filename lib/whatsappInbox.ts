// Data access for the admin inbox: what the pages and polling endpoints return.

import "server-only";
import type { Prisma, WhatsAppMessage } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  ConversationHeader,
  ConversationListItem,
  InboxFilter,
  InboxMessage,
  StudentRef,
} from "@/lib/whatsappTypes";

const INITIAL_MESSAGES = 300;
/** Poll cursors overlap so a row committed slightly late is never missed. */
const CURSOR_OVERLAP_MS = 10_000;

export function parseStudentRefs(value: Prisma.JsonValue): StudentRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v) => {
    if (!v || typeof v !== "object" || Array.isArray(v) || !v.id) return [];
    return [{ id: String(v.id), name: String(v.name ?? "") }];
  });
}

export const unreviewedReceipt = { isPaymentReceipt: true, receiptReviewed: false } as const;

function conversationWhere(filter: InboxFilter, q: string): Prisma.WhatsAppConversationWhereInput {
  const contains = { contains: q, mode: "insensitive" as const };
  const digits = q.replace(/\D/g, "");
  return {
    ...(filter === "UNREAD" ? { unreadCount: { gt: 0 } } : {}),
    ...(filter === "RECEIPT" ? { messages: { some: unreviewedReceipt } } : {}),
    ...(filter === "DONE" ? { status: "DONE" as const } : {}),
    ...(q
      ? {
          OR: [
            { displayName: contains },
            { profileName: contains },
            ...(digits ? [{ waId: { contains: digits } }] : []),
            { messages: { some: { netsuiteStudentName: contains } } },
            { messages: { some: { netsuiteStudentId: q } } },
          ],
        }
      : {}),
  };
}

export async function listConversations(
  filter: InboxFilter,
  q: string,
  limit: number,
): Promise<{ conversations: ConversationListItem[]; hasMore: boolean }> {
  const rows = await prisma.whatsAppConversation.findMany({
    where: conversationWhere(filter, q),
    orderBy: { lastMessageAt: "desc" },
    take: limit + 1,
    include: {
      messages: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 },
      _count: { select: { messages: { where: unreviewedReceipt } } },
    },
  });
  return {
    hasMore: rows.length > limit,
    conversations: rows.slice(0, limit).map((c) => {
      const last = c.messages[0];
      return {
        id: c.id,
        waId: c.waId,
        name: c.displayName || c.profileName,
        status: c.status,
        unreadCount: c.unreadCount,
        hasUnreviewedReceipt: c._count.messages > 0,
        lastMessageAt: c.lastMessageAt.toISOString(),
        last: last
          ? {
              direction: last.direction,
              type: last.type,
              status: last.status,
              body: last.body?.slice(0, 120) ?? null,
            }
          : null,
      };
    }),
  };
}

export async function inboxCounts() {
  const [unread, receipts] = await Promise.all([
    prisma.whatsAppConversation.count({ where: { unreadCount: { gt: 0 } } }),
    prisma.whatsAppMessage.count({ where: unreviewedReceipt }),
  ]);
  return { unread, receipts };
}

export async function serializeMessages(rows: WhatsAppMessage[]): Promise<InboxMessage[]> {
  const contextIds = rows.flatMap((m) => m.contextWaMessageId ?? []);
  const quoted = contextIds.length
    ? await prisma.whatsAppMessage.findMany({
        where: { waMessageId: { in: contextIds }, conversationId: rows[0].conversationId },
        select: { waMessageId: true, direction: true, type: true, body: true },
      })
    : [];
  const quotedById = new Map(quoted.map((m) => [m.waMessageId, m]));

  return rows.map((m) => {
    const q = m.contextWaMessageId ? quotedById.get(m.contextWaMessageId) : undefined;
    return {
      id: m.id,
      direction: m.direction,
      type: m.type,
      body: m.body,
      hasMedia: !!m.mediaUrl,
      expectsMedia: !!m.mediaId,
      mediaMime: m.mediaMime,
      mediaFilename: m.mediaFilename,
      isReply: !!m.contextWaMessageId,
      quoted: q ? { direction: q.direction, type: q.type, body: q.body?.slice(0, 160) ?? null } : null,
      sentBy: m.sentBy,
      status: m.status,
      error: m.error,
      studentName: m.netsuiteStudentName,
      installmentNo: m.installmentNo,
      amount: m.amount?.toFixed(3) ?? null,
      createdAt: m.createdAt.toISOString(),
    };
  });
}

/**
 * Without a cursor: the latest messages. With one: every row created OR changed
 * since (new messages, status ticks, finished downloads).
 */
export async function loadMessages(conversationId: string, after?: Date) {
  const cursor = new Date(Date.now() - CURSOR_OVERLAP_MS).toISOString();
  const rows = after
    ? await prisma.whatsAppMessage.findMany({
        where: { conversationId, updatedAt: { gt: after } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      })
    : (
        await prisma.whatsAppMessage.findMany({
          where: { conversationId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: INITIAL_MESSAGES,
        })
      ).reverse();
  return { messages: await serializeMessages(rows), cursor };
}

export async function loadConversationHeader(id: string): Promise<ConversationHeader | null> {
  const c = await prisma.whatsAppConversation.findUnique({ where: { id } });
  if (!c) return null;
  return {
    id: c.id,
    waId: c.waId,
    displayName: c.displayName,
    profileName: c.profileName,
    status: c.status,
    unreadCount: c.unreadCount,
    students: parseStudentRefs(c.studentRefs),
    lastInboundAt: c.lastInboundAt?.toISOString() ?? null,
  };
}
