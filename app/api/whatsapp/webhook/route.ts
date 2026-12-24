// WhatsApp Cloud API webhook.
//   GET  → Meta's verification handshake.
//   POST → signature check, immediate 200, then processing in the background.
//          Meta redelivers anything without a fast 2xx; the wamid dedupe makes
//          redeliveries harmless.

import crypto from "crypto";
import { NextRequest, NextResponse, after } from "next/server";
import { processWebhook, type WebhookBody } from "@/lib/whatsappWebhook";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const token = params.get("hub.verify_token");
  if (
    params.get("hub.mode") === "subscribe" &&
    token &&
    process.env.WHATSAPP_VERIFY_TOKEN &&
    token === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

function verifySignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      console.error("[whatsapp] WHATSAPP_APP_SECRET is not set: rejecting webhook");
      return false;
    }
    console.warn("[whatsapp] WHATSAPP_APP_SECRET is not set: signature not checked (dev only)");
    return true;
  }
  const expected = Buffer.from(
    `sha256=${crypto.createHmac("sha256", secret).update(rawBody).digest("hex")}`,
  );
  const received = Buffer.from(header ?? "");
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!verifySignature(rawBody, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  after(async () => {
    try {
      await processWebhook(JSON.parse(rawBody) as WebhookBody);
    } catch (e) {
      console.error("[whatsapp] webhook processing failed:", e instanceof Error ? e.message : e);
    }
  });

  return NextResponse.json({ received: true });
}
