import { requireAdminPage } from "@/lib/auth/admin";
import InboxShell from "@/components/admin/whatsapp/InboxShell";

export default async function InboxLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireAdminPage(locale);
  return <InboxShell locale={locale}>{children}</InboxShell>;
}
