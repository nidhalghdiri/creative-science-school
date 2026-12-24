"use server";

import { createClient } from "@/lib/supabase/server";
import { isAllowedAdminEmail } from "@/lib/auth/admin";
import { redirect } from "next/navigation";

function localeOf(formData: FormData): "ar" | "en" {
  return formData.get("locale") === "ar" ? "ar" : "en";
}

export async function loginAdmin(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const locale = localeOf(formData);

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    console.error("Login failed:", error.message);
    redirect(`/${locale}/admin/login?error=InvalidCredentials`);
  }

  if (!isAllowedAdminEmail(data.user?.email)) {
    await supabase.auth.signOut();
    redirect(`/${locale}/admin/login?error=NotAllowed`);
  }

  redirect(`/${locale}/admin`);
}

export async function logoutAdmin(formData: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${localeOf(formData)}/admin/login`);
}
