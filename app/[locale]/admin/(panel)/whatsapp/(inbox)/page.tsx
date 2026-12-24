import { requireAdminPage } from "@/lib/auth/admin";

export default async function InboxIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireAdminPage(locale);
  return (
    <div className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-500">
      {locale === "ar" ? "اختر محادثة لعرض الرسائل" : "Choose a conversation to see its messages"}
    </div>
  );
}
