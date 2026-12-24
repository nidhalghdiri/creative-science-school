// Messages of one conversation after a cursor (polled by the chat pane).

import { NextRequest, NextResponse } from "next/server";
import { forbidden, getAdminUser } from "@/lib/auth/admin";
import { loadConversationHeader, loadMessages } from "@/lib/whatsappInbox";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return forbidden();

  const conversationId = req.nextUrl.searchParams.get("conversationId");
  if (!conversationId) {
    return NextResponse.json({ error: "conversationId is required" }, { status: 400 });
  }
  const afterParam = req.nextUrl.searchParams.get("after");
  const after = afterParam ? new Date(afterParam) : undefined;
  if (after && isNaN(after.getTime())) {
    return NextResponse.json({ error: "after must be an ISO date" }, { status: 400 });
  }

  const [conversation, result] = await Promise.all([
    loadConversationHeader(conversationId),
    loadMessages(conversationId, after),
  ]);
  if (!conversation) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ conversation, ...result });
}
