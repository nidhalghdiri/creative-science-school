// NetSuite reports each reminder it sent, so the inbox shows it and later
// status callbacks and replies can be matched to it. Contract: see README.

import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { normalizeWaId } from "@/lib/whatsapp";
import { applyEarlyStatuses } from "@/lib/whatsappStatus";
import { isUniqueViolation } from "@/lib/whatsappWebhook";
import { parseStudentRefs } from "@/lib/whatsappInbox";

export const dynamic = "force-dynamic";

// NetSuite field values arrive as numbers or strings depending on the field.
const text = z.union([z.string(), z.number()]).transform((v) => String(v).trim());

const bodySchema = z.object({
  waMessageId: z.string().trim().min(1).max(512),
  to: text
    .transform(normalizeWaId)
    .refine((v) => /^[1-9]\d{9,14}$/.test(v), "must include the country code, e.g. 96891234567"),
  templateName: z.string().trim().min(1),
  language: z.string().trim().min(2),
  params: z.array(text),
  renderedBody: z.string().min(1),
  netsuiteStudentId: text.pipe(z.string().min(1)),
  netsuiteStudentName: z.string().trim().min(1),
  installmentNo: text
    .pipe(z.string().regex(/^\d{1,4}$/, "must be a whole number"))
    .transform(Number),
  amount: text.pipe(
    z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, 'must be a plain number such as 125.5 (no "," or currency)'),
  ),
  sentAt: z
    .string()
    .datetime({ offset: true, message: "must be ISO 8601, e.g. 2026-01-05T08:30:00.000Z" })
    .transform((v) => new Date(v)),
});

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.NETSUITE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[whatsapp] NETSUITE_WEBHOOK_SECRET is not set: rejecting outbound-log call");
    return false;
  }
  // Hashing gives equal lengths, which timingSafeEqual requires.
  const digest = (s: string) => crypto.createHash("sha256").update(s).digest();
  return crypto.timingSafeEqual(
    digest(req.headers.get("authorization") ?? ""),
    digest(`Bearer ${secret}`),
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid body",
        issues: parsed.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }
  const d = parsed.data;
  const student = {
    netsuiteStudentId: d.netsuiteStudentId,
    netsuiteStudentName: d.netsuiteStudentName,
    installmentNo: d.installmentNo,
    amount: d.amount,
  };

  const conversation = await prisma.whatsAppConversation.upsert({
    where: { waId: d.to },
    create: { waId: d.to, lastMessageAt: d.sentAt },
    update: {},
    select: { id: true },
  });

  let duplicate = false;
  try {
    await prisma.$transaction(async (tx) => {
      // Lock the row: reminders for two siblings can be logged at the same time.
      await tx.$queryRaw`SELECT id FROM whatsapp_conversations WHERE id = ${conversation.id} FOR UPDATE`;
      const current = await tx.whatsAppConversation.findUniqueOrThrow({
        where: { id: conversation.id },
        select: { studentRefs: true, lastMessageAt: true },
      });
      await tx.whatsAppMessage.create({
        data: {
          conversationId: conversation.id,
          direction: "OUTBOUND",
          source: "NETSUITE",
          status: "SENT",
          statusUpdatedAt: d.sentAt,
          type: "template",
          waMessageId: d.waMessageId,
          templateName: d.templateName,
          templateParams: { language: d.language, params: d.params },
          body: d.renderedBody,
          createdAt: d.sentAt,
          ...student,
        },
      });
      await tx.whatsAppConversation.update({
        where: { id: conversation.id },
        data: {
          studentRefs: [
            ...parseStudentRefs(current.studentRefs).filter((s) => s.id !== d.netsuiteStudentId),
            { id: d.netsuiteStudentId, name: d.netsuiteStudentName },
          ],
          lastMessageAt: current.lastMessageAt > d.sentAt ? current.lastMessageAt : d.sentAt,
        },
      });
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    duplicate = true;
  }

  // Callbacks and replies may have arrived before this call. Also run on a
  // repeated call, in case the first one stopped before reaching this point.
  await applyEarlyStatuses(d.waMessageId);
  await prisma.whatsAppMessage.updateMany({
    where: { contextWaMessageId: d.waMessageId, direction: "INBOUND", netsuiteStudentId: null },
    data: student,
  });

  const message = await prisma.whatsAppMessage.findUniqueOrThrow({
    where: { waMessageId: d.waMessageId },
    select: { id: true, conversationId: true, status: true },
  });
  return NextResponse.json(
    {
      ok: true,
      duplicate,
      messageId: message.id,
      conversationId: message.conversationId,
      status: message.status,
    },
    { status: duplicate ? 200 : 201 },
  );
}
