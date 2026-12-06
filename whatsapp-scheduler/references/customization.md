# التخصيص لمنشأة أخرى

النظام بُني لمطعم «مندي اليمن» (فرع أربيل، نظام نقاط بيع «سبيدو»). إعدادات سبيدو تُضبط في `.env`؛ أما العلامة
وموقع المطر فمضمّنة في الكود. ابحث عنها بـ
`grep -rn "مندي اليمن\|MANDI AL YEMEN\|شورش" --exclude=package-lock.json --exclude-dir=node_modules .`

### في `.env` (لا تُكتب في الكود)
| المتغيّر | المعنى | يُقرأ في |
|---|---|---|
| `SALES_API_BASE` | عنوان واجهة سبيدو، مثل `http://<host>:3091/api/` — تُشتقّ منه كل نقاط النهاية | `sales-report.js` (ويستعمله `sales-daily.js` عبر `sr.API_BASE`) |
| `SALES_MAIN_ACCOUNT_ID` | `MAIN_ACCOUNT_ID` حساب سبيدو | `sales-report.js`، `sales-daily.js`، `database.js` (`SALES_DEFAULTS`)، `server.js` |
| `SALES_BRANCH` | رمز الفرع (`BRANCH`) | نفس المواضع |
| `SALES_API_USERNAME` / `SALES_API_PASSWORD` | دخول سبيدو (تجديد التوكن تلقائياً) | `sales-report.js` |
| `PUBLIC_URL` | الرابط العام لروابط تقارير PDF (الافتراضي `http://localhost:PORT`) | `sales-report.js`، `sales-daily.js` |

### مضمّنة في الكود — غيّرها يدوياً
| القيمة | المعنى | المواضع |
|---|---|---|
| `مندي اليمن` / `MANDI AL YEMEN` | العلامة في رأس تقارير PDF | `sales-report-pdf.js` (`BRAND` + السطر `MANDI AL YEMEN`)، `sales-daily-pdf.js` (نفسه)، `web/src/App.tsx` (تحت شعار الشريط الجانبي) |
| نقاط شارع شورش (36.2045, 44.0225 + 4 حولها) | موقع رصد المطر | `weather-alert.js` (`POINTS` ونصوص الرسائل و`getStatus().location`)، `web/src/pages/weather.tsx`، `web/src/pages/overview.tsx` |
| `2.3000.1047727819` | إصدار واتساب ويب المثبّت | `whatsapp-client.js` — يُتجاوز بـ `WWEB_VERSION` |
| `Asia/Baghdad` | المنطقة الزمنية | ثابت `TZ` في كل وحدة + `.env` — تغييره يتطلب مراجعة `baghdadDayNumber` في `scheduler.js` (يفترض UTC+3 ثابتاً) |

## منطق خاص بالمطعم
- **تصنيف الأصناف الأساسية** (لحم/دجاج/سمك/ضلع/كتف) في `classifyBase()` داخل `sales-report-pdf.js` — تقرير المتبقي
  يعرض هذه الفئات فقط ويعتمد عليها في الإجماليات واللمحة اليومية. لمنشأة أخرى أعد كتابة الفئات.
- أسماء أصناف المخزن تنتهي بـ«خام» وتُشذَّب عند العرض/التسجيل.
- بلا سبيدو: عطّل التقارير (لا تفعّلها من اللوحة) — بقية النظام (الجدولة، المطر، السجل) يعمل مستقلاً.

## لتعميم موقع تنبيه المطر
حوّل `POINTS` إلى قراءة من `.env` (مثلاً `WEATHER_LAT`/`WEATHER_LON`/`WEATHER_NAME`) وولّد النقاط الأربع حول المركز
بإزاحة ~0.027° (≈3 كم). شبكة نموذج Open-Meteo ≈ 7 كم، فالنقاط الخمس غالباً تقع في خليّتين.
