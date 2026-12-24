// Private storage for WhatsApp media. Parents' receipts are personal data, so
// files live in a PRIVATE bucket, rows hold a `private:<path>` marker, and
// staff see them only through short-lived signed URLs.

import "server-only";
import { prisma } from "@/lib/prisma";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { graphBase } from "@/lib/whatsapp";

const PRIVATE_PREFIX = "private:";
const SIGNED_URL_TTL_SECONDS = 120;
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 25_000;

const bucketName = () => process.env.WHATSAPP_PRIVATE_BUCKET?.trim() || "whatsapp-private";

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "audio/aac": "aac",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

/** "audio/ogg; codecs=opus" → "audio/ogg" */
const baseMime = (mime: string) => mime.split(";")[0].trim().toLowerCase();

let bucketReady = false;
async function ensurePrivateBucket(): Promise<void> {
  if (bucketReady) return;
  const { error } = await getSupabaseAdmin().storage.createBucket(bucketName(), { public: false });
  if (error && !/exist/i.test(error.message)) {
    // Not fatal: the upload that follows reports the real problem.
    console.error("[whatsapp] could not create the private bucket:", error.message);
    return;
  }
  bucketReady = true;
}

/** Upload to the private bucket and return the marker to store on the row. */
export async function storePrivateMedia(
  waId: string,
  fileKey: string,
  buffer: Buffer,
  mimeType: string,
): Promise<string> {
  const mime = baseMime(mimeType);
  const path = `${waId}/${Date.now()}-${fileKey}.${EXT_BY_MIME[mime] ?? "bin"}`;
  await ensurePrivateBucket();
  const { error } = await getSupabaseAdmin()
    .storage.from(bucketName())
    .upload(path, buffer, { contentType: mime, upsert: false });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return `${PRIVATE_PREFIX}${path}`;
}

/** Short-lived signed URL for a stored marker. `downloadAs` forces a download. */
export async function signPrivateMedia(marker: string, downloadAs?: string): Promise<string | null> {
  if (!marker.startsWith(PRIVATE_PREFIX)) return null;
  const { data, error } = await getSupabaseAdmin()
    .storage.from(bucketName())
    .createSignedUrl(
      marker.slice(PRIVATE_PREFIX.length),
      SIGNED_URL_TTL_SECONDS,
      downloadAs ? { download: downloadAs } : undefined,
    );
  if (error || !data) {
    console.error("[whatsapp] could not sign media:", error?.message);
    return null;
  }
  return data.signedUrl;
}

// Local development without a token: a 1x1 PNG or an empty PDF stands in for
// the real file so the rest of the flow can be exercised.
const STUB_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const STUB_PDF =
  "%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";

async function downloadFromMeta(
  mediaId: string,
  hintMime: string | null,
): Promise<{ buffer: Buffer; mimeType: string }> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!token) {
    if (process.env.NODE_ENV === "production") throw new Error("WHATSAPP_ACCESS_TOKEN is not set");
    console.warn("[whatsapp] WHATSAPP_ACCESS_TOKEN is not set: using a placeholder file (dev only)");
    return hintMime && baseMime(hintMime) === "application/pdf"
      ? { buffer: Buffer.from(STUB_PDF), mimeType: "application/pdf" }
      : { buffer: Buffer.from(STUB_PNG, "base64"), mimeType: "image/png" };
  }

  const headers = { Authorization: `Bearer ${token}` };
  const metaRes = await fetch(`${graphBase()}/${encodeURIComponent(mediaId)}`, {
    headers,
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!metaRes.ok) throw new Error(`Media lookup failed (HTTP ${metaRes.status})`);
  const meta = (await metaRes.json()) as { url?: string; mime_type?: string; file_size?: number };
  if (!meta.url) throw new Error("Media lookup returned no URL");
  if (meta.file_size && Number(meta.file_size) > MAX_MEDIA_BYTES) {
    throw new Error("File is larger than 20 MB");
  }

  const fileRes = await fetch(meta.url, {
    headers,
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!fileRes.ok) throw new Error(`Media download failed (HTTP ${fileRes.status})`);
  const buffer = Buffer.from(await fileRes.arrayBuffer());
  if (buffer.byteLength > MAX_MEDIA_BYTES) throw new Error("File is larger than 20 MB");
  return { buffer, mimeType: meta.mime_type || hintMime || "application/octet-stream" };
}

/**
 * Copy an inbound message's file into private storage and update its row. The
 * webhook has already answered 200, so Meta won't redeliver: a failure is
 * recorded on the row, where staff can see it and retry. Never throws.
 */
export async function mirrorMessageMedia(message: {
  id: string;
  mediaId: string;
  mediaMime: string | null;
  waId: string;
}): Promise<boolean> {
  try {
    const { buffer, mimeType } = await downloadFromMeta(message.mediaId, message.mediaMime);
    const fileKey = message.mediaId.slice(-8).replace(/[^\w-]/g, "_");
    const marker = await storePrivateMedia(message.waId, fileKey, buffer, mimeType);
    await prisma.whatsAppMessage.update({
      where: { id: message.id },
      data: { mediaUrl: marker, mediaMime: baseMime(mimeType), error: null },
    });
    return true;
  } catch (e) {
    const reason = e instanceof Error ? e.message : "Unknown error";
    console.error(`[whatsapp] could not store media for message ${message.id}: ${reason}`);
    await prisma.whatsAppMessage
      .update({ where: { id: message.id }, data: { error: reason } })
      .catch(() => {});
    return false;
  }
}
