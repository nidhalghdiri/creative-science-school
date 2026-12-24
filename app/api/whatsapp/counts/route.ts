// Badge counts for the admin sidebar (polled).

import { NextResponse } from "next/server";
import { forbidden, getAdminUser } from "@/lib/auth/admin";
import { inboxCounts } from "@/lib/whatsappInbox";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getAdminUser())) return forbidden();
  return NextResponse.json(await inboxCounts());
}
