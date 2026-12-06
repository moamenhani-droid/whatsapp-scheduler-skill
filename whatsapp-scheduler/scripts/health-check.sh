#!/usr/bin/env bash
# فحص صحة نظام جدولة واتساب على السيرفر — قراءة فقط، لا يغيّر شيئاً ولا يعيد التشغيل.
#   WA_SSH=whatsapp-vps scripts/health-check.sh
set -euo pipefail
[ -n "${WA_SSH:-}" ] || { echo "✗ اضبط WA_SSH"; exit 2; }
REMOTE_DIR="${WA_REMOTE_DIR:-/var/www/whatsapp}"
PM2_NAME="${WA_PM2_NAME:-whatsapp-scheduler}"

ssh "$WA_SSH" REMOTE_DIR="$REMOTE_DIR" PM2_NAME="$PM2_NAME" 'bash -s' <<'EOF'
cd "$REMOTE_DIR" || exit 1
OUT="$HOME/.pm2/logs/${PM2_NAME}-out.log"; ERR="$HOME/.pm2/logs/${PM2_NAME}-error.log"
echo "== الوقت (UTC؛ بغداد = +3) =="; date -u
echo; echo "== PM2 =="; pm2 status "$PM2_NAME" | grep "$PM2_NAME" || echo "✗ العملية غير موجودة"
echo; echo "== Linger (يجب yes — وإلا يُقتل Chrome بعد إغلاق SSH) =="; loginctl show-user root 2>/dev/null | grep Linger || echo "؟"
echo; echo "== cron إعادة التشغيل اليومية =="; crontab -l 2>/dev/null | grep "pm2 restart" || echo "✗ غير موجود"
echo; echo "== آخر أحداث واتساب =="; grep -E "تم الاتصال|انقطع|LOGOUT|امسح رمز|تعافٍ|حُمّلت" "$OUT" 2>/dev/null | tail -6
echo; echo "== آخر إرسال ناجح / تقارير =="; grep -E "تم الإرسال إلى|أُرسل رابط|\[طقس\] أُرسل" "$OUT" 2>/dev/null | tail -3
echo; echo "== آخر أخطاء =="; tail -5 "$ERR" 2>/dev/null | cut -c1-220
echo; echo "== حالة الميزات (من data.db) =="
node -e '
const db = require("./database");
const s = db.getSalesReportSettings(), d = db.getSalesDailySettings();
const w = { enabled: !!db.getSetting("weather_alert_enabled", false), n: (db.getSetting("weather_alert_recipients", []) || []).length };
console.log("تقرير المتبقي:", s.enabled ? "مفعّل" : "معطّل", "| مستلمون:", s.recipients.length, "| آخر خطأ:", s.lastError || "—");
console.log("تقرير المبيعات:", d.enabled ? "مفعّل" : "معطّل", "| مستلمون:", d.recipients.length, "| آخر خطأ:", d.lastError || "—");
console.log("تنبيه المطر:", w.enabled ? "مفعّل" : "معطّل", "| مستلمون:", w.n);
console.log("إعادات إرسال معلّقة:", (db.getSetting("pending_retries", []) || []).length);
' 2>&1 | head -8
echo; echo "== المساحة/الذاكرة =="; df -h "$REMOTE_DIR" | tail -1; free -m | sed -n '2p'
EOF
