# مسارات API

كل مسارات `/api/*` (عدا `/api/login`) تتطلب جلسة مصادقة. كل طلب **مُغيِّر** (POST/PUT) يجب أن يحمل
الترويسة `X-Requested-With` (أي قيمة؛ الواجهة ترسل `fetch`) وإلا يُرفض (حماية CSRF — `requireXhr`).
الطلبات بلا جلسة تعيد `401 {"error":"يجب تسجيل الدخول"}`. الأخطاء بصيغة `{ "error": "<رسالة عربية>" }`.

## عام
| المسار | الوظيفة |
|---|---|
| `GET /login`، `POST /api/login` `{username,password}`، `POST /api/logout` | الدخول/الخروج |
| `GET /` | اللوحة (`public/index.html`، محمي) |
| `GET /assets/*` | أصول ثابتة عامة |
| `GET /reports/<ملف>.pdf` | **عام بلا مصادقة** — روابط التقارير المرسلة عبر واتساب (الاسم فيه رمز عشوائي) |
| `GET /api/status` | `{state, qr}` — حالة واتساب ورمز QR (data URL) |
| `GET /api/stats` | عدّاد الرسائل المرسلة لكل يوم (`send_stats`) |
| `GET /api/logs?limit=300`، `POST /api/logs/clear` | سجلّ الأخطاء |

## واتساب
| `GET /api/chats` | `{contacts:[{id,name,unread,ts}], groups:[...]}` من الذاكرة |
|---|---|
| `POST /api/chats/refresh` | إعادة قراءة المحادثات من الصفحة |
| `POST /api/wa/logout` | إلغاء ربط الجهاز (يتطلب QR جديداً) |
| `POST /api/wa/reset` | إعادة تشغيل العميل نظيفاً |

## الرسائل (multipart/form-data — حقل الملف `file`)
| `GET /api/messages` | آخر 200 رسالة |
|---|---|
| `POST /api/schedule` | إنشاء |
| `PUT /api/messages/:id` | تعديل (يلغي الجدولة القديمة ويعيدها) |
| `POST /api/cancel/:id`، `POST /api/delete/:id` | إلغاء / حذف نهائي |

حقول النموذج: `recipients` (JSON `[{type:'contact'|'group'|'number', id, label}]`) · `section` ·
`msgType` (`text|image|file`) · `text` · `scheduleType` (`now|once|daily|every_n_days|weekly|monthly|quarterly|semiannual|yearly`) ·
`scheduledAt` (لـ`once`، بتوقيت بغداد، مستقبلي ≥ 30 ث) · `times` (JSON `["HH:MM",...]`) · `dow` (0–6) · `dom` (1–31) ·
`intervalDays` (1–365) · `excludeDows` (JSON) · `firstSendAt` (للأنواع المرتبطة بتاريخ أول إرسال).
المعرّفات المقبولة من القائمة تنتهي بـ `@c.us|@g.us|@lid|@newsletter`.

## الأقسام والقوالب
`GET/POST /api/sections` `{name}` · `POST /api/sections/:id/delete` · `POST /api/sections/:id/members` `{members:[...]}` ·
`GET/POST /api/templates` `{name,content}` · `POST /api/templates/:id/update` · `POST /api/templates/:id/delete`

## التقارير (JSON)
نمط موحّد لكل ميزة: `GET` الحالة · `POST /start` `{recipients, config}` (يحفظ ويفعّل) · `POST /stop` · `POST /preview`
(يعيد `{html}`) · `POST /test` `{recipients}` (إرسال فوري).

| الميزة | البادئة | `config` |
|---|---|---|
| تقرير المتبقي | `/api/sales-report` | `startHour, endHour, intervalHours, intervalMinutes` (+ `mainAccountId, branch`) |
| تقرير المبيعات اليومي | `/api/sales-daily` | `startHour, startMinute, endHour, intervalHours, intervalMinutes` |
| تنبيه المطر | `/api/weather-alert` (+ `POST /check` قراءة فورية بلا إرسال) | `levels{light,moderate,heavy}, intervalMin (5/10/15/30), repeatMin (0/30/60/120/180), notifyStop` |
| البحث الإحصائي | `POST /api/sales-search` `{fromDate,toDate}` (`YYYY-MM-DD` أو `YYYY/MM/DD`) | — يعيد `{result:{items,itemCount,totalQty,totalValue,orders}}` |
