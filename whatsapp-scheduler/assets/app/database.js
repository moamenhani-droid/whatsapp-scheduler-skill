// قاعدة بيانات SQLite — رسائل (مستلمون متعددون، أقسام، أوقات متعددة) + أقسام + قوالب
const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'data.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipients       TEXT,                  -- JSON: [{type,id,label}]
    recipient_type   TEXT, recipient_id TEXT, recipient_label TEXT, -- (قديم/توافق)
    section          TEXT,                  -- اسم القسم (اختياري)
    msg_type         TEXT NOT NULL,
    text             TEXT,
    file_path        TEXT,
    file_name        TEXT,
    schedule_type    TEXT NOT NULL DEFAULT 'once',
    scheduled_utc    TEXT,
    rule_times       TEXT,                  -- JSON: ["HH:MM", ...]
    rule_time        TEXT,                  -- (قديم/توافق)
    rule_dow         INTEGER,
    rule_dom         INTEGER,
    rule_month       INTEGER,                -- شهر الانطلاق (0-11) للتكرار كل ٣/٦ أشهر والسنوي
    rule_interval_days INTEGER,              -- عدد الأيام بين كل إرسالين (تكرار كل N يوم)
    scheduled_display TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'pending',
    last_run         TEXT,
    run_count        INTEGER NOT NULL DEFAULT 0,
    error            TEXT,
    created_at       TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    members TEXT,                          -- JSON: [{type,id,label}]
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  CREATE TABLE IF NOT EXISTS sales_report_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_date TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    hour_label TEXT NOT NULL,
    items_json TEXT NOT NULL,
    totals_json TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sales_snap_date ON sales_report_snapshots(report_date, captured_at);

  CREATE TABLE IF NOT EXISTS sales_out_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_date TEXT NOT NULL,
    item_code TEXT NOT NULL,
    item_name TEXT NOT NULL,
    out_time TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    UNIQUE(report_date, item_code)
  );
  CREATE INDEX IF NOT EXISTS idx_sales_out_date ON sales_out_events(report_date);

  CREATE TABLE IF NOT EXISTS sales_return_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_date TEXT NOT NULL,
    item_code TEXT NOT NULL,
    item_name TEXT NOT NULL,
    return_time TEXT NOT NULL,
    added INTEGER NOT NULL DEFAULT 0,
    captured_at TEXT NOT NULL,
    UNIQUE(report_date, item_code)
  );
  CREATE INDEX IF NOT EXISTS idx_sales_return_date ON sales_return_events(report_date);

  CREATE TABLE IF NOT EXISTS error_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    source TEXT,
    message TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_error_log_id ON error_log(id);

  -- عدّاد الرسائل المُرسلة (لكل يوم بتوقيت بغداد). دائم: لا توجد أي دالة تحذف منه،
  -- والمشغِّلان أدناه يمنعان الحذف أو إنقاص العدد حتى لو حاول كود آخر ذلك.
  CREATE TABLE IF NOT EXISTS send_stats (
    day TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  );
  CREATE TRIGGER IF NOT EXISTS send_stats_no_delete BEFORE DELETE ON send_stats
    BEGIN SELECT RAISE(ABORT, 'send_stats دائم ولا يُحذف'); END;
  CREATE TRIGGER IF NOT EXISTS send_stats_no_decrease BEFORE UPDATE ON send_stats
    WHEN NEW.count < OLD.count OR NEW.day <> OLD.day
    BEGIN SELECT RAISE(ABORT, 'send_stats لا يُنقَص'); END;
`);

// ترقية الجداول القديمة: أضف الأعمدة الناقصة
const cols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
const ensure = (col, ddl) => { if (!cols.includes(col)) db.exec(`ALTER TABLE messages ADD COLUMN ${ddl}`); };
ensure('recipients', 'recipients TEXT');
ensure('section', 'section TEXT');
ensure('rule_times', 'rule_times TEXT');
ensure('schedule_type', "schedule_type TEXT NOT NULL DEFAULT 'once'");
ensure('rule_dow', 'rule_dow INTEGER');
ensure('rule_dom', 'rule_dom INTEGER');
ensure('rule_month', 'rule_month INTEGER');
ensure('rule_interval_days', 'rule_interval_days INTEGER'); // عدد الأيام بين كل إرسالين (تكرار كل N يوم) // شهر الانطلاق (0-11) للتكرار كل ٣/٦ أشهر والسنوي
ensure('exclude_dows', 'exclude_dows TEXT'); // JSON: أيام الأسبوع المستثناة [0-6] للتكرار اليومي
ensure('last_run', 'last_run TEXT');
ensure('run_count', 'run_count INTEGER NOT NULL DEFAULT 0');

// ترقية جدول الأقسام (إضافة عمود الجهات)
const secCols = db.prepare('PRAGMA table_info(sections)').all().map((c) => c.name);
if (!secCols.includes('members')) db.exec('ALTER TABLE sections ADD COLUMN members TEXT');

// تحويل صف خام إلى كائن مفهوم (يفك JSON ويعالج التوافق مع القديم)
function hydrate(row) {
  if (!row) return row;
  let recipients = [];
  try { recipients = row.recipients ? JSON.parse(row.recipients) : []; } catch { recipients = []; }
  if (!recipients.length && row.recipient_id) {
    recipients = [{ type: row.recipient_type, id: row.recipient_id, label: row.recipient_label }];
  }
  let times = [];
  try { times = row.rule_times ? JSON.parse(row.rule_times) : []; } catch { times = []; }
  if (!times.length && row.rule_time) times = [row.rule_time];
  let excludeDows = [];
  try { excludeDows = row.exclude_dows ? JSON.parse(row.exclude_dows) : []; } catch { excludeDows = []; }
  return { ...row, recipients, times, exclude_dows: excludeDows };
}

const stmts = {
  insert: db.prepare(`
    INSERT INTO messages
      (recipients, recipient_type, recipient_id, recipient_label, section, msg_type, text,
       file_path, file_name, schedule_type, scheduled_utc, rule_times, rule_time,
       rule_dow, rule_dom, rule_month, rule_interval_days, exclude_dows, scheduled_display, status, created_at)
    VALUES
      (@recipients, @recipient_type, @recipient_id, @recipient_label, @section, @msg_type, @text,
       @file_path, @file_name, @schedule_type, @scheduled_utc, @rule_times, @rule_time,
       @rule_dow, @rule_dom, @rule_month, @rule_interval_days, @exclude_dows, @scheduled_display, @status, @created_at)
  `),
  update: db.prepare(`
    UPDATE messages SET
      recipients=@recipients, recipient_type=@recipient_type, recipient_id=@recipient_id,
      recipient_label=@recipient_label, section=@section, msg_type=@msg_type, text=@text,
      file_path=@file_path, file_name=@file_name, schedule_type=@schedule_type,
      scheduled_utc=@scheduled_utc, rule_times=@rule_times, rule_time=@rule_time,
      rule_dow=@rule_dow, rule_dom=@rule_dom, rule_month=@rule_month,
      rule_interval_days=@rule_interval_days, exclude_dows=@exclude_dows, scheduled_display=@scheduled_display,
      status=@status, error=NULL, run_count=0, last_run=NULL
    WHERE id=@id
  `),
  getById: db.prepare('SELECT * FROM messages WHERE id = ?'),
  allLive: db.prepare("SELECT * FROM messages WHERE status IN ('pending','active')"),
  recent: db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 200'),
  setStatus: db.prepare('UPDATE messages SET status = ?, error = ? WHERE id = ?'),
  recordRun: db.prepare('UPDATE messages SET last_run = ?, run_count = run_count + 1, error = ? WHERE id = ?'),
  cancel: db.prepare("UPDATE messages SET status = 'cancelled' WHERE id = ? AND status IN ('pending','active')"),
  del: db.prepare('DELETE FROM messages WHERE id = ?'),
  // الأقسام
  secAll: db.prepare('SELECT * FROM sections ORDER BY name'),
  secInsert: db.prepare('INSERT OR IGNORE INTO sections (name, members, created_at) VALUES (?, ?, ?)'),
  secDel: db.prepare('DELETE FROM sections WHERE id = ?'),
  secGet: db.prepare('SELECT * FROM sections WHERE id = ?'),
  secSetMembers: db.prepare('UPDATE sections SET members = ? WHERE id = ?'),
  // القوالب
  tplAll: db.prepare('SELECT * FROM templates ORDER BY id DESC'),
  tplInsert: db.prepare('INSERT INTO templates (name, content, created_at) VALUES (?, ?, ?)'),
  tplUpdate: db.prepare('UPDATE templates SET name = ?, content = ? WHERE id = ?'),
  tplDel: db.prepare('DELETE FROM templates WHERE id = ?'),
  settingGet: db.prepare('SELECT value FROM settings WHERE key = ?'),
  settingSet: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
  snapInsert: db.prepare(`
    INSERT INTO sales_report_snapshots (report_date, captured_at, hour_label, items_json, totals_json)
    VALUES (@report_date, @captured_at, @hour_label, @items_json, @totals_json)
  `),
  snapByDate: db.prepare(`
    SELECT * FROM sales_report_snapshots
    WHERE report_date = ?
    ORDER BY captured_at ASC
  `),
  snapDeleteBefore: db.prepare('DELETE FROM sales_report_snapshots WHERE report_date < ?'),
  outInsert: db.prepare(`
    INSERT OR IGNORE INTO sales_out_events (report_date, item_code, item_name, out_time, captured_at)
    VALUES (@report_date, @item_code, @item_name, @out_time, @captured_at)
  `),
  outByDate: db.prepare('SELECT item_code, item_name, out_time, captured_at FROM sales_out_events WHERE report_date = ? ORDER BY captured_at ASC'),
  outDeleteBefore: db.prepare('DELETE FROM sales_out_events WHERE report_date < ?'),
  returnInsert: db.prepare(`
    INSERT INTO sales_return_events (report_date, item_code, item_name, return_time, added, captured_at)
    VALUES (@report_date, @item_code, @item_name, @return_time, @added, @captured_at)
    ON CONFLICT(report_date, item_code) DO UPDATE SET return_time=@return_time, added=@added, captured_at=@captured_at
  `),
  returnByDate: db.prepare('SELECT item_code, item_name, return_time, added, captured_at FROM sales_return_events WHERE report_date = ? ORDER BY captured_at ASC'),
  returnDeleteBefore: db.prepare('DELETE FROM sales_return_events WHERE report_date < ?'),
  errInsert: db.prepare('INSERT INTO error_log (ts, source, message) VALUES (@ts, @source, @message)'),
  errRecent: db.prepare('SELECT id, ts, source, message FROM error_log ORDER BY id DESC LIMIT ?'),
  errCount: db.prepare('SELECT COUNT(*) AS n FROM error_log'),
  errClear: db.prepare('DELETE FROM error_log'),
  errPrune: db.prepare('DELETE FROM error_log WHERE id <= (SELECT MAX(id) FROM error_log) - ?'),
  sendInc: db.prepare('INSERT INTO send_stats (day, count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1'),
  sendTotals: db.prepare('SELECT COALESCE(SUM(count), 0) AS total, MIN(day) AS since FROM send_stats'),
  sendDay: db.prepare('SELECT count FROM send_stats WHERE day = ?'),
};

// تاريخ اليوم بتوقيت بغداد بصيغة YYYY-MM-DD
const baghdadDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());

const SALES_DEFAULTS = {
  enabled: false,
  recipient: null,
  config: {
    mainAccountId: (process.env.SALES_MAIN_ACCOUNT_ID || ''),
    branch: (process.env.SALES_BRANCH || ''),
    limit: 1000,
    page: 1,
    startHour: 12,        // ساعة بدء الإرسال (0-23 بتوقيت بغداد)
    endHour: 23,          // ساعة آخر إرسال
    intervalHours: 1,     // فاصل التكرار — الساعات
    intervalMinutes: 0,   // فاصل التكرار — الدقائق (الإجمالي = ساعات×60 + دقائق)
  },
  lastRun: null,
  lastError: null,
  runCount: 0,
};

const SALES_DAILY_DEFAULTS = {
  enabled: false,
  recipients: [],
  config: { startHour: 23, startMinute: 58, endHour: 23, intervalHours: 24, intervalMinutes: 0 },
};

function getSetting(key, fallback = null) {
  const row = stmts.settingGet.get(key);
  if (!row?.value) return fallback;
  try { return JSON.parse(row.value); } catch { return row.value; }
}

function setSetting(key, value) {
  stmts.settingSet.run(key, typeof value === 'string' ? value : JSON.stringify(value));
}

function parseSnapRow(row) {
  if (!row) return null;
  let items = {};
  let totals = null;
  try { items = JSON.parse(row.items_json); } catch { items = {}; }
  try { totals = row.totals_json ? JSON.parse(row.totals_json) : null; } catch { totals = null; }
  return {
    id: row.id,
    report_date: row.report_date,
    captured_at: row.captured_at,
    hour_label: row.hour_label,
    items,
    totals,
  };
}

// يبني حقول الصف من بيانات منطقية
function buildRow(data) {
  const recipients = data.recipients || [];
  const first = recipients[0] || {};
  return {
    recipients: JSON.stringify(recipients),
    recipient_type: first.type || 'contact',         // توافق NOT NULL القديم
    recipient_id: first.id || '',
    recipient_label: recipients.map((r) => r.label).join('، ') || '',
    section: data.section || null,
    msg_type: data.msg_type,
    text: data.text ?? null,
    file_path: data.file_path ?? null,
    file_name: data.file_name ?? null,
    schedule_type: data.schedule_type || 'once',
    scheduled_utc: data.scheduled_utc ?? '',
    rule_times: JSON.stringify(data.times || []),
    rule_time: (data.times && data.times[0]) || null,
    rule_dow: data.rule_dow ?? null,
    rule_dom: data.rule_dom ?? null,
    rule_month: data.rule_month ?? null,
    rule_interval_days: data.rule_interval_days ?? null,
    exclude_dows: JSON.stringify(Array.isArray(data.exclude_dows) ? data.exclude_dows : []),
    scheduled_display: data.scheduled_display,
    status: data.status || 'pending',
  };
}

module.exports = {
  addMessage(data) {
    const row = buildRow(data);
    const info = stmts.insert.run({ ...row, created_at: data.created_at || new Date().toISOString() });
    return hydrate(stmts.getById.get(info.lastInsertRowid));
  },
  updateMessage(id, data) {
    const row = buildRow(data);
    stmts.update.run({ ...row, id });
    return hydrate(stmts.getById.get(id));
  },
  getMessage(id) { return hydrate(stmts.getById.get(id)); },
  getLive() { return stmts.allLive.all().map(hydrate); },
  getRecent() { return stmts.recent.all().map(hydrate); },
  setStatus(id, status, error = null) { stmts.setStatus.run(status, error, id); },
  recordRun(id, error = null) { stmts.recordRun.run(new Date().toISOString(), error, id); },
  cancelMessage(id) { return stmts.cancel.run(id).changes > 0; },
  deleteMessage(id) { return stmts.del.run(id).changes > 0; },
  // الأقسام (مع جهاتها)
  getSections() {
    return stmts.secAll.all().map((s) => {
      let members = [];
      try { members = s.members ? JSON.parse(s.members) : []; } catch { members = []; }
      return { id: s.id, name: s.name, members };
    });
  },
  addSection(name) { stmts.secInsert.run(name, '[]', new Date().toISOString()); return this.getSections(); },
  setSectionMembers(id, members) { stmts.secSetMembers.run(JSON.stringify(members || []), id); return this.getSections(); },
  deleteSection(id) { return stmts.secDel.run(id).changes > 0; },
  // القوالب
  getTemplates() { return stmts.tplAll.all(); },
  addTemplate(name, content) { const i = stmts.tplInsert.run(name, content, new Date().toISOString()); return { id: i.lastInsertRowid, name, content }; },
  updateTemplate(id, name, content) {
    if (!stmts.tplUpdate.run(name, content, id).changes) return null;
    return { id, name, content };
  },
  deleteTemplate(id) { return stmts.tplDel.run(id).changes > 0; },
  // سجلّ الأخطاء
  logError(source, message) {
    try {
      const msg = String(message ?? '').slice(0, 2000);
      if (!msg.trim()) return;
      stmts.errInsert.run({ ts: new Date().toISOString(), source: String(source || 'system').slice(0, 60), message: msg });
      stmts.errPrune.run(1000); // أبقِ آخر ~1000 سجل فقط
    } catch (e) { /* لا نُسقط شيئاً بسبب فشل التسجيل */ }
  },
  // إعدادات عامة (تستعملها قائمة إعادة الإرسال التلقائية)
  getSetting,
  setSetting,
  // عدّاد الرسائل المُرسلة — يُستدعى مرة لكل رسالة وصلت فعلاً لمستلم واحد
  recordSend() { stmts.sendInc.run(baghdadDay()); },
  getSendStats() {
    const t = stmts.sendTotals.get();
    return { total: t.total, since: t.since || null, today: stmts.sendDay.get(baghdadDay())?.count || 0 };
  },
  getErrorLogs(limit = 300) { return stmts.errRecent.all(Math.min(Number(limit) || 300, 1000)); },
  getErrorCount() { return stmts.errCount.get().n; },
  clearErrorLogs() { return stmts.errClear.run().changes; },
  getSalesReportSettings() {
    const enabled = getSetting('sales_report_enabled', SALES_DEFAULTS.enabled);
    const legacyRecipient = getSetting('sales_report_recipient', null);
    let recipients = getSetting('sales_report_recipients', null);
    if (!Array.isArray(recipients) || !recipients.length) {
      recipients = legacyRecipient ? [legacyRecipient] : []; // ترحيل من المستلم المفرد القديم
    }
    const config = getSetting('sales_report_config', SALES_DEFAULTS.config);
    return {
      enabled: !!enabled,
      recipient: recipients[0] || null, // توافق خلفي
      recipients,
      config: { ...SALES_DEFAULTS.config, ...(config || {}) },
      lastRun: getSetting('sales_report_last_run', null),
      lastError: getSetting('sales_report_last_error', null),
      runCount: Number(getSetting('sales_report_run_count', 0)) || 0,
    };
  },
  setSalesReportSettings({ enabled, recipient, recipients, config }) {
    if (enabled != null) setSetting('sales_report_enabled', !!enabled);
    if (recipients !== undefined) {
      const list = Array.isArray(recipients) ? recipients : [];
      setSetting('sales_report_recipients', list);
      setSetting('sales_report_recipient', list[0] || null); // توافق
    } else if (recipient !== undefined) {
      setSetting('sales_report_recipient', recipient);
      setSetting('sales_report_recipients', recipient ? [recipient] : []);
    }
    if (config) setSetting('sales_report_config', { ...SALES_DEFAULTS.config, ...config });
  },
  recordSalesReportRun(error = null) {
    setSetting('sales_report_last_run', new Date().toISOString());
    setSetting('sales_report_last_error', error);
    if (!error) {
      const n = Number(getSetting('sales_report_run_count', 0)) || 0;
      setSetting('sales_report_run_count', n + 1);
    }
  },
  // ---- تقرير المبيعات اليومي الشامل (مستقل) ----
  getSalesDailySettings() {
    const enabled = getSetting('sales_daily_enabled', SALES_DAILY_DEFAULTS.enabled);
    let recipients = getSetting('sales_daily_recipients', null);
    if (!Array.isArray(recipients)) recipients = [];
    const config = getSetting('sales_daily_config', SALES_DAILY_DEFAULTS.config);
    return {
      enabled: !!enabled,
      recipients,
      config: { ...SALES_DAILY_DEFAULTS.config, ...(config || {}) },
      lastRun: getSetting('sales_daily_last_run', null),
      lastError: getSetting('sales_daily_last_error', null),
      runCount: Number(getSetting('sales_daily_run_count', 0)) || 0,
    };
  },
  setSalesDailySettings({ enabled, recipients, config }) {
    if (enabled != null) setSetting('sales_daily_enabled', !!enabled);
    if (recipients !== undefined) setSetting('sales_daily_recipients', Array.isArray(recipients) ? recipients : []);
    if (config) setSetting('sales_daily_config', { ...SALES_DAILY_DEFAULTS.config, ...config });
  },
  recordSalesDailyRun(error = null) {
    setSetting('sales_daily_last_run', new Date().toISOString());
    setSetting('sales_daily_last_error', error);
    if (!error) {
      const n = Number(getSetting('sales_daily_run_count', 0)) || 0;
      setSetting('sales_daily_run_count', n + 1);
    }
  },
  insertSalesSnapshot({ report_date, captured_at, hour_label, items, totals }) {
    stmts.snapInsert.run({
      report_date,
      captured_at,
      hour_label,
      items_json: JSON.stringify(items || {}),
      totals_json: totals ? JSON.stringify(totals) : null,
    });
  },
  getSalesSnapshotsByDate(reportDate) {
    return stmts.snapByDate.all(reportDate).map(parseSnapRow);
  },
  deleteSalesSnapshotsBeforeDate(reportDate) {
    return stmts.snapDeleteBefore.run(reportDate).changes;
  },
  // أحداث النفاد: تُسجَّل مرة واحدة لكل صنف في اليوم (أول وقت رُصد فيه = 0) وتبقى ثابتة
  recordOutEvent({ report_date, item_code, item_name, out_time }) {
    stmts.outInsert.run({ report_date, item_code, item_name, out_time, captured_at: new Date().toISOString() });
  },
  getOutEventsByDate(reportDate) {
    return stmts.outByDate.all(reportDate);
  },
  deleteOutEventsBeforeDate(reportDate) {
    return stmts.outDeleteBefore.run(reportDate).changes;
  },
  recordReturnEvent({ report_date, item_code, item_name, return_time, added }) {
    stmts.returnInsert.run({ report_date, item_code, item_name, return_time, added: Number(added || 0), captured_at: new Date().toISOString() });
  },
  getReturnEventsByDate(reportDate) {
    return stmts.returnByDate.all(reportDate);
  },
  deleteReturnEventsBeforeDate(reportDate) {
    return stmts.returnDeleteBefore.run(reportDate).changes;
  },
};
