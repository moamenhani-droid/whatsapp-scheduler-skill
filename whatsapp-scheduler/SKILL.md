---
name: whatsapp-scheduler
description: >-
  Build, deploy, operate, extend and troubleshoot a self-hosted WhatsApp automation system
  (Node.js + whatsapp-web.js) with an Arabic RTL dashboard, Baghdad timezone: scheduled
  messages (once/daily/weekly/monthly/every-N-days/quarterly/yearly, text/image/file,
  multiple recipients, sections, templates), automatic POS (Speedoo) inventory and daily
  sales PDF reports sent over WhatsApp, a statistical sales search, a rain alert for Erbil,
  an error-log page, and a hardened VPS deployment (PM2 + nginx + HTTPS). Use whenever the
  user wants to install or set up this WhatsApp scheduler, deploy or update it on a server,
  add a feature to it, or fix it — e.g. messages not sending, QR/session lost, chats or
  groups not loading, reports stopped, media (PDF/image) failing with "Data passed to
  getter must include an id property", @lid recipients. Arabic triggers: «نظام جدولة
  واتساب»، «جدولة رسائل واتساب»، «انشر النظام»، «ارفع التحديث للسيرفر»، «التقارير
  متوقفة»، «الرسائل لا ترسل»، «المحادثات لا تظهر»، «امسح QR»، «تقرير المتبقي»،
  «تقرير المبيعات»، «تنبيه المطر»، «سجل الأخطاء».
---

# نظام جدولة واتساب (WhatsApp Scheduler)

نظام كامل يعمل من **رقم واتساب شخصي** (لا WhatsApp Business API) عبر `whatsapp-web.js` ومتصفّح
Chrome بلا واجهة. الكود الكامل للنظام موجود في [`assets/app/`](assets/app/) وهو نسخة طبق الأصل من
الإنتاج (مع تنقية البيانات الشخصية فقط — انظر «فروق النسخة» أدناه).

## خريطة سريعة

| الطبقة | الملف | الدور |
|---|---|---|
| خادم HTTP + أمان + API | `server.js` | Express، helmet/CSP، جلسات، rate-limit، كل مسارات `/api/*` |
| اتصال واتساب | `whatsapp-client.js` | دورة حياة العميل، QR، التعافي، فحص الصحة، الإرسال، تحويل `@lid→@c.us` |
| رقعة المكتبة | `scripts/patch-wwebjs.js` | تُطبَّق تلقائياً قبل `require('whatsapp-web.js')` — **لا تحذفها** |
| محرّك الجدولة | `scheduler.js` | node-schedule بتوقيت بغداد + قائمة إعادة إرسال تنجو من إعادة التشغيل |
| قاعدة البيانات | `database.js` | SQLite (better-sqlite3, WAL) — جداول + جدول `settings` للإعدادات |
| تقرير المتبقي (المخزن) | `sales-report.js`, `sales-report-pdf.js`, `sales-report-history.js` | سبيدو → PDF → رابط عبر واتساب كل 15 دقيقة |
| تقرير المبيعات اليومي | `sales-daily.js`, `sales-daily-pdf.js` | نقدي/آجل، القنوات، تطبيقات التوصيل، أعلى الأصناف + البحث الإحصائي |
| تنبيه المطر | `weather-alert.js` | Open-Meteo لأربيل/شارع شورش + 4 نقاط حوله |
| الواجهة | `web/` (React) → يُبنى إلى `public/` | لوحة عربية RTL؛ `public/` يحوي الناتج المبني جاهزاً |

تفاصيل كل جزء في المراجع — اقرأ المرجع المناسب فقط:

- [references/architecture.md](references/architecture.md) — كيف تترابط الوحدات، دورة حياة واتساب، تدفّق الإرسال.
- [references/features.md](references/features.md) — كل ميزة كما يراها المستخدم ومنطقها الداخلي.
- [references/api.md](references/api.md) — كل مسارات API وأجسام الطلبات.
- [references/data-model.md](references/data-model.md) — الجداول ومفاتيح `settings`.
- [references/deployment.md](references/deployment.md) — تجهيز VPS جديد، النشر، التحديث، التراجع.
- [references/troubleshooting.md](references/troubleshooting.md) — **كل الأعطال التي وقعت فعلاً وحلولها المؤكَّدة.**
- [references/frontend.md](references/frontend.md) — بناء واجهة React ومحاذيرها (CSP، RTL).
- [references/customization.md](references/customization.md) — القيم الخاصة بالمنشأة (سبيدو، الفرع، العلامة، الموقع) وأين تُغيَّر.

## سير العمل حسب الطلب

**تثبيت نسخة جديدة:** شغّل `scripts/scaffold.sh <مجلد الهدف>` (ينسخ `assets/app`، ينشئ `.env`،
يثبّت الحزم، يولّد السرّ). ثم املأ `.env` (كلمة المرور عبر `npm run hash`)، ثم `npm start`،
وامسح رمز QR من اللوحة. لسيرفر جديد: `scripts/server-setup.sh` ثم [deployment.md](references/deployment.md).

**رفع تحديث للسيرفر:** `scripts/deploy.sh` (أنبوب tar + مطابقة md5 + إعادة تشغيل رشيقة). القاعدة
الذهبية: **لا تلمس أبداً** على السيرفر `.env` و`data.db*` و`.wwebjs_auth/` و`.wwebjs_cache/`
و`uploads/` و`node_modules/` — هي حالة الإنتاج وجلسة واتساب.

**إضافة ميزة:** اتبع نمط وحدة قائمة مستقلة (`sales-daily.js` أو `weather-alert.js` هما الأوضح):
وحدة تصدّر `start/stop/load/getStatus` + إعدادات في جدول `settings` بمفاتيح `<feature>_*` +
مسارات `/api/<feature>/*` في `server.js` + `load()` في قسم الإقلاع + صفحة في `web/src/pages/`.
الجلب الخارجي يكون **من الخادم حصراً** (CSP: `connect-src 'self'`).

**عطل:** افتح [troubleshooting.md](references/troubleshooting.md) أولاً — أغلب الأعراض سبق تشخيصها.
وصفحة «سجلّ الأخطاء» في اللوحة تلتقط كل `console.error` تلقائياً (جدول `error_log`).

## قواعد لا تُكسَر (تعلّمناها بالطريق الصعب)

1. **أعد التشغيل نادراً وبرشاقة.** `pm2 restart` المتكرر أو `kill -9` يفسد جلسة `.wwebjs_auth`
   ويُجبر على مسح QR من هاتف المنشأة. لا تُشغّل نسختين من العميل على نفس الجلسة.
2. **`loginctl enable-linger root` على السيرفر إلزامي.** بدونه يقتل `systemd` متصفّح Chrome بعد
   إغلاق أي جلسة SSH — فيظهر «متصل» ويفشل كل إرسال بصمت.
3. **الرقعة `scripts/patch-wwebjs.js` إلزامية** مع whatsapp-web.js ≤ 1.34.7: بدونها يفشل إرسال
   كل صورة/ملف بخطأ `Data passed to getter must include an id property`.
4. **مستلمو `@lid`** (عنونة واتساب الحديثة) يُحوَّلون إلى `@c.us` قبل الإرسال في `resolveSendId`؛
   والمحادثات تُقرأ من `window.require('WAWebCollections')` لا `window.Store`. لا تُرجِع ذلك.
5. **التوقيت بغداد دائماً** (`TZ=Asia/Baghdad`, UTC+3 بلا توقيت صيفي). السجلّ على السيرفر بتوقيت
   UTC — حوّل عند التحليل.
6. **لا أسرار في الكود ولا في git.** كلمات المرور في `.env` فقط؛ دخول السيرفر بمفتاح SSH لا بكلمة مرور.
7. **إعادة تشغيل يومية** عبر cron (`0 2 * * *` UTC = 5 ص بغداد) تمنع تدهور Chrome طويل العمر.

## فروق هذه النسخة عن الإنتاج

- `whatsapp-client.js` → `diagnoseLidResolve()`: كانت تحوي معرّفَي `@lid` لجهتَي اتصال حقيقيتين؛
  صارت تقرأ `DIAG_LID_IDS` من `.env` ولا تفعل شيئاً إن كان فارغاً.
- `scripts/ui-preview.js`: أسماء جهات ونصوص رسائل حقيقية في بيانات المعاينة الوهمية استُبدلت بقيم عامة.
- إعدادات سبيدو ونطاق اللوحة لم تعد مضمّنة: معرّف الحساب ورمز الفرع وعنوان الخادم تُقرأ من `SALES_MAIN_ACCOUNT_ID`
  و`SALES_BRANCH` و`SALES_API_BASE` في `.env`، والقيمة الاحتياطية لـ`PUBLIC_URL` صارت `http://localhost:PORT`
  (في الإنتاج هذه القيم مضمّنة في الكود — عند النشر من هذه النسخة أضفها إلى `.env` على السيرفر أولاً).
- `.env.example`: أُكمل بكل المتغيّرات التي يقرؤها الكود (كان ناقصاً).
- حُذفت رُقع التشخيص المؤقتة القديمة `patch-wwebjs-getchat.js` و`patch2..5-*.js` (أبطلتها الرقعة الدائمة).
- أُضيف مصدر الواجهة `web/` (الخادم يحمل ناتج البناء فقط) و`scripts/ui-preview.js`.
