#!/usr/bin/env bash
# ينشئ نسخة عاملة من نظام جدولة واتساب في مجلد جديد، من الكود المحفوظ في assets/app.
#   scripts/scaffold.sh <مجلد_الهدف> [--with-web]
# --with-web  يثبّت حزم مصدر الواجهة web/ أيضاً (لازم فقط إن أردت تعديل الواجهة وإعادة بنائها).
set -euo pipefail
TARGET="${1:-}"; WITH_WEB=0
[ "${2:-}" = "--with-web" ] && WITH_WEB=1
[ -n "$TARGET" ] || { echo "الاستعمال: scaffold.sh <مجلد_الهدف> [--with-web]"; exit 2; }
SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$SKILL_DIR/assets/app"

if [ -e "$TARGET" ] && [ -n "$(ls -A "$TARGET" 2>/dev/null)" ]; then
  echo "✗ $TARGET موجود وغير فارغ — لن أكتب فوقه"; exit 3
fi
mkdir -p "$TARGET"
cp -R "$SRC/." "$TARGET/"
cd "$TARGET"

echo "== تثبيت الحزم (puppeteer لن ينزّل متصفّحاً — .npmrc) =="
npm install
[ "$WITH_WEB" = 1 ] && (cd web && npm install)

echo "== .env =="
cp .env.example .env
SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")"
# ضع السرّ المولَّد في SESSION_SECRET
node -e '
const fs=require("fs");let s=fs.readFileSync(".env","utf8");
s=s.replace(/^SESSION_SECRET=.*$/m,"SESSION_SECRET="+process.argv[1]);fs.writeFileSync(".env",s);' "$SECRET"
CHROME=""
for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" /usr/bin/google-chrome-stable /usr/bin/google-chrome /usr/bin/chromium; do
  [ -x "$c" ] && { CHROME="$c"; break; }
done
if [ -n "$CHROME" ]; then
  node -e '
const fs=require("fs");let s=fs.readFileSync(".env","utf8");
s=s.replace(/^# CHROME_PATH=.*$/m,"CHROME_PATH="+process.argv[1]);fs.writeFileSync(".env",s);' "$CHROME"
  echo "  CHROME_PATH=$CHROME"
else
  echo "  ⚠ لم أجد Chrome — ثبّته واضبط CHROME_PATH في .env"
fi

echo
echo "✓ جاهز في $TARGET. المتبقّي:"
echo "  1) npm run hash \"كلمة_مرور_قوية\"   ← انسخ الناتج إلى ADMIN_PASSWORD_HASH في .env"
echo "  2) اضبط PUBLIC_URL، وبيانات سبيدو (SALES_API_USERNAME/PASSWORD) إن كانت التقارير مطلوبة"
echo "  3) npm start   ← افتح http://localhost:3000 وامسح رمز QR من هاتف واتساب"
echo "  للتخصيص لمنشأة أخرى: references/customization.md"
