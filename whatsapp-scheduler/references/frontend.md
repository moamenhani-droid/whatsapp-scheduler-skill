# الواجهة (React)

المصدر في `web/` — Vite + React 19 + TypeScript + Tailwind v4 + shadcn/ui (نمط radix-nova، RTL) + عناصر Magic UI،
خط IBM Plex Sans Arabic محلي، وضع فاتح فقط. لا تحتاج تعديل `server.js` عند تغيير الواجهة: هي ملفات ثابتة.

## البناء
```bash
cd web && npm install
rm -rf ../public/assets/ui          # emptyOutDir معطّل عمداً — احذف الناتج القديم يدوياً
npx tsc -b && npx vite build        # يكتب ../public/index.html و ../public/login.html و ../public/assets/ui/*
```
`public/assets/app.js|style.css|login.js` هي الواجهة القديمة (قبل React) — باقية للتراجع فقط، غير مستخدمة.

## المعاينة بلا واتساب
`node scripts/ui-preview.js` (منفذ 4601) يخدم `public/` مع **API وهمي** لكل الصفحات ويرسل نفس CSP الإنتاج؛
`/__state/qr` و`/__state/ready` لتبديل حالة واتساب. للتطوير الحيّ: `cd web && npx vite` (منفذ 4602، يمرّر `/api` إلى 4601).
**لا تُرفع `ui-preview.js` إلى السيرفر.** افحص على عرض 1440 و375، وتأكّد من خلوّ الكونسول من `securitypolicyviolation`.

## النشر
ارفع `public/assets/ui` أولاً ثم `public/index.html` و`public/login.html` (ملفات ثابتة — لا حاجة لإعادة تشغيل PM2)،
وطابق md5. المستخدم قد يحتاج تحديثاً قسرياً للمتصفّح.

## محاذير تتكرّر مع أي تعديل
- CSP الإنتاج `font-src 'self'`/`img-src 'self' data:` تحجب الخطوط المضمّنة → `assetsInlineLimit: 0` في `vite.config.ts` **إلزامي**.
- كل جلب بيانات خارجية من الخادم لا من المتصفّح (`connect-src 'self'`).
- في RTL يجب أن يأتي `<AppSidebar>` **قبل** `<SidebarInset>` في DOM وإلا غطّى الشريط المحتوى.
- أي `grid` بلا `grid-cols-1` أساسي يسبب تجاوزاً أفقياً على الجوال مع نصوص `truncate`.
- `TooltipTrigger asChild` يستبدل `data-slot` للزر — قواعد CSS تستهدف `button[data-variant]` أيضاً.
- حركات الواجهة: `components/glide.tsx` (مؤشر نشط منزلق + ظل هوفر **أخضر**) وCSS غير مطبَّق بطبقات في آخر `index.css`.
  لا تضع `GlideLayer` ابناً مباشراً لحاوية تعتمد على `first:`/`last:` (مثل ToggleGroup).
- Radix Select يدعم حركة الإغلاق عبر `data-state=closed` — لا تنسخ القائمة يدوياً (وميض).
- Radix `TabsContent` يبقى مركّباً ويبدّل `data-state` فقط — حركة التقليب في `tabs.tsx` تراقبه بـMutationObserver.
- انتقال الصفحات في `App.tsx` بـsetTimeout + CSS `[data-page]` لا بـAnimatePresence (يعلق على opacity 0 في تبويب مخفي).
- `NumberTicker` بمدة ثابتة 0.7 ث.
- التنقّل بالـhash (`routes.ts`) — روابط قابلة للمشاركة وزر الرجوع يعمل.
