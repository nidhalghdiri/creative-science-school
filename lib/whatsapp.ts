// WhatsApp Cloud API sends. Server-only: the access token must never reach the
// browser. Every send returns the wamid (messages[0].id) so the caller can
// store it and match Meta's later status callbacks.

import "server-only";

export type SendResult = { ok: boolean; waMessageId?: string; error?: unknown };

const SEND_TIMEOUT_MS = 20_000;
const MAX_TEXT_LENGTH = 4096;

export function graphBase(): string {
  return `https://graph.facebook.com/${process.env.WHATSAPP_GRAPH_VERSION?.trim() || "v23.0"}`;
}

/** Digits only; drops "+", spaces and a leading "00". */
export function normalizeWaId(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^00/, "");
}

/** Phone numbers are personal data: logs only ever show the last 4 digits. */
export function maskPhone(waId: string | null | undefined): string {
  return waId ? `…${waId.slice(-4)}` : "unknown";
}

/** The parts of a Meta error that are safe and useful to log. */
export function metaErrorSummary(error: unknown): string {
  const e = (error as { error?: { code?: number; message?: string } } | null)?.error;
  return e ? `code ${e.code ?? "?"}: ${e.message ?? "no message"}` : "no error details";
}

function credentials() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  return token && phoneNumberId ? { token, phoneNumberId } : null;
}
const MISSING_CREDENTIALS =
  "WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not set on this server";

export async function postWhatsAppPayload(payload: object): Promise<SendResult> {
  const creds = credentials();
  if (!creds) {
    console.warn(`[whatsapp] ${MISSING_CREDENTIALS}; nothing sent`);
    return { ok: false, error: MISSING_CREDENTIALS };
  }
  try {
    const res = await fetch(`${graphBase()}/${creds.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[] };
    if (!res.ok) {
      console.error(`[whatsapp] send failed (HTTP ${res.status}), ${metaErrorSummary(data)}`);
      return { ok: false, error: data };
    }
    return { ok: true, waMessageId: data.messages?.[0]?.id };
  } catch (e) {
    const name = e instanceof Error ? e.name : "Error";
    console.error(`[whatsapp] send failed: ${name}`);
    return { ok: false, error: `${name}: no answer from WhatsApp, the message may not have been sent` };
  }
}

export async function sendText(to: string, body: string): Promise<SendResult> {
  return postWhatsAppPayload({
    to: normalizeWaId(to),
    type: "text",
    text: { body: body.slice(0, MAX_TEXT_LENGTH), preview_url: true },
  });
}

/** A media reference is either an https URL Meta can fetch or an uploaded media id. */
const mediaRef = (urlOrMediaId: string) =>
  /^https?:/.test(urlOrMediaId) ? { link: urlOrMediaId } : { id: urlOrMediaId };

export async function sendImage(
  to: string,
  urlOrMediaId: string,
  caption?: string,
): Promise<SendResult> {
  return postWhatsAppPayload({
    to: normalizeWaId(to),
    type: "image",
    image: { ...mediaRef(urlOrMediaId), ...(caption ? { caption } : {}) },
  });
}

export async function sendDocument(
  to: string,
  urlOrMediaId: string,
  filename?: string,
  caption?: string,
): Promise<SendResult> {
  return postWhatsAppPayload({
    to: normalizeWaId(to),
    type: "document",
    document: {
      ...mediaRef(urlOrMediaId),
      ...(filename ? { filename } : {}),
      ...(caption ? { caption } : {}),
    },
  });
}

/** Send a read receipt (blue ticks) for an inbound message and those before it. */
export async function markRead(waMessageId: string): Promise<SendResult> {
  return postWhatsAppPayload({ status: "read", message_id: waMessageId });
}

/** Upload a file to Meta and get a media id for sendImage / sendDocument. */
export async function uploadMedia(
  buffer: Buffer,
  mimeType: string,
  filename: string,
): Promise<{ ok: true; mediaId: string } | { ok: false; error: unknown }> {
  const creds = credentials();
  if (!creds) return { ok: false, error: MISSING_CREDENTIALS };
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mimeType);
  form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);
  try {
    const res = await fetch(`${graphBase()}/${creds.phoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.token}` },
      body: form,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    if (!res.ok || !data.id) {
      console.error(`[whatsapp] media upload failed (HTTP ${res.status}), ${metaErrorSummary(data)}`);
      return { ok: false, error: data };
    }
    return { ok: true, mediaId: data.id };
  } catch (e) {
    const name = e instanceof Error ? e.name : "Error";
    console.error(`[whatsapp] media upload failed: ${name}`);
    return { ok: false, error: `${name}: could not upload the file to WhatsApp` };
  }
}
