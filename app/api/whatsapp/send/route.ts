// Staff reply from the inbox: text, photo or PDF. A route rather than a server
// action because server actions cap the body at 1 MB.

import { NextRequest, NextResponse } from "next/server";
import { forbidden, getAdminUser } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
import { sendDocument, sendImage, sendText, uploadMedia, type SendResult } from "@/lib/whatsapp";
import { serializeMessages } from "@/lib/whatsappInbox";
import { storePrivateMedia } from "@/lib/whatsappMedia";
import { applyEarlyStatuses } from "@/lib/whatsappStatus";
import { isWindowOpen, STAFF_FILE_MAX_BYTES, STAFF_FILE_TYPES } from "@/lib/whatsappTypes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const user = await getAdminUser();
  if (!user) return forbidden();

  const form = await req.formData().catch(() => null);
  if (!form) return fail("INVALID_REQUEST", 400);
  const text = String(form.get("text") ?? "").trim();
  const entry = form.get("file");
  const file = entry instanceof File && entry.size > 0 ? entry : null;

  if (!text && !file) return fail("EMPTY", 400);
  if (text.length > (file ? 1024 : 4096)) return fail("TEXT_TOO_LONG", 400);
  if (file && !STAFF_FILE_TYPES.includes(file.type)) return fail("FILE_TYPE", 400);
  if (file && file.size > STAFF_FILE_MAX_BYTES) return fail("FILE_TOO_LARGE", 400);

  const conversation = await prisma.whatsAppConversation.findUnique({
    where: { id: String(form.get("conversationId") ?? "") },
  });
  if (!conversation) return fail("NOT_FOUND", 404);
  if (!isWindowOpen(conversation.lastInboundAt)) return fail("WINDOW_CLOSED", 409);

  const type = !file ? "text" : file.type === "application/pdf" ? "document" : "image";
  const buffer = file ? Buffer.from(await file.arrayBuffer()) : null;

  let mediaUrl: string | undefined;
  if (file && buffer) {
    try {
      mediaUrl = await storePrivateMedia(conversation.waId, "staff", buffer, file.type);
    } catch (e) {
      console.error("[whatsapp] staff file not stored:", e instanceof Error ? e.message : e);
      return fail("STORAGE", 502);
    }
  }

  // Stored before sending, so there is a record whatever happens next.
  const pending = await prisma.whatsAppMessage.create({
    data: {
      conversationId: conversation.id,
      direction: "OUTBOUND",
      source: "STAFF",
      sentBy: user.email,
      status: "PENDING",
      type,
      body: text || null,
      mediaUrl,
      mediaMime: file?.type,
      mediaFilename: file?.name,
    },
  });
  await prisma.whatsAppConversation.update({
    where: { id: conversation.id },
    data: { lastMessageAt: pending.createdAt },
  });

  let result: SendResult;
  if (file && buffer) {
    const upload = await uploadMedia(buffer, file.type, file.name);
    if (!upload.ok) result = upload;
    else if (type === "image") {
      result = await sendImage(conversation.waId, upload.mediaId, text || undefined);
    } else {
      result = await sendDocument(conversation.waId, upload.mediaId, file.name, text || undefined);
    }
  } else {
    result = await sendText(conversation.waId, text);
  }

  await prisma.whatsAppMessage.update({
    where: { id: pending.id },
    data: {
      status: result.ok ? "SENT" : "FAILED",
      waMessageId: result.waMessageId,
      statusUpdatedAt: new Date(),
      error: result.ok
        ? null
        : typeof result.error === "string"
          ? result.error
          : JSON.stringify(result.error),
    },
  });
  if (result.waMessageId) await applyEarlyStatuses(result.waMessageId);

  const saved = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: pending.id } });
  const [message] = await serializeMessages([saved]);
  return NextResponse.json({ message });
}
