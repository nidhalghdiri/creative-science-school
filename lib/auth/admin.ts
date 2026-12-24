// Admin authentication. Every admin page, API route and server action must go
// through one of these: layouts don't re-run on client navigation and
// middleware skips /api, so neither is enough on its own.

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type AdminUser = { id: string; email: string };

/**
 * ADMIN_EMAILS (comma-separated) restricts access to the listed staff.
 * When it is empty, any signed-in Supabase user is accepted.
 */
export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  const allowed = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return !!email && allowed.includes(email.toLowerCase());
}

/** The signed-in staff member, or null. getUser() validates the token with Supabase. */
export const getAdminUser = cache(async (): Promise<AdminUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user || !isAllowedAdminEmail(data.user.email)) return null;
  return { id: data.user.id, email: data.user.email ?? data.user.id };
});

/** Pages and layouts: redirect to the login page when signed out. */
export async function requireAdminPage(locale: string): Promise<AdminUser> {
  const user = await getAdminUser();
  if (!user) redirect(`/${locale === "ar" ? "ar" : "en"}/admin/login`);
  return user;
}

/** Server actions: throw when signed out. */
export async function requireAdmin(): Promise<AdminUser> {
  const user = await getAdminUser();
  if (!user) throw new Error("Forbidden");
  return user;
}

/** API routes: `if (!(await getAdminUser())) return forbidden();` */
export function forbidden() {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}
