# 📅 نظام جدولة رسائل واتساب (بتوقيت بغداد)

نظام ويب يرسل رسائل واتساب (نص / صورة / ملف) تلقائياً في وقت محدد بتوقيت العراق،
**من رقمك الشخصي**، مع طبقات حماية متقدمة.

---

## ✨ المميزات
- جدولة رسالة **نصية**، **صورة**، أو **ملف** (PDF، Word، Excel، فيديو…).
- إرسال إلى **رقم شخص** أو **كروب**.
- التوقيت يعتمد على **توقيت بغداد** (UTC+3).
- يصمد بعد إعادة تشغيل السيرفر (يعيد تحميل الرسائل المعلّقة).
- حماية: تسجيل دخول مشفّر، Rate limiting، Helmet، جلسات آمنة.

---

## 🖥️ التشغيل محلياً (للتجربة)

```bash
# 1. ثبّت الحزم
npm install

# 2. جهّز الإعدادات
cp .env.example .env
npm run secret        # انسخ الناتج إلى SESSION_SECRET في .env
npm run hash "d0576e643434e9ccfef2d5bc049ca4bfa8d9707e9b17bd1ee53511e61531a8f7a715010ea008222436ec89c4580dd22f"   # انسخ الناتج إلى ADMIN_PASSWORD_HASH في .env
#    وعدّل ADMIN_USERNAME حسب رغبتك

# 3. شغّل
npm start
```

ثم افتح: <http://127.0.0.1:3000>
أول مرة: امسح رمز QR من الواجهة بهاتفك (واتساب ← الأجهزة المرتبطة ← ربط جهاز).

---

## 🚀 النشر على VPS مع دومين و HTTPS

### 1) تثبيت Node.js و PM2
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pm2
```

### 2) تبعيات Chromium (يحتاجها whatsapp-web.js)
```bash
sudo apt-get install -y \
  ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 libatk1.0-0 \
  libcups2 libdbus-1-3 libdrm2 libgbm1 libgtk-3-0 libnspr4 libnss3 \
  libx11-xcb1 libxcomposite1 libxdamage1 libxrandr2 xdg-utils libxss1
```

### 3) رفع المشروع وتشغيله
```bash
cd /var/www
git clone <رابط_مشروعك> whatsapp   # أو ارفع الملفات يدوياً
cd whatsapp
npm install --omit=dev
cp .env.example .env
npm run secret      # ← SESSION_SECRET
npm run hash "كلمتك"  # ← ADMIN_PASSWORD_HASH
nano .env           # عدّل القيم + اجعل SECURE_COOKIE=true

pm2 start server.js --name whatsapp-scheduler
pm2 save
pm2 startup         # نفّذ الأمر الذي يظهره ليعمل تلقائياً بعد الإقلاع
```

### 4) ربط الدومين عبر nginx (Reverse Proxy)
أنشئ `/etc/nginx/sites-available/whatsapp`:
```nginx
server {
    server_name your-domain.com;
    client_max_body_size 70M;   # للسماح برفع الملفات

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
```bash
sudo ln -s /etc/nginx/sites-available/whatsapp /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

### 5) شهادة HTTPS مجانية (Let's Encrypt)
```bash
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```
بعدها تأكد أن `SECURE_COOKIE=true` في `.env` ثم `pm2 restart whatsapp-scheduler`.

### 6) الجدار الناري
```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```
> المنفذ 3000 يبقى مغلقاً للخارج — التطبيق يستمع على 127.0.0.1 فقط، والوصول عبر nginx/HTTPS.

---

## 🔐 ملاحظات الأمان
- كلمة المرور تُخزّن **مشفّرة (bcrypt)** فقط، لا كنص صريح.
- محاولات الدخول محدودة (7 محاولات / 15 دقيقة) لمنع التخمين.
- الجلسات: `httpOnly` + `sameSite=strict` + `secure` (مع HTTPS).
- ملف `.env` و `.wwebjs_auth/` لا تُرفع لأي مكان عام (موجودة في `.gitignore`).
- استخدم الرقم باعتدال — لا رسائل جماعية مزعجة — لتجنب حظر واتساب.

---

## 🩺 حل المشاكل
- **لا يظهر رمز QR / خطأ "Could not find Chrome":** المتصفح غير مثبّت أو مساره غير صحيح.
  ثبّته بـ `npx puppeteer browsers install chrome`، أو ثبّت Chrome على النظام وحدّد مساره في
  `.env` عبر `CHROME_PATH` (مثلاً `/usr/bin/google-chrome-stable` على لينكس).
- **انقطع الاتصال:** يعيد النظام المحاولة تلقائياً. إن استمر، احذف مجلد `.wwebjs_auth` وأعد المسح.
- **فشل رفع ملف كبير:** ارفع `client_max_body_size` في nginx (الحد الحالي 64MB في التطبيق).

## 🛠️ أوامر مفيدة
```bash
pm2 logs whatsapp-scheduler     # مشاهدة السجلات
pm2 restart whatsapp-scheduler  # إعادة التشغيل
pm2 stop whatsapp-scheduler     # إيقاف
```
