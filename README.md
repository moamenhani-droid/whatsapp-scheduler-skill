# whatsapp-scheduler — مهارة Claude (Skill)

مهارة Claude Code تحوّل **نظام جدولة واتساب** الكامل إلى معرفة قابلة لإعادة الاستعمال: الكود الكامل للنظام،
وتوثيق بنيته وميزاته، وكل الأعطال التي وقعت في الإنتاج وحلولها المؤكَّدة، وسكربتات التثبيت والنشر والفحص.

A Claude Code skill that packages a complete self-hosted WhatsApp automation system (Node.js + whatsapp-web.js,
Arabic RTL dashboard, Baghdad timezone) — full source, architecture docs, a production-tested troubleshooting
runbook, and scaffold/deploy/health-check scripts.

## ما يفعله النظام
- جدولة رسائل واتساب (نص/صورة/ملف) لمستلمين متعددين: مرة واحدة، يومياً، كل N يوم، أسبوعياً، شهرياً، كل 3/6 أشهر، سنوياً — بعدة أوقات.
- أقسام وقوالب، عدّاد إرسال دائم، وإعادة إرسال تلقائية بعد انقطاع الاتصال.
- تقارير PDF تلقائية من نظام نقاط البيع «سبيدو»: تقرير المتبقي (المخزن) كل 15 دقيقة، وتقرير المبيعات اليومي، والبحث الإحصائي.
- تنبيه المطر (أربيل) بحسب الشدّة عبر Open-Meteo.
- سجلّ أخطاء داخل اللوحة، وأمان كامل (bcrypt، جلسات، CSP، rate-limit، CSRF).
- نشر على VPS: PM2 + nginx + HTTPS.

## التثبيت كمهارة
```bash
git clone https://github.com/<owner>/whatsapp-scheduler-skill.git
# مهارة شخصية (لكل مشاريعك):
mkdir -p ~/.claude/skills && cp -R whatsapp-scheduler-skill/whatsapp-scheduler ~/.claude/skills/
# أو مهارة مشروع:
mkdir -p .claude/skills && cp -R whatsapp-scheduler-skill/whatsapp-scheduler .claude/skills/
```
بعدها يكفي أن تطلب من Claude مثلاً: «ثبّت نظام جدولة واتساب»، «ارفع التحديث للسيرفر»، «التقارير متوقفة»، «المحادثات لا تظهر».

## البنية
```
whatsapp-scheduler/
├── SKILL.md                    نقطة الدخول: خريطة النظام، سير العمل، القواعد الذهبية
├── references/
│   ├── architecture.md         الوحدات، دورة حياة واتساب، تدفّق الإرسال، الجدولة
│   ├── features.md             كل ميزة ومنطقها
│   ├── api.md                  كل مسارات API
│   ├── data-model.md           الجداول ومفاتيح settings
│   ├── deployment.md           سيرفر جديد، النشر، النسخ الاحتياطي
│   ├── troubleshooting.md      الأعطال الحقيقية وحلولها المؤكَّدة
│   ├── frontend.md             بناء واجهة React ومحاذيرها
│   └── customization.md        القيم الخاصة بالمنشأة وأين تُغيَّر
├── scripts/
│   ├── scaffold.sh             نسخة عاملة جديدة من assets/app (+ .env + سرّ الجلسة)
│   ├── server-setup.sh         تجهيز Ubuntu: Node 20، Chrome، PM2، nginx، linger، cron
│   ├── deploy.sh               نشر بأنبوب tar + مطابقة md5 + رفض ملفات حالة الإنتاج
│   └── health-check.sh         فحص صحة الإنتاج (قراءة فقط)
└── assets/
    ├── app/                    الكود الكامل للنظام (نسخة الإنتاج + مصدر الواجهة web/)
    └── templates/nginx-site.conf
```

## تشغيل سريع (بدون Claude)
```bash
whatsapp-scheduler/scripts/scaffold.sh ~/my-wa-scheduler
cd ~/my-wa-scheduler && npm run hash "كلمة_مرور_قوية"   # ضع الناتج في ADMIN_PASSWORD_HASH داخل .env
npm start                                                # http://localhost:3000 ثم امسح QR
```

## ملاحظات
- **لا أسرار في هذا المستودع.** كل كلمات المرور والتوكنات في `.env` الذي لا يُرفع أبداً.
- الكود يحوي إعدادات خاصة بالمنشأة الأصلية (حساب سبيدو، الفرع، العلامة، موقع المطر) — انظر `references/customization.md`.
- يعمل من رقم واتساب شخصي عبر whatsapp-web.js (ليس WhatsApp Business API الرسمي) — الإرسال المكثّف قد يعرّض الرقم لإلغاء الربط أو الحظر.
