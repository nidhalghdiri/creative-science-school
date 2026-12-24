// Redirects staff to a freshly signed, short-lived URL for a message's file.
// Pages link here instead of embedding signed URLs, which would expire while a
// chat stays open. ?download=1 forces a download.

import { NextRequest, NextResponse } from "next/server";
import { forbidden, getAdminUser } from "@/lib/auth/admin";
import { prisma } from "@/lib/prisma";
import { signPrivateMedia } from "@/lib/whatsappMedia";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ messageId: string }> },
) {
  if (!(await getAdminUser())) return forbidden();

  const message = await prisma.whatsAppMessage.findUnique({
    where: { id: (await params).messageId },
    select: { mediaUrl: true, mediaFilename: true },
  });
  if (!message?.mediaUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const download = req.nextUrl.searchParams.has("download");
  const fallbackName = message.mediaUrl.split("/").pop();
  const url = await signPrivateMedia(
    message.mediaUrl,
    download ? message.mediaFilename || fallbackName : undefined,
  );
  if (!url) return NextResponse.json({ error: "Storage is unavailable" }, { status: 502 });

  const res = NextResponse.redirect(url, 302);
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
