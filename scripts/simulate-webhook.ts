// Posts signed sample payloads to a locally running app and checks the rows
// they produce. Usage, with `npm run dev` running:
//
//   npx tsx scripts/simulate-webhook.ts [--keep]
//
// Reads the same .env as the app. It needs WHATSAPP_APP_SECRET,
// WHATSAPP_VERIFY_TOKEN, WHATSAPP_PHONE_NUMBER_ID, NETSUITE_WEBHOOK_SECRET and
// DATABASE_URL. Leave WHATSAPP_ACCESS_TOKEN unset so media downloads use a
// placeholder file. --keep leaves the sample rows in place to look at in the UI.

import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

try {
  process.loadEnvFile(".env");
} catch {
  /* no .env file: use the environment as it is */
}

const BASE = "http://localhost:3000";
const PARENT = "96800000001"; // not a valid Omani number, so never a real parent
const EARLY_PARENT = "96800000002";
const OTHER_PARENT = "96800000003";
const TEST_NUMBERS = [PARENT, EARLY_PARENT, OTHER_PARENT];
const RUN = `SIM${Date.now()}`;

const env = (name: string) => {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set. Add it to .env first.`);
    process.exit(1);
  }
  return value;
};
const APP_SECRET = env("WHATSAPP_APP_SECRET");
const VERIFY_TOKEN = env("WHATSAPP_VERIFY_TOKEN");
const PHONE_ID = env("WHATSAPP_PHONE_NUMBER_ID");
const NETSUITE_SECRET = env("NETSUITE_WEBHOOK_SECRET");

// This writes and deletes rows, so it only ever runs against a local database.
if (!["localhost", "127.0.0.1"].includes(new URL(env("DATABASE_URL")).hostname)) {
  console.error("DATABASE_URL is not a local database. Refusing to run.");
  process.exit(1);
}
const prisma = new PrismaClient();

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`}`,
  );
}

async function post(value: object, signature?: string): Promise<number> {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "SIM_WABA", changes: [{ field: "messages", value }] }],
  });
  const hmac = crypto.createHmac("sha256", APP_SECRET).update(body).digest("hex");
  const res = await fetch(`${BASE}/api/whatsapp/webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-hub-signature-256": signature ?? `sha256=${hmac}`,
    },
    body,
  });
  return res.status;
}

const now = () => String(Math.floor(Date.now() / 1000));
const inbound = (from: string, message: object, phoneId = PHONE_ID) => ({
  messaging_product: "whatsapp",
  metadata: { display_phone_number: "96800000000", phone_number_id: phoneId },
  contacts: [{ wa_id: from, profile: { name: "سالم (تجربة)" } }],
  messages: [{ from, timestamp: now(), ...message }],
});
const statusEvent = (id: string, status: string, errors?: object[]) => ({
  messaging_product: "whatsapp",
  metadata: { phone_number_id: PHONE_ID },
  statuses: [{ id, status, timestamp: now(), recipient_id: PARENT, errors }],
});

const reminder = (waMessageId: string, extra: object = {}) => ({
  waMessageId,
  to: PARENT,
  templateName: "fee_installment_reminder",
  language: "ar",
  params: ["أحمد سالم", "2", "125.500", "2026-01-05", "2026-01-10", "376.500"],
  renderedBody:
    "عزيزي ولي الأمر، نذكركم بالقسط رقم 2 للطالب أحمد سالم بمبلغ 125.500 ر.ع.\nيرجى إرسال صورة إيصال الدفع بالرد على هذه الرسالة.",
  netsuiteStudentId: "1001",
  netsuiteStudentName: "أحمد سالم",
  installmentNo: 2,
  amount: 125.5,
  sentAt: new Date().toISOString(),
  ...extra,
});
async function outboundLog(body: object, secret: string | null = NETSUITE_SECRET) {
  const res = await fetch(`${BASE}/api/whatsapp/outbound-log`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

/** Webhook work happens after the 200, so wait until every event is processed. */
async function settle(expectedEvents: number) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const events = await simEvents();
    if (events.length >= expectedEvents && events.every((e) => e.processedOk)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  console.log("WARN  timed out waiting for webhook processing");
}
const simEvents = () =>
  prisma.$queryRaw<{ processedOk: boolean; error: string | null }[]>`
    SELECT "processedOk", error FROM whatsapp_webhook_events
    WHERE payload::text LIKE ${`%${RUN}%`} ORDER BY "receivedAt"`;

const message = (id: string) => prisma.whatsAppMessage.findUnique({ where: { waMessageId: id } });
const conversation = (waId: string) => prisma.whatsAppConversation.findUnique({ where: { waId } });

async function cleanUp() {
  await prisma.whatsAppConversation.deleteMany({ where: { waId: { in: TEST_NUMBERS } } });
  await prisma.$executeRaw`DELETE FROM whatsapp_webhook_events WHERE payload->>'entryId' = 'SIM_WABA'`;
}

async function main() {
  await cleanUp();
  const id = (name: string) => `wamid.${RUN}.${name}`;
  let events = 0;
  const send = async (value: object) => {
    events++;
    return post(value);
  };

  console.log("\n# Handshake and signature");
  const handshake = (token: string) =>
    fetch(
      `${BASE}/api/whatsapp/webhook?hub.mode=subscribe&hub.challenge=12345&hub.verify_token=${encodeURIComponent(token)}`,
    );
  check("handshake echoes the challenge", await (await handshake(VERIFY_TOKEN)).text(), "12345");
  check("handshake with a wrong token", (await handshake("wrong")).status, 403);
  const forged = inbound(PARENT, { id: id("forged"), type: "text", text: { body: "x" } });
  check("bad signature", await post(forged, `sha256=${"0".repeat(64)}`), 401);
  check("malformed signature", await post(forged, "sha256=zz"), 401);

  console.log("\n# NetSuite outbound log");
  check("without the secret", (await outboundLog(reminder(id("reminder")), null)).status, 401);
  check("with a wrong secret", (await outboundLog(reminder(id("reminder")), "nope")).status, 401);
  check("nothing stored yet", await message(id("reminder")), null);
  const badBody = await outboundLog(reminder(id("reminder"), { to: "91234567", amount: "1,250" }));
  check(
    "invalid body names the fields",
    [badBody.status, badBody.json.issues?.map((i: { field: string }) => i.field)],
    [400, ["to", "amount"]],
  );
  const siblings = await Promise.all([
    outboundLog(reminder(id("reminder"))),
    outboundLog(
      reminder(id("sibling"), { netsuiteStudentId: 1002, netsuiteStudentName: "مريم سالم" }),
    ),
  ]);
  check("two siblings at the same time", siblings.map((r) => r.status), [201, 201]);
  const refs = (await conversation(PARENT))?.studentRefs as { id: string }[];
  check("both siblings on the conversation", refs.map((r) => r.id).sort(), ["1001", "1002"]);
  const again = await outboundLog(reminder(id("reminder")));
  check("repeated call is harmless", [again.status, again.json.duplicate], [200, true]);

  console.log("\n# Inbound messages");
  const textMessage = inbound(PARENT, {
    id: id("text"),
    type: "text",
    text: { body: "السلام عليكم، سأرسل الإيصال الآن" },
  });
  check("inbound text", await send(textMessage), 200);
  const image = inbound(PARENT, {
    id: id("image"),
    type: "image",
    image: { id: "SIMMEDIA0001", mime_type: "image/jpeg", caption: "إيصال التحويل" },
    context: { id: id("reminder") },
  });
  check("inbound image replying to the reminder", await send(image), 200);
  await settle(events);
  check("duplicates sent together", await Promise.all([send(image), send(image)]), [200, 200]);
  await settle(events);
  const receipt = await message(id("image"));
  check(
    "receipt is linked to the student",
    [
      receipt?.isPaymentReceipt,
      receipt?.netsuiteStudentId,
      receipt?.installmentNo,
      receipt?.amount?.toString(),
    ],
    [true, "1001", 2, "125.5"],
  );
  const parent = await conversation(PARENT);
  check("duplicates not counted", parent?.unreadCount, 2);
  check(
    "one row per wamid",
    await prisma.whatsAppMessage.count({ where: { conversation: { waId: PARENT } } }),
    4,
  );

  console.log("\n# Statuses");
  const statusAfter = async (wamid: string, status: string, errors?: object[]) => {
    await send(statusEvent(wamid, status, errors));
    await settle(events);
    return (await message(wamid))?.status;
  };
  check("delivered", await statusAfter(id("reminder"), "delivered"), "DELIVERED");
  check("read", await statusAfter(id("reminder"), "read"), "READ");
  check("late delivered keeps READ", await statusAfter(id("reminder"), "delivered"), "READ");
  const metaError = { code: 131026, title: "Message undeliverable" };
  check("failed", await statusAfter(id("sibling"), "failed", [metaError]), "FAILED");
  check("late read keeps FAILED", await statusAfter(id("sibling"), "read"), "FAILED");
  check(
    "error is stored",
    JSON.parse((await message(id("sibling")))?.error ?? "[]")[0]?.code,
    131026,
  );

  console.log("\n# Callbacks and replies that arrive before NetSuite reports the send");
  await send(statusEvent(id("early"), "delivered"));
  await send(
    inbound(EARLY_PARENT, {
      id: id("earlyreply"),
      type: "document",
      document: { id: "SIMMEDIA0002", mime_type: "application/pdf", filename: "receipt.pdf" },
      context: { id: id("early") },
    }),
  );
  await settle(events);
  check("no row invented for the status", await message(id("early")), null);
  const early = await outboundLog(reminder(id("early"), { to: `+${EARLY_PARENT}` }));
  check("early status applied", early.json.status, "DELIVERED");
  check("early reply linked", (await message(id("earlyreply")))?.netsuiteStudentId, "1001");

  console.log("\n# Another business number");
  await send(
    inbound(OTHER_PARENT, { id: id("other"), type: "text", text: { body: "x" } }, "999999999"),
  );
  await settle(events);
  check("ignored", [await message(id("other")), await conversation(OTHER_PARENT)], [null, null]);

  // Media is stored after the event is marked processed.
  const mediaDone = async () =>
    (await prisma.whatsAppMessage.count({
      where: { waMessageId: { contains: RUN }, mediaId: { not: null }, mediaUrl: null, error: null },
    })) === 0;
  for (let i = 0; i < 100 && !(await mediaDone()); i++) await new Promise((r) => setTimeout(r, 100));

  console.log("\n# Conversations");
  console.table(
    await prisma.whatsAppConversation.findMany({
      where: { waId: { in: TEST_NUMBERS } },
      select: { waId: true, profileName: true, unreadCount: true, status: true, lastInboundAt: true },
    }),
  );
  console.log("# Messages");
  const rows = await prisma.whatsAppMessage.findMany({
    where: { waMessageId: { contains: RUN } },
    orderBy: { createdAt: "asc" },
  });
  console.table(
    rows.map((m) => ({
      wamid: m.waMessageId?.replace(`wamid.${RUN}.`, ""),
      direction: m.direction,
      type: m.type,
      status: m.status,
      receipt: m.isPaymentReceipt,
      student: m.netsuiteStudentId,
      amount: m.amount?.toString() ?? null,
      media: m.mediaUrl ?? (m.mediaId ? `not stored: ${m.error}` : null),
    })),
  );

  if (process.argv.includes("--keep")) console.log("Sample rows kept.");
  else await cleanUp();
  console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
}

main()
  .catch((e) => {
    console.error(e);
    failures++;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(failures ? 1 : 0);
  });
