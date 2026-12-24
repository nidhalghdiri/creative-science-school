import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/auth/admin";
import { loadConversationHeader, loadMessages } from "@/lib/whatsappInbox";
import ChatPane from "@/components/admin/whatsapp/ChatPane";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  await requireAdminPage(locale);

  const [conversation, { messages, cursor }] = await Promise.all([
    loadConversationHeader(id),
    loadMessages(id),
  ]);
  if (!conversation) notFound();
  return <ChatPane key={id} locale={locale} initial={{ conversation, messages, cursor }} />;
}
