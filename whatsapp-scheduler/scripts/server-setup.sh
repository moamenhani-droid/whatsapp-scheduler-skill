#!/usr/bin/env bash
# تجهيز سيرفر Ubuntu 22.04/24.04 جديد لنظام جدولة واتساب — يُشغَّل على السيرفر كـroot مرة واحدة.
#   sudo bash server-setup.sh
# يثبّت: Node 20، Google Chrome، PM2، nginx، certbot، ufw — ويفعّل linger ويضيف cron إعادة التشغيل اليومية.
# آمن لإعادة التشغيل (idempotent). لا يلمس /var/www/whatsapp إن كان موجوداً.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "✗ شغّله كـroot"; exit 1; }
APP_DIR="${WA_REMOTE_DIR:-/var/www/whatsapp}"
PM2_NAME="${WA_PM2_NAME:-whatsapp-scheduler}"
export DEBIAN_FRONTEND=noninteractive

echo "== حزم النظام =="
apt-get update -y
apt-get install -y curl ca-certificates gnupg build-essential python3 nginx certbot python3-certbot-nginx ufw sqlite3

echo "== Node.js 20 =="
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "== Google Chrome (يستعمله whatsapp-web.js وتوليد PDF) =="
if ! command -v google-chrome-stable >/dev/null; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /etc/apt/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" \
    > /etc/apt/sources.list.d/google-chrome.list
  apt-get update -y && apt-get install -y google-chrome-stable
fi
google-chrome-stable --version

echo "== PM2 =="
command -v pm2 >/dev/null || npm install -g pm2
pm2 startup systemd -u root --hp /root >/dev/null || true

echo "== linger (حرج: بدونه يُقتل Chrome عند إغلاق أي جلسة SSH) =="
loginctl enable-linger root
loginctl show-user root | grep Linger

echo "== إعادة تشغيل يومية 02:00 UTC (= 05:00 بغداد) تمنع تدهور Chrome طويل العمر =="
LINE="0 2 * * * $(command -v pm2) restart $PM2_NAME >> /root/pm2-daily-restart.log 2>&1"
( crontab -l 2>/dev/null | grep -v "pm2 restart $PM2_NAME" ; echo "$LINE" ) | crontab -
crontab -l | grep "pm2 restart"

echo "== الجدار الناري =="
ufw allow OpenSSH >/dev/null; ufw allow 'Nginx Full' >/dev/null; ufw --force enable >/dev/null; ufw status | head -6

mkdir -p "$APP_DIR" /root/backups
echo
echo "✓ السيرفر جاهز. التالي (انظر references/deployment.md):"
echo "  1) انشر الكود إلى $APP_DIR  (scripts/deploy.sh --full من جهازك)"
echo "  2) cd $APP_DIR && npm ci --omit=dev && cp .env.example .env  ثم املأ .env"
echo "  3) pm2 start server.js --name $PM2_NAME && pm2 save"
echo "  4) nginx من assets/templates/nginx-site.conf ثم: certbot --nginx -d <النطاق>"
