# البنية المعمارية

## المكدّس
Node.js ≥ 18 (الإنتاج v20) · Express 4 · better-sqlite3 (WAL) · node-schedule · whatsapp-web.js 1.34.7
(puppeteer + Google Chrome النظامي) · multer (رفع الملفات) · helmet + express-session + express-rate-limit + bcryptjs ·
puppeteer لتوليد PDF · الواجهة React 19 + Vite + Tailwind v4 + shadcn/ui (RTL) مبنية إلى `public/`.

## العملية الواحدة
كل شيء يعمل في عملية Node واحدة تديرها PM2 (`whatsapp-scheduler`) وتستمع على `127.0.0.1:3000` خلف nginx.
ترتيب الإقلاع في آخر `server.js`:

```
wa.init()            → يطلق عميل واتساب (Chrome بلا واجهة)
scheduler.loadPending() → يعيد جدولة كل رسالة pending/active من قاعدة البيانات
salesReport.load()   → يفعّل تقرير المتبقي إن كان sales_report_enabled
salesDaily.load()    → يفعّل تقرير المبيعات اليومي إن كان sales_daily_enabled
weatherAlert.load()  → يفعّل تنبيه المطر إن كان weather_alert_enabled
app.listen(...)
```

كل وحدة «ميزة» مستقلة وتعرض الواجهة نفسها: `start()` · `stop()` · `load()` · `getStatus()` (+ `sendTest`/`preview`).
حالتها (مفعّلة؟ المستلمون؟ الإعدادات؟ آخر تشغيل؟) في جدول `settings` بمفاتيح مسبوقة باسمها —
فتنجو من إعادة التشغيل ويعيد `load()` تشغيلها تلقائياً.

## دورة حياة عميل واتساب (`whatsapp-client.js`)

الحالات: `starting → loading → qr | authenticated → ready` و`disconnected` و`error`.

- **الجلسة** عبر `LocalAuth` في `.wwebjs_auth/` (حذفها = مسح QR من جديد).
- **حارس الحقبة (`clientEpoch`)**: كل عميل جديد يرفع الرقم؛ أحداث العملاء القدامى تُتجاهل (`stale()`) —
  يمنع «عملاء زومبي» من تلويث الحالة بعد التعافي.
- **التعافي التلقائي `recoverStuck()`**: عند الانقطاع أو العلوق في التحميل (مؤقّت 150 ث) يُهدم العميل
  (`removeAllListeners` ثم `destroy`) ويُطلق جديد دون مسح الجلسة، بحدٍّ أقصى `MAX_RECOVER=3` قبل طلب QR يدوي.
- **`pollReadyFallback`**: إن لم يصل حدث `ready` يُستطلع `getState()` حتى `CONNECTED`.
- **معالج `authenticated` يتفاعل مرة واحدة لكل عميل** (`c.__authHandled`) — واتساب قد يطلقه عشرات المرات
  في ثانية أثناء عاصفة إلغاء ربط.
- **فحص صحة كل 60 ث (`healthCheck`)** يكتشف صفحة واتساب الميتة بصمت (`detached Frame`) بينما الحالة `ready`.
- **`onReady(cb)`**: مستمعون يُنادَون بعد 12 ث من الجاهزية (تستعمله قائمة إعادة الإرسال).
- **`webVersionCache: local`** في `.wwebjs_cache/` مع إصدار مثبّت (`WWEB_VERSION` أو القيمة في الكود).

### قراءة المحادثات والكروبات
`refreshChats()` بثلاث مراتب: (1) `fetchChatsLight()` تقرأ النماذج الخام من
`window.require('WAWebCollections').Chat.getModelsArray()` مع تراجع 0/400/800/1200 مللي ثانية،
(2) `client.getChats()` مغلّفة، (3) `getContacts()`. السبب: على واتساب ويب الحديث لم يعد `window.Store` يُبنى،
و`getChats()` الرسمية تنهار على عنونة `@lid`. تُستبعد `status@broadcast` و`@newsletter`.

### تدفّق الإرسال (`send()` → `sendOnce()`)
1. `runWaOp` يسلسل كل عمليات واتساب (لا إرسالان متزامنان).
2. `ensureClientAlive()` — الحالة `ready` و`getState()==='CONNECTED'`؛ الخطأ الأصلي يبقى داخل الرسالة
   ويُعلَّم `err.transient` / `err.pageDead` (موت الصفحة يضبط `disconnected` ويستدعي `recoverStuck`).
3. `resolveSendId()` — رقم بلا `@` يُحلّ بـ`getNumberId`؛ معرّف `@lid` يُحوَّل إلى `@c.us` عبر
   `WAWebLidMigrationUtils.toPn` (الإرسال لـ`@lid` كان يفشل).
4. `client.sendMessage(..., { waitUntilMsgSent: true })` — الوسائط: صورة كصورة، وغيرها كمستند.
5. حتى 3 محاولات داخلية للأخطاء العابرة؛ `countSent()` يزيد العدّاد الدائم `send_stats`.

## الجدولة (`scheduler.js`)
- الأنواع: `now`, `once`, `daily` (مع استثناء أيام أسبوع), `every_n_days`, `weekly`, `monthly`, `quarterly`,
  `semiannual`, `yearly`. كل رسالة متكررة لها **وظيفة node-schedule لكل وقت** في `rule_times`، بتوقيت `Asia/Baghdad`.
- **قائمة إعادة الإرسال `pending_retries`** (في `settings`، تنجو من إعادة التشغيل): أي فشل سببه الاتصال
  (`isRetryableSendError`) يُحفظ ويُعاد عند عودة الاتصال (`onReady`) وفي فحص كل دقيقتين؛ سقف 30 محاولة و12 ساعة.
  الأخطاء الدائمة تُسجَّل ولا تُعاد. ملف الرسالة لا يُحذف قبل نجاح الإرسال. رسالة «مرة واحدة» فشلت بسبب الاتصال تبقى `pending`.
- التقارير (المتبقي/المبيعات/المطر) **لا** تمرّ بهذه القائمة — تعتمد على دورتها التالية.

## التقارير والـPDF
تُولَّد صفحات HTML عربية RTL (خط Cairo مضمّن من `assets/fonts/`) ثم تُطبع PDF بـpuppeteer مستقل
(`PDF_CHROME_PATH` أو `CHROME_PATH`). تُحفظ في `uploads/reports/` باسم فيه رمز عشوائي، ويُرسَل **رابطها نصّاً**
(`PUBLIC_URL/reports/<ملف>.pdf` — مسار عام قبل middleware المصادقة)، وتُحذف الأقدم من يومين تلقائياً.
(اعتُمد الرابط حين تعطّل إرسال الوسائط؛ بعد رقعة `patch-wwebjs.js` صار الإرسال المباشر ممكناً لكن الرابط بقي.)

## التقاط الأخطاء
`installErrorCapture()` في أول `server.js` يلفّ `console.error` و`unhandledRejection`/`uncaughtException`
ويحفظها في `error_log` (آخر ~1000)، مع تصفية الأخطاء العابرة المتوقعة أثناء التعافي
(`detached Frame`, `Target closed`, `Execution context was destroyed`…). تعرضها صفحة «سجلّ الأخطاء».
