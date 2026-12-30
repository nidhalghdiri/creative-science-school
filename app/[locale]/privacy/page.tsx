import { dictionary } from "@/lib/dictionary";

type PageProps = {
  params: Promise<{ locale: string }>;
};

type Section = { title: string; body?: string; items?: string[] };

const LAST_UPDATED = { ar: "30 ديسمبر 2026", en: "30 December 2026" };

const AR: Section[] = [
  {
    title: "من نحن",
    body: "توضح هذه السياسة كيف تتعامل مدرسة الإبداع العلمي الخاصة في صلالة، سلطنة عُمان، مع البيانات الشخصية عند استخدام هذا الموقع أو التواصل معنا عبر واتساب.",
  },
  {
    title: "البيانات التي نجمعها",
    items: [
      "رقم الهاتف واسم الحساب في واتساب عند مراسلتنا.",
      "محتوى الرسائل والصور والملفات المرسلة إلينا، ومنها إيصالات الدفع.",
      "بيانات الأقساط المرتبطة بالتذكيرات: اسم الطالب ورقمه ورقم القسط والمبلغ وتاريخ الاستحقاق.",
      "حالة الرسائل التي نرسلها، مثل تم التسليم أو تمت القراءة.",
      "البيانات التي تزودنا بها عند التواصل معنا أو طلب التسجيل.",
    ],
  },
  {
    title: "كيف نستخدمها",
    items: [
      "إرسال تذكيرات الأقساط المدرسية.",
      "استلام إيصالات الدفع ومراجعتها.",
      "الرد على استفسارات أولياء الأمور ومتابعة طلبات التسجيل.",
    ],
  },
  {
    title: "من يطلع عليها",
    body: "يطلع عليها موظفو المدرسة المخولون فقط. ولا نبيع البيانات الشخصية ولا نستخدمها للإعلانات. نستعين بمزودي خدمات لتشغيل أنظمتنا، وقد تُحفظ البيانات لديهم خارج سلطنة عُمان:",
    items: [
      "Meta (واتساب) لإرسال الرسائل واستقبالها.",
      "Supabase لحفظ الرسائل والملفات.",
      "Vercel لاستضافة الموقع.",
      "Oracle NetSuite لإدارة حسابات الطلاب والأقساط.",
    ],
  },
  {
    title: "حماية البيانات وحفظها",
    body: "تُحفظ الصور والملفات المستلمة في مساحة تخزين خاصة، ولا يمكن فتحها إلا بعد تسجيل دخول الموظف. نحتفظ بالبيانات ما دامت لازمة للأغراض المذكورة أعلاه أو للسجلات المالية والمتطلبات القانونية.",
  },
  {
    title: "حقوقك وطلب حذف البيانات",
    body: "يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها، أو إيقاف رسائل واتساب، بالتواصل معنا على البريد أو الهاتف أدناه مع ذكر رقم الهاتف المستخدم في واتساب. قد نحتفظ بالسجلات التي يلزمنا القانون بحفظها.",
  },
];

const EN: Section[] = [
  {
    title: "Who we are",
    body: "This policy explains how Creative Science Private School in Salalah, Oman, handles personal data when you use this website or contact us on WhatsApp.",
  },
  {
    title: "Data we collect",
    items: [
      "Your phone number and WhatsApp profile name when you message us.",
      "The messages, photos and files you send us, including payment receipts.",
      "Installment details linked to reminders: student name and number, installment number, amount and due date.",
      "The status of messages we send, such as delivered or read.",
      "Details you give us when you contact us or ask about admission.",
    ],
  },
  {
    title: "How we use it",
    items: [
      "To send school installment reminders.",
      "To receive and review payment receipts.",
      "To answer parents' questions and follow up on admission requests.",
    ],
  },
  {
    title: "Who can see it",
    body: "Only authorized school staff. We don't sell personal data or use it for advertising. We use service providers to run our systems, and they may store data outside Oman:",
    items: [
      "Meta (WhatsApp), to send and receive messages.",
      "Supabase, to store messages and files.",
      "Vercel, to host the website.",
      "Oracle NetSuite, to manage student accounts and installments.",
    ],
  },
  {
    title: "How we protect and keep it",
    body: "Photos and files we receive are kept in private storage and can only be opened by signed-in staff. We keep data for as long as it is needed for the purposes above, or for financial records and legal requirements.",
  },
  {
    title: "Your rights and deleting your data",
    body: "You can ask to see, correct or delete your data, or to stop WhatsApp messages, by contacting us at the email or phone number below. Please include the phone number you use on WhatsApp. We may keep records that the law requires us to keep.",
  },
];

export async function generateMetadata({ params }: PageProps) {
  const isAr = (await params).locale === "ar";
  return {
    title: isAr ? "سياسة الخصوصية" : "Privacy Policy",
    description: isAr
      ? "كيف تتعامل مدرسة الإبداع العلمي الخاصة مع البيانات الشخصية."
      : "How Creative Science Private School handles personal data.",
  };
}

export default async function PrivacyPage({ params }: PageProps) {
  const isAr = (await params).locale === "ar";
  const { location } = isAr ? dictionary.ar : dictionary.en;

  return (
    <div>
      <section className="bg-csps-navy text-white py-16 text-center px-4">
        <h1 className="text-3xl sm:text-5xl font-extrabold">
          {isAr ? "سياسة الخصوصية" : "Privacy Policy"}
        </h1>
        <p className="mt-4 text-sm text-slate-300">
          {isAr ? `آخر تحديث: ${LAST_UPDATED.ar}` : `Last updated: ${LAST_UPDATED.en}`}
        </p>
      </section>

      <article className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-8 leading-relaxed text-slate-700">
        {(isAr ? AR : EN).map((s) => (
          <section key={s.title} className="space-y-3">
            <h2 className="text-xl font-bold text-csps-navy">{s.title}</h2>
            {s.body && <p>{s.body}</p>}
            {s.items && (
              <ul className="list-disc ps-6 space-y-1.5">
                {s.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-csps-navy">{isAr ? "تواصل معنا" : "Contact us"}</h2>
          <p>
            <a href={`mailto:${location.email}`} className="text-csps-blue underline">
              {location.email}
            </a>
            <br />
            <bdi dir="ltr">{location.phone}</bdi>
            <br />
            {location.address}
          </p>
        </section>
      </article>
    </div>
  );
}
