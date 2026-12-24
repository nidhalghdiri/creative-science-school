-- Supabase exposes tables in the "public" schema through its REST API to anyone
-- holding the anon key, which is public in the website's JavaScript. Enabling
-- RLS with no policies closes that door. Prisma connects as the table owner and
-- is not affected. Safe to run more than once.
ALTER TABLE "whatsapp_conversations"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE "whatsapp_messages"       ENABLE ROW LEVEL SECURITY;
ALTER TABLE "whatsapp_webhook_events" ENABLE ROW LEVEL SECURITY;
