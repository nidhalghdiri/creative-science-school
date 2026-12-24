// Conversation list for the inbox sidebar (polled).

import { NextRequest, NextResponse } from "next/server";
import { forbidden, getAdminUser } from "@/lib/auth/admin";
import { inboxCounts, listConversations } from "@/lib/whatsappInbox";
import { INBOX_FILTERS, type InboxFilter } from "@/lib/whatsappTypes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return forbidden();

  const params = req.nextUrl.searchParams;
  const requested = params.get("filter") as InboxFilter;
  const filter = INBOX_FILTERS.includes(requested) ? requested : "ALL";
  const limit = Math.min(Math.max(Math.trunc(Number(params.get("limit"))) || 50, 1), 1000);

  const [list, counts] = await Promise.all([
    listConversations(filter, params.get("q")?.trim() ?? "", limit),
    inboxCounts(),
  ]);
  return NextResponse.json({ ...list, counts });
}
