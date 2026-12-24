# Creative Science Private School (صلالة، سلطنة عمان)

A modern, high-performance Next.js 15/16 web application for **Creative Science Private School** located in Salalah, Dhofar, Oman. Built using the exact same architecture, technology stack, and design standards as `nassayem-website`.

---

## 🚀 Technology Stack

- **Framework**: [Next.js 15 App Router](https://nextjs.org/) (TypeScript)
- **Styling**: [Tailwind CSS v3](https://tailwindcss.com/) with custom brand colors, responsive typography (`Inter` & `Tajawal` for Arabic/English font optimization), and dynamic animations.
- **Internationalization (i18n)**: Locale-aware dynamic routing (`/en`, `/ar`) with automatic middleware redirect, `dir="rtl"` / `dir="ltr"` support, and full bilingual content dictionary.
- **Database & ORM**: [Prisma ORM](https://www.prisma.io/) with PostgreSQL schema (`AdmissionApplication`, `NewsEvent`, `Inquiry`) and [Supabase SSR integration](https://supabase.com/).
- **UI Components & Icons**: [Lucide React](https://lucide.dev/), Framer Motion, and Tailwind Merge.

---

## 📁 Project Architecture & Structure

```
creative-science-school/
├── app/
│   ├── [locale]/             # i18n dynamic routes (en/ar)
│   │   ├── about/            # About Us page
│   │   ├── academics/        # Academics & STEM specializations
│   │   ├── admissions/       # Enrollment & registration page
│   │   ├── contact/          # Salalah location & contact details
│   │   ├── layout.tsx        # Root locale layout with Inter & Tajawal fonts
│   │   └── page.tsx          # Main landing page
│   ├── api/
│   │   └── health/           # Healthcheck API route
│   ├── globals.css           # Tailwind base styles & custom animations
├── components/
│   ├── layout/
│   │   ├── Navbar.tsx        # Sticky header with locale switcher & quick actions
│   │   └── Footer.tsx        # School footer with Ministry of Education license info
│   └── sections/
│       ├── Hero.tsx               # High-impact bilingual hero with interactive STEM card
│       ├── Stats.tsx              # Key school achievements & student metrics
│       ├── AcademicPillars.tsx    # Core curriculum pillars & STEM features
│       ├── GradeLevels.tsx        # Kindergarten, Primary, & Secondary streams
│       ├── FacilitiesShowcase.tsx # Campus infrastructure & robotics hub in Salalah
│       ├── AdmissionsCTA.tsx      # Interactive 4-step admissions form
│       └── ContactSection.tsx     # Interactive Salalah campus contact details
├── lib/
│   ├── dictionary.ts         # Complete English & Arabic translation strings
│   ├── prisma.ts             # Prisma client instance
│   └── supabase/
│       ├── client.ts         # Browser Supabase client
│       └── server.ts         # Server-side Supabase client
├── prisma/
│   └── schema.prisma         # Prisma data models
├── middleware.ts             # i18n locale routing & header injection
├── next.config.ts            # Next.js configuration
├── tailwind.config.ts        # Custom CSPS color scheme & font definitions
├── tsconfig.json             # TypeScript compiler settings
└── package.json              # Project dependencies
```

---

## 🛠️ Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Development Server
Run the local dev server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### 3. Database Sync (Optional)
Configure your `.env` file with your PostgreSQL / Supabase credentials:
```env
DATABASE_URL="postgresql://user:password@localhost:5432/csps_db"
DIRECT_URL="postgresql://user:password@localhost:5432/csps_db"
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your-anon-key"
```

Generate Prisma client:
```bash
npx prisma generate
```

---

## 🏫 Key Features & Content Included

1. **Bilingual Navigation & Content**: Toggle between English and Arabic (`/en` and `/ar`).
2. **Salalah Campus Focus**: Customized for Dhofar Governorate, featuring location details, Ministry of Education licensing, and local phone numbers.
3. **STEM & Robotics Showcase**: Interactive feature cards showcasing AI labs, 3D printing, biochemistry, and coding.
4. **Grade Levels**: KG1, KG2, Primary (Grades 1-6), Preparatory & Secondary STEM (Grades 7-12).
5. **Admissions Request Form**: Interactive application request form for parents.

---

## WhatsApp webhook and admin inbox

| URL | Purpose |
|---|---|
| `/api/whatsapp/webhook` | Meta sends parents' messages and delivery receipts here |
| `/api/whatsapp/outbound-log` | NetSuite reports each reminder it sent |
| `/{locale}/admin/whatsapp` | Staff inbox |
| `/{locale}/admin/whatsapp/receipts` | Payment receipts waiting for review |

### Setup

1. Set the variables listed in `.env.example`, locally and on Vercel.
2. Create the tables, then lock them. This project uses `prisma db push`, not migrations:
   ```bash
   npx prisma db push
   npx prisma db execute --file prisma/sql/whatsapp_rls.sql --schema prisma/schema.prisma
   ```
   Don't skip the second command. Without it, Supabase's REST API can expose these tables to anyone holding the public anon key.
3. In Supabase, turn off public sign-ups or set `ADMIN_EMAILS`. With neither, anyone who can create an account can open the admin area.

The private Storage bucket is created on first use. If you create it yourself, keep it **private**.

### NetSuite: `POST /api/whatsapp/outbound-log`

Call this right after Meta accepts a reminder. Headers: `Content-Type: application/json` and `Authorization: Bearer <NETSUITE_WEBHOOK_SECRET>`.

```json
{
  "waMessageId": "wamid.HBgLOTY4...",
  "to": "96891234567",
  "templateName": "fee_installment_reminder",
  "language": "ar",
  "params": ["أحمد سالم", "2", "125.500", "2026-01-05", "2026-01-10", "376.500"],
  "renderedBody": "The full message text as the parent sees it",
  "netsuiteStudentId": "1001",
  "netsuiteStudentName": "أحمد سالم",
  "installmentNo": 2,
  "amount": 125.5,
  "sentAt": "2026-01-01T08:30:00.000Z"
}
```

All fields are required.

- `waMessageId`: `messages[0].id` from Meta's response.
- `to`: must include the country code. `+`, spaces and a leading `00` are removed.
- `params`: the 6 template values, in template order.
- `netsuiteStudentId`, `installmentNo`, `amount`: number or string. `amount` has at most 3 decimals, with no thousands separator or currency.
- `sentAt`: ISO 8601 with a time zone, e.g. `new Date().toISOString()`.

| Response | Meaning |
|---|---|
| `201 { ok: true, duplicate: false, messageId, conversationId, status }` | Stored |
| `200 { ok: true, duplicate: true, ... }` | Already stored, nothing changed |
| `400 { error, issues: [{ field, message }] }` | Fix the listed fields; retrying won't help |
| `401 { error }` | Missing or wrong secret |
| `5xx` | Try again later; repeating a call is safe |

```js
// SuiteScript 2.1, after a successful send. `https` is N/https.
const res = https.post({
  url: 'https://<production-domain>/api/whatsapp/outbound-log',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret },
  body: JSON.stringify(payload)
});
if (res.code !== 200 && res.code !== 201) log.error('WhatsApp outbound-log', res.body);
```

### Meta setup

1. In the Meta app, open WhatsApp > Configuration. Set the callback URL to `https://<production-domain>/api/whatsapp/webhook` and the verify token to `WHATSAPP_VERIFY_TOKEN`.
2. Subscribe to the **`messages`** field. It carries both messages and delivery statuses.
3. Set `WHATSAPP_APP_SECRET` from App Settings > Basic > App secret, using the app that owns the webhook.
4. Use a permanent System User token for `WHATSAPP_ACCESS_TOKEN`, not the 24-hour test token.

**First check which Meta app owns the school number** (`1570246482829985`). An app has one default webhook URL, so if the school shares an app with Nassayem, its events currently go to Nassayem. The options are:

- **A separate Meta app for the school.** Subscribe it to the school's WhatsApp Business Account (WABA) and follow the steps above. The app secret and token are then the school's own.
- **Same app, separate WABAs.** Override the webhook for the school's WABA:
  ```
  POST /{school-waba-id}/subscribed_apps
  { "override_callback_uri": "https://<production-domain>/api/whatsapp/webhook", "verify_token": "<WHATSAPP_VERIFY_TOKEN>" }
  ```
- **Same app and same WABA.** A WABA override would also move Nassayem's number, so override only the school's number:
  ```
  POST /1570246482829985
  { "webhook_configuration": { "override_callback_uri": "https://<production-domain>/api/whatsapp/webhook", "verify_token": "<WHATSAPP_VERIFY_TOKEN>" } }
  ```

With either override, `WHATSAPP_APP_SECRET` is the shared app's secret. Meta calls the URL to verify it, so deploy first. See [Meta's webhook override docs](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/override/).

### Testing locally

With a local database and `npm run dev` running on port 3000:

```bash
npx tsx scripts/simulate-webhook.ts          # checks everything, then removes its rows
npx tsx scripts/simulate-webhook.ts --keep   # keeps the sample rows to look at in the inbox
```

It refuses to run against a database that isn't local. Leave `WHATSAPP_ACCESS_TOKEN` unset so media downloads use a placeholder file.

### Good to know

- Files that fail to download show a "Try again" button in the chat. Meta keeps them for a limited time, so retry soon.
- Staff can attach JPEG, PNG and PDF files up to 4 MB (Vercel's request limit is 4.5 MB). Larger photos are shrunk automatically.
- `whatsapp_webhook_events` stores raw payloads, which include personal data, and nothing prunes it yet.
