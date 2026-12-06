#!/usr/bin/env bash
# نشر ملفات نظام جدولة واتساب إلى السيرفر بأنبوب tar، مع مطابقة md5 لكل ملف ثم إعادة تشغيل رشيقة.
#
# الاستعمال (من جذر مشروع التطبيق):
#   WA_SSH=whatsapp-vps scripts/deploy.sh [--no-restart] <ملف|مجلد> [...]
#   WA_SSH=whatsapp-vps scripts/deploy.sh --full          # كل كود التطبيق (أول نشر أو مزامنة كاملة)
#
# متغيّرات:
#   WA_SSH        هدف SSH (اختصار من ~/.ssh/config أو user@host) — مطلوب. الدخول بمفتاح لا بكلمة مرور.
#   WA_REMOTE_DIR مجلد التطبيق على السيرفر (افتراضي /var/www/whatsapp)
#   WA_PM2_NAME   اسم عملية PM2 (افتراضي whatsapp-scheduler)
#   WA_APP_DIR    جذر التطبيق محلياً (افتراضي المجلد الحالي)
#
# يرفض دائماً: .env  data.db*  .wwebjs_auth  .wwebjs_cache  uploads  node_modules  backups — حالة الإنتاج وجلسة واتساب.
set -euo pipefail

REMOTE_DIR="${WA_REMOTE_DIR:-/var/www/whatsapp}"
PM2_NAME="${WA_PM2_NAME:-whatsapp-scheduler}"
APP_DIR="${WA_APP_DIR:-$PWD}"
RESTART=1
FULL=0
ITEMS=()

for a in "$@"; do
  case "$a" in
    --no-restart) RESTART=0 ;;
    --full) FULL=1 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) ITEMS+=("$a") ;;
  esac
done

[ -n "${WA_SSH:-}" ] || { echo "✗ اضبط WA_SSH (مثال: WA_SSH=whatsapp-vps)"; exit 2; }
cd "$APP_DIR"
[ -f server.js ] && [ -f whatsapp-client.js ] || { echo "✗ $APP_DIR ليس جذر التطبيق (لا server.js)"; exit 2; }

is_forbidden() {
  case "$1" in
    .env|.env.*) [ "$1" = ".env.example" ] && return 1; return 0 ;;
    data.db*|*/data.db*) return 0 ;;
    .wwebjs_auth*|.wwebjs_cache*|uploads|uploads/*|node_modules|node_modules/*|*/node_modules/*|backups|backups/*) return 0 ;;
  esac
  return 1
}

FILES=()
if [ "$FULL" = 1 ]; then
  # كود التطبيق كله — بلا مصدر الواجهة web/ (السيرفر يحتاج ناتجها في public/ فقط) وبلا أدوات التطوير
  while IFS= read -r f; do FILES+=("${f#./}"); done < <(
    find . -type f \
      -not -path './node_modules/*' -not -path './web/*' -not -path './.wwebjs_auth/*' -not -path './.wwebjs_cache/*' \
      -not -path './uploads/*' -not -path './backups/*' -not -path './.git/*' -not -path './.claude/*' \
      -not -name '.env' -not -name 'data.db*' -not -name '.DS_Store' -not -name '._*' -not -name '*.log' \
      -not -name 'ui-preview.js' -not -name 'static-preview.js' | sort)
else
  [ "${#ITEMS[@]}" -gt 0 ] || { echo "✗ حدّد ملفات/مجلدات أو استعمل --full"; exit 2; }
  for it in "${ITEMS[@]}"; do
    it="${it#./}"; it="${it%/}"
    is_forbidden "$it" && { echo "✗ ممنوع نشر «$it» — حالة إنتاج"; exit 3; }
    if [ -d "$it" ]; then
      while IFS= read -r f; do FILES+=("${f#./}"); done < <(find "$it" -type f -not -name '.DS_Store' -not -name '._*' | sort)
    elif [ -f "$it" ]; then FILES+=("$it")
    else echo "✗ غير موجود: $it"; exit 2; fi
  done
fi

for f in "${FILES[@]}"; do is_forbidden "$f" && { echo "✗ ممنوع: $f"; exit 3; }; done
echo "→ ${#FILES[@]} ملف إلى $WA_SSH:$REMOTE_DIR"

# فحص الصياغة لملفات JS الخلفية قبل الرفع
for f in "${FILES[@]}"; do
  case "$f" in public/*|web/*) ;; *.js) node -c "$f" >/dev/null || { echo "✗ خطأ صياغة: $f"; exit 4; } ;; esac
done

md5_local() { if command -v md5sum >/dev/null; then md5sum "$1" | cut -d' ' -f1; else md5 -q "$1"; fi; }
LIST="$(mktemp)"; trap 'rm -f "$LIST"' EXIT
printf '%s\n' "${FILES[@]}" > "$LIST"

# COPYFILE_DISABLE يمنع ملفات ._ وسمات macOS الموسّعة
COPYFILE_DISABLE=1 tar czf - -T "$LIST" | ssh "$WA_SSH" "mkdir -p '$REMOTE_DIR' && cd '$REMOTE_DIR' && tar xzf - --no-same-owner 2>&1 | grep -v 'LIBARCHIVE.xattr' || true"

# مطابقة البصمات ملفاً بملف
REMOTE_SUMS="$(ssh "$WA_SSH" "cd '$REMOTE_DIR' && xargs -d '\n' md5sum" < "$LIST")"
FAIL=0
while IFS= read -r f; do
  l="$(md5_local "$f")"
  r="$(printf '%s\n' "$REMOTE_SUMS" | awk -v p="$f" '{ s=$1; $1=""; sub(/^ +/,""); if ($0==p) print s }')"
  if [ "$l" != "$r" ]; then echo "✗ عدم تطابق: $f (محلي $l / سيرفر ${r:-مفقود})"; FAIL=1; fi
done < "$LIST"
[ "$FAIL" = 0 ] || { echo "✗ النشر لم يكتمل — لم تتم إعادة التشغيل"; exit 5; }
echo "✓ كل البصمات متطابقة"

NEEDS_RESTART=0
for f in "${FILES[@]}"; do case "$f" in public/*) ;; *) NEEDS_RESTART=1 ;; esac; done
if [ "$RESTART" = 1 ] && [ "$NEEDS_RESTART" = 1 ]; then
  echo "→ إعادة تشغيل رشيقة ($PM2_NAME)"
  ssh "$WA_SSH" "pm2 restart '$PM2_NAME' --update-env >/dev/null && sleep 6 && pm2 status '$PM2_NAME' | grep '$PM2_NAME'"
  echo "  تحقّق من الاتصال بعد ~1–3 دقائق: scripts/health-check.sh"
else
  echo "✓ لا حاجة لإعادة التشغيل (ملفات ثابتة أو --no-restart)"
fi
