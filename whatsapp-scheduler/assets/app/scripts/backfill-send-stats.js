// يُشغَّل مرة واحدة على الخادم: يملأ عدّاد الرسائل المُرسلة (send_stats) من سجل PM2 التاريخي.
//   node scripts/backfill-send-stats.js <مسار السجل> <وقت القطع UTC مثل 2026-11-13T22:15:03> [مسار data.db]
// يعدّ فقط الأسطر الأقدم من وقت القطع (ما بعده يعدّه التطبيق نفسه مباشرة)، ويرفض التشغيل مرتين.
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const Database = require('better-sqlite3');

const [logPath, cutoff, dbPath = path.join(__dirname, '..', 'data.db')] = process.argv.slice(2);
if (!logPath || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(cutoff || '')) {
  console.error('الاستعمال: node backfill-send-stats.js <log> <YYYY-MM-DDTHH:MM:SS UTC> [data.db]'); process.exit(2);
}
const WA_A = '[واتساب] تم الإرسال إلى';
const WA_B = '[واتساب] أُرسلت الرسالة إلى';
// يوم بغداد (UTC+3) لطابع زمني UTC من السجل
const baghdadDay = (ts) => new Date(Date.parse(ts + 'Z') + 3 * 3600 * 1000).toISOString().slice(0, 10);

(async () => {
  const db = new Database(dbPath, { fileMustExist: true });
  db.pragma('busy_timeout = 8000');
  if (db.prepare("SELECT 1 FROM settings WHERE key = 'send_stats_backfill'").get()) {
    console.log('سبق تنفيذ التعبئة — لا شيء يُفعل.'); return;
  }
  const perDay = new Map();
  const add = (ts, n) => { const d = baghdadDay(ts); perDay.set(d, (perDay.get(d) || 0) + n); };
  let waLevel = 0, preLevel = 0, firstWa = null, firstTs = null;
  const rl = readline.createInterface({ input: fs.createReadStream(logPath, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d: /.test(line)) continue;
    const ts = line.slice(0, 19);
    if (ts >= cutoff) continue;
    if (!firstTs) firstTs = ts;
    const body = line.slice(21);
    if (body.includes(WA_A) || body.includes(WA_B)) { if (!firstWa) firstWa = ts; waLevel++; add(ts, 1); continue; }
    if (firstWa) continue;
    // قبل وجود سطر واتساب لكل إرسال: نعتمد أسطر الجدولة الناجحة بالكامل فقط (تقدير متحفّظ)
    if (body.includes('[جدولة] أُرسلت')) { preLevel++; add(ts, 1); continue; }
    const m = body.match(/\[جدولة\] رسالة متكررة #\d+ → (\d+) مستلم\s*$/);
    if (m) { preLevel += Number(m[1]); add(ts, Number(m[1])); }
  }
  const total = waLevel + preLevel;
  const upsert = db.prepare('INSERT INTO send_stats (day, count) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET count = count + excluded.count');
  const meta = { at: new Date().toISOString(), cutoff, logFrom: firstTs, firstWaLine: firstWa, waLevel, preLevel, total, days: perDay.size };
  db.transaction(() => {
    for (const [day, n] of perDay) upsert.run(day, n);
    db.prepare("INSERT INTO settings (key, value) VALUES ('send_stats_backfill', ?)").run(JSON.stringify(meta));
  })();
  console.log('تمت التعبئة:', JSON.stringify(meta));
  console.log('الإجمالي الآن:', JSON.stringify(db.prepare('SELECT COALESCE(SUM(count),0) total, MIN(day) since, COUNT(*) days FROM send_stats').get()));
})().catch((e) => { console.error('فشل:', e.message); process.exit(1); });
