# النشر والتشغيل

## البيئة المرجعية (الإنتاج)
Ubuntu 24.04 · Node 20 · Google Chrome المستقر (`/usr/bin/google-chrome-stable`) · PM2 (عملية `whatsapp-scheduler`،
تشغيل تلقائي عند الإقلاع) · nginx reverse proxy → `127.0.0.1:3000` · شهادة Let's Encrypt · ufw (OpenSSH + Nginx Full) ·
~4GB RAM تكفي. المشروع في `/var/www/whatsapp` — **ليس مستودع git على السيرفر؛ النشر بأنبوب tar.**

## سيرفر جديد من الصفر
1. `scripts/server-setup.sh` على السيرفر (كـroot): Node 20، Chrome، PM2، nginx، certbot، ufw، **linger**، cron يومي.
2. انسخ الكود: من جهازك `scripts/deploy.sh --full` (أول مرة) أو `scaffold.sh` ثم رفع.
3. على السيرفر: `cd /var/www/whatsapp && npm ci --omit=dev` (`.npmrc` يمنع puppeteer من تنزيل متصفّح).
4. `cp .env.example .env` ثم: `npm run hash "كلمة_مرور_قوية"` → `ADMIN_PASSWORD_HASH`، `npm run secret` → `SESSION_SECRET`،
   `CHROME_PATH=/usr/bin/google-chrome-stable`، `SECURE_COOKIE=true` (بعد HTTPS)، `PUBLIC_URL=https://<النطاق>`،
   وبيانات سبيدو إن وُجدت (`SALES_API_BASE` و`SALES_MAIN_ACCOUNT_ID` و`SALES_BRANCH` و`SALES_API_USERNAME/PASSWORD`).
5. `pm2 start server.js --name whatsapp-scheduler && pm2 save && pm2 startup`.
6. nginx: انسخ `assets/templates/nginx-site.conf` (غيّر النطاق) → `certbot --nginx -d <النطاق>`.
7. افتح اللوحة وامسح QR من هاتف المنشأة.
8. DNS: سجل `A` (و`AAAA` إن وُجد IPv6) يشير لعنوان السيرفر.

## نشر تحديث (الطريقة المعتمدة)
```bash
WA_SSH=whatsapp-vps scripts/deploy.sh server.js whatsapp-client.js public/index.html   # ملفات محدّدة
WA_SSH=whatsapp-vps scripts/deploy.sh --no-restart public/assets/ui public/index.html public/login.html  # واجهة فقط
```
- يرفع بأنبوب `tar` ويطابق **md5 لكل ملف** محلياً وعلى السيرفر، ويرفض الملفات المحظورة.
- **ممنوع رفعها/الكتابة فوقها:** `.env`، `data.db*`، `.wwebjs_auth/`، `.wwebjs_cache/`، `uploads/`، `node_modules/`، `backups/`.
  مفاتيح `.env` الجديدة **تُدمج** يدوياً، لا يُستبدل الملف.
- تغييرات الخلفية تتطلب `pm2 restart` (يفعله السكربت)؛ الملفات الثابتة لا.
- zsh لا يقسّم `$FILES` غير المقتبس — مرّر الملفات كوسائط منفصلة (السكربت يفعل ذلك).
- لا تعتمد على `tar ... 2>/dev/null` الصامت — تحقّق من البصمات دائماً.

## الوصول للسيرفر
بمفتاح SSH مخصّص فقط، مع اختصار في `~/.ssh/config`:
```
Host whatsapp-vps
  HostName <IP>
  User root
  IdentityFile ~/.ssh/whatsapp_vps
```
لا تضع كلمات مرور في السكربتات أو الأوامر أو git. **تنبيه:** كل جلسة SSH تُغلق قد تقتل Chrome إن كان linger معطّلاً.

## ملفات وحالة الإنتاج
| المسار | المحتوى |
|---|---|
| `.env` | الأسرار والإعدادات |
| `data.db`, `data.db-wal`, `data.db-shm` | كل البيانات |
| `.wwebjs_auth/` | جلسة واتساب (حذفها = QR) |
| `.wwebjs_cache/` | لقطات HTML لإصدارات واتساب ويب (يومية) |
| `uploads/` | ملفات الرسائل + `uploads/reports/` (روابط PDF، تُحذف بعد يومين) |
| `/root/pm2-daily-restart.log` | سجل cron إعادة التشغيل |

## نسخ احتياطي وتراجع
- قبل أي تغيير كبير: `tar czf /root/backups/whatsapp-$(date +%F-%H%M).tgz --exclude=node_modules -C /var/www whatsapp`.
- الواجهة القديمة (قبل React): أرجع `public/index.html` و`public/login.html` من النسخة الاحتياطية — أصولها القديمة باقية.

## التحقق بعد النشر
```bash
WA_SSH=whatsapp-vps scripts/health-check.sh
```
يعرض: حالة PM2، Linger، cron، آخر أحداث الاتصال، عدد المحادثات المحمّلة، آخر أخطاء، وحالة التقارير/المطر.
تأكّد من سطر `تم الاتصال بنجاح ✅` ثم `حُمّلت N محادثة و M كروب` بعد إعادة التشغيل (~30 ث إلى 3 دقائق).
