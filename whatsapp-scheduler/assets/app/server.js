require('dotenv').config();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const multer = require('multer');

const db = require('./database');
const wa = require('./whatsapp-client');
const scheduler = require('./scheduler');
const salesReport = require('./sales-report');
const salesDaily = require('./sales-daily');
const weatherAlert = require('./weather-alert');

// ---------- التقاط مركزي لكل الأخطاء إلى سجلّ قاعدة البيانات ----------
// نلتقط console.error (قناة الأخطاء القياسية التي تستخدمها كل الوحدات) وأخطاء
// العملية غير الملتقَطة، ونحفظها في جدول error_log لعرضها في صفحة السجل.
(function installErrorCapture() {
  // أخطاء متصفّح مؤقتة متوقّعة أثناء إعادة الاتصال/التعافي — يتعافى منها النظام
  // تلقائياً، فلا نُدرجها في سجلّ الأخطاء (تبقى في سجلّ PM2 للتشخيص العميق).
  const TRANSIENT = /detached Frame|Execution context was destroyed|Target closed|Session closed|Protocol error|Most likely the page has been closed|Cannot find context with specified id|Requesting main frame too early|Navigation failed because browser has disconnected/i;
  const capture = (source, msg) => {
    try {
      if (!msg || TRANSIENT.test(msg)) return; // تجاهل الضجيج المؤقت
      db.logError(source, msg);
    } catch (e) { /* تجاهل */ }
  };
  const origError = console.error.bind(console);
  console.error = (...args) => {
    origError(...args);
    const msg = args
      .map((a) => (a instanceof Error ? (a.stack || a.message) : typeof a === 'object' ? JSON.stringify(a) : String(a)))
      .join(' ');
    capture('console', msg);
  };
  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? (reason.stack || reason.message) : String(reason);
    origError('[unhandledRejection]', msg);
    capture('unhandledRejection', msg);
  });
  process.on('uncaughtException', (err) => {
    origError('[uncaughtException]', err);
    capture('uncaughtException', err.stack || err.message);
  });
})();

// ---------- التحقق من الإعدادات ----------
const {
  ADMIN_USERNAME,
  ADMIN_PASSWORD_HASH,
  SESSION_SECRET,
  PORT = 3000,
  SECURE_COOKIE = 'false',
} = process.env;

if (!ADMIN_USERNAME || !ADMIN_PASSWORD_HASH || !SESSION_SECRET) {
  console.error('\n  ✗ إعدادات ناقصة في ملف .env');
  console.error('    تأكد من ضبط: ADMIN_USERNAME, ADMIN_PASSWORD_HASH, SESSION_SECRET');
  console.error('    استخدم:  npm run hash "كلمتك"   و   npm run secret\n');
  process.exit(1);
}

const UPLOAD_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.set('trust proxy', 1); // خلف nginx

// ---------- طبقات الحماية ----------
// في وضع HTTP (قبل تفعيل HTTPS) نعطّل ترقية الطلبات و HSTS حتى تُحمّل الأصول بشكل صحيح
const httpsMode = SECURE_COOKIE === 'true';
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        // أزل ترقية HTTPS الإجبارية إلا في وضع HTTPS
        ...(httpsMode ? {} : { upgradeInsecureRequests: null }),
      },
    },
    hsts: httpsMode, // لا ترسل HSTS على HTTP
    crossOriginEmbedderPolicy: false,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));

app.use(
  session({
    name: 'wa.sid',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'strict',
      secure: SECURE_COOKIE === 'true',
      maxAge: 1000 * 60 * 60 * 8, // 8 ساعات
    },
  })
);

// حد لمحاولات تسجيل الدخول (ضد التخمين)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 7,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'محاولات كثيرة جداً. حاول بعد 15 دقيقة.' },
});

// حد عام لطلبات الـ API
const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 120 });

// ---------- المصادقة ----------
function requireAuth(req, res, next) {
  if (req.session && req.session.authed) return next();
  // originalUrl يحتفظ بالمسار الكامل حتى بعد mount على /api
  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({ error: 'يجب تسجيل الدخول' });
  }
  return res.redirect('/login');
}

// حماية ضد CSRF: نطلب ترويسة مخصّصة لطلبات التغيير (مع sameSite=strict)
function requireXhr(req, res, next) {
  if (req.get('X-Requested-With') !== 'fetch') {
    return res.status(403).json({ error: 'طلب مرفوض' });
  }
  next();
}

// ---------- رفع الملفات ----------
const ALLOWED = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf', 'application/zip', 'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'audio/mpeg', 'audio/ogg', 'video/mp4',
]);

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const safe = crypto.randomBytes(12).toString('hex');
    cb(null, safe + path.extname(file.originalname).toLowerCase().slice(0, 10));
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 64 * 1024 * 1024 }, // 64MB
  fileFilter: (req, file, cb) => {
    if (ALLOWED.has(file.mimetype)) return cb(null, true);
    cb(new Error('نوع الملف غير مسموح'));
  },
});

// ---------- أدوات ----------
// تحويل وقت بغداد (UTC+3 ثابت) إلى UTC
function baghdadToUtc(localStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/.exec(String(localStr).trim());
  if (!m) return null;
  const [, y, mo, d, hh, mm] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, hh - 3, mm, 0));
}

const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS_AR = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
// أنواع التكرار وعدد الأشهر بين كل إرسالين (للأنواع المبنية على الأشهر)
const RECURRING_TYPES = ['daily', 'every_n_days', 'weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'];
// الأنواع التي تحتاج تاريخ أول إرسال
const DATE_ANCHORED = ['every_n_days', 'quarterly', 'semiannual', 'yearly'];
const MONTH_STEP = { quarterly: 3, semiannual: 6, yearly: 12 };

// أسماء أشهر الإرسال انطلاقاً من شهر أول إرسال
function monthsFor(type, startMonth) {
  const step = MONTH_STEP[type];
  if (!step) return [];
  const out = [];
  for (let m = 0; m < 12; m += step) out.push((Number(startMonth) + m) % 12);
  return out.sort((a, b) => a - b);
}

// التحقق من صيغة الوقت "HH:MM"
function validTime(t) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));
}

// بناء وصف عربي مقروء للموعد (يدعم أوقاتاً متعددة)
function describeSchedule(type, { scheduledAt, times, dow, dom, month, firstSendAt, intervalDays, excludeDows }) {
  const t = (times || []).join('، ');
  const excl = (excludeDows || []).length
    ? ` (عدا ${excludeDows.map((d) => WEEKDAYS_AR[d]).join('، ')})`
    : '';
  switch (type) {
    case 'now': return 'الآن';
    case 'once': return `مرة واحدة • ${scheduledAt} (بغداد)`;
    case 'daily': return `يومياً${excl} • ${t} (بغداد)`;
    case 'every_n_days':
      return Number(intervalDays) === 1
        ? `يومياً • ${t} • أول إرسال ${firstSendAt} (بغداد)`
        : `كل ${intervalDays} يوم • ${t} • أول إرسال ${firstSendAt} (بغداد)`;
    case 'weekly': return `كل ${WEEKDAYS_AR[dow]} • ${t} (بغداد)`;
    case 'monthly': return `شهرياً يوم ${dom} • ${t} (بغداد)`;
    case 'quarterly':
      return `كل ٣ أشهر (${monthsFor(type, month).map((m) => MONTHS_AR[m]).join('، ')}) يوم ${dom} • ${t} • أول إرسال ${firstSendAt} (بغداد)`;
    case 'semiannual':
      return `كل ٦ أشهر (${monthsFor(type, month).map((m) => MONTHS_AR[m]).join('، ')}) يوم ${dom} • ${t} • أول إرسال ${firstSendAt} (بغداد)`;
    case 'yearly':
      return `سنوياً • ${dom} ${MONTHS_AR[Number(month) || 0]} • ${t} • أول إرسال ${firstSendAt} (بغداد)`;
    default: return '';
  }
}

// يبني بيانات الجدولة والمستلمين من طلب (مشترك بين الإنشاء والتعديل)
function buildScheduleData(body) {
  const { recipients: recipsJson, section, msgType, text, scheduleType, scheduledAt, times: timesJson, dow, dom, firstSendAt, intervalDays, excludeDows: excludeJson } = body;

  if (!['text', 'image', 'file'].includes(msgType)) throw new Error('نوع الرسالة غير صالح');
  if (!['now', 'once', ...RECURRING_TYPES].includes(scheduleType)) throw new Error('نوع الجدولة غير صالح');

  // المستلمون
  let recipients;
  try { recipients = JSON.parse(recipsJson || '[]'); } catch { recipients = []; }
  if (!Array.isArray(recipients) || !recipients.length) throw new Error('اختر مستلماً واحداً على الأقل');
  for (const r of recipients) {
    if (!r || !r.id) throw new Error('مستلم غير صالح');
    if (r.type === 'number') {
      r.id = String(r.id); // سيُحلّ لاحقاً
    } else if (!/@(c\.us|g\.us|lid|newsletter)$/.test(r.id)) {
      throw new Error('مستلم غير صالح من القائمة');
    }
  }

  // الأوقات
  let times = [];
  try { times = JSON.parse(timesJson || '[]'); } catch { times = []; }
  times = (Array.isArray(times) ? times : []).filter(validTime);

  // أيام الأسبوع المستثناة (للتكرار اليومي)
  let excludeDows = [];
  try { excludeDows = JSON.parse(excludeJson || '[]'); } catch { excludeDows = []; }
  excludeDows = [...new Set((Array.isArray(excludeDows) ? excludeDows : []).map(Number).filter((d) => d >= 0 && d <= 6))];

  const sched = {
    schedule_type: scheduleType,
    scheduled_utc: null,
    times: [],
    rule_dow: null,
    rule_dom: null,
    rule_month: null,
    rule_interval_days: null,
    exclude_dows: [],
    status: RECURRING_TYPES.includes(scheduleType) ? 'active' : 'pending',
  };

  if (scheduleType === 'once') {
    const whenUtc = baghdadToUtc(scheduledAt);
    if (!whenUtc) throw new Error('صيغة الوقت غير صحيحة');
    if (whenUtc.getTime() <= Date.now() + 30 * 1000) throw new Error('اختر وقتاً في المستقبل');
    sched.scheduled_utc = whenUtc.toISOString();
  } else if (scheduleType !== 'now') {
    if (!times.length) throw new Error('أضف وقتاً واحداً على الأقل (ساعة:دقيقة)');
    sched.times = times;
    if (scheduleType === 'daily' && excludeDows.length) {
      if (excludeDows.length >= 7) throw new Error('لا يمكن استثناء كل أيام الأسبوع');
      sched.exclude_dows = excludeDows;
    }
    if (scheduleType === 'weekly') {
      const d = Number(dow);
      if (!(d >= 0 && d <= 6)) throw new Error('اختر يوم الأسبوع');
      sched.rule_dow = d;
    }
    if (scheduleType === 'monthly') {
      const d = Number(dom);
      if (!(d >= 1 && d <= 31)) throw new Error('اختر يوم الشهر (1-31)');
      sched.rule_dom = d;
    }
    // تكرار كل N يوم: عدد الأيام يكتبه المستخدم
    if (scheduleType === 'every_n_days') {
      const n = Math.round(Number(intervalDays));
      if (!Number.isFinite(n) || n < 1 || n > 365) throw new Error('اكتب عدد الأيام بين 1 و365');
      sched.rule_interval_days = n;
    }
    // الأنواع المرتبطة بتاريخ أول إرسال
    if (DATE_ANCHORED.includes(scheduleType)) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(firstSendAt || '').trim());
      if (!m) throw new Error('اختر تاريخ أول إرسال');
      const [, y, mo, d] = m.map(Number);
      const probe = new Date(Date.UTC(y, mo - 1, d));
      if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d)
        throw new Error('تاريخ أول إرسال غير صحيح');
      // الأنواع الشهرية تستنتج يوم الشهر وشهر الانطلاق من التاريخ نفسه
      if (MONTH_STEP[scheduleType]) {
        sched.rule_dom = d;
        sched.rule_month = mo - 1;
      }
      // بداية سريان التكرار: منتصف ليل ذلك اليوم بتوقيت بغداد — لا يُرسَل قبله
      sched.scheduled_utc = baghdadToUtc(`${m[1]}-${m[2]}-${m[3]}T00:00`).toISOString();
    }
  }

  return {
    recipients,
    section: (section || '').trim() || null,
    msgType,
    text,
    sched,
    display: describeSchedule(scheduleType, { scheduledAt, times, dow: Number(dow), dom: sched.rule_dom ?? Number(dom), month: sched.rule_month, firstSendAt, intervalDays: sched.rule_interval_days, excludeDows: sched.exclude_dows }),
  };
}

// ---------- الصفحات ----------
app.get('/login', (req, res) => {
  if (req.session.authed) return res.redirect('/');
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

// ملفات ثابتة عامة (CSS/JS) — آمنة لأنها لا تحوي بيانات
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));

// روابط تقارير PDF العامة — تُرسَل عبر واتساب؛ الاسم عشوائي غير قابل للتخمين،
// وتُحذف تلقائياً بعد يومين. عام (المستلمون غير مسجّلين دخول).
app.use('/reports', express.static(path.join(__dirname, 'uploads', 'reports'), {
  maxAge: '2d',
  index: false,
  setHeaders: (res) => res.setHeader('Content-Disposition', 'inline'),
}));

app.post('/api/login', loginLimiter, requireXhr, (req, res) => {
  const { username, password } = req.body || {};
  const okUser = username === ADMIN_USERNAME;
  const okPass = okUser && bcrypt.compareSync(String(password || ''), ADMIN_PASSWORD_HASH);
  if (okUser && okPass) {
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: 'خطأ داخلي' });
      req.session.authed = true;
      res.json({ ok: true });
    });
  } else {
    res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
  }
});

app.post('/api/logout', requireXhr, (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// كل ما بعد هذا محمي
app.use('/api', apiLimiter, requireAuth);
app.get('/', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// حالة الاتصال + رمز QR
app.get('/api/status', (req, res) => {
  res.json(wa.getStatus());
});

// عدّاد الرسائل المُرسلة (دائم — للقراءة فقط، لا توجد نقطة لتصفيره)
app.get('/api/stats', (req, res) => {
  res.json(db.getSendStats());
});

// سجلّ الأخطاء
app.get('/api/logs', (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 300, 1000);
  res.json({ logs: db.getErrorLogs(limit), count: db.getErrorCount() });
});
app.post('/api/logs/clear', requireXhr, (req, res) => {
  const removed = db.clearErrorLogs();
  res.json({ ok: true, removed });
});

// كل المحادثات والكروبات (للمودال)
app.get('/api/chats', (req, res) => {
  res.json(wa.getChats());
});

// تحديث قائمة المحادثات يدوياً
app.post('/api/chats/refresh', requireXhr, async (req, res) => {
  await wa.refreshChats();
  res.json(wa.getChats());
});

// تسجيل الخروج من واتساب (إلغاء ربط الجهاز)
app.post('/api/wa/logout', requireXhr, async (req, res) => {
  try { await wa.logout(); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// حذف جلسة واتساب بالكامل من الخادم
app.post('/api/wa/reset', requireXhr, async (req, res) => {
  try { await wa.reset(); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// قائمة الرسائل
app.get('/api/messages', (req, res) => {
  res.json(db.getRecent());
});

// يحلّ المستلمين (الأرقام اليدوية إلى معرّفات واتساب)
async function resolveRecipients(recipients) {
  const out = [];
  for (const r of recipients) {
    if (r.type === 'number') {
      const id = await wa.resolveNumberId(r.id);
      out.push({ type: 'contact', id, label: r.label || r.id });
    } else {
      const pool = r.type === 'group' ? wa.getGroups() : wa.getContacts();
      const label = (pool.find((x) => x.id === r.id) || {}).name || r.label || r.id.split('@')[0];
      out.push({ type: r.type, id: r.id, label });
    }
  }
  return out;
}

// جدولة رسالة جديدة
app.post('/api/schedule', requireXhr, upload.single('file'), async (req, res) => {
  try {
    const d = buildScheduleData(req.body);
    if (d.msgType === 'text' && !d.text?.trim()) throw new Error('نص الرسالة فارغ');
    if (d.msgType !== 'text' && !req.file) throw new Error('يجب رفع ملف/صورة');
    if (d.sched.schedule_type === 'now' && !wa.isReady()) throw new Error('واتساب غير متصل — انتظر الاتصال أولاً');

    const recipients = await resolveRecipients(d.recipients);
    const saved = db.addMessage({
      recipients,
      section: d.section,
      msg_type: d.msgType,
      text: d.text || null,
      file_path: req.file ? req.file.path : null,
      file_name: req.file ? req.file.originalname : null,
      ...d.sched,
      scheduled_display: d.display,
      created_at: new Date().toISOString(),
    });

    scheduler.add(saved);
    res.json({ ok: true, id: saved.id });
  } catch (e) {
    if (req.file) fs.unlink(req.file.path, () => {});
    res.status(400).json({ error: e.message });
  }
});

// تعديل رسالة مجدولة
app.put('/api/messages/:id', requireXhr, upload.single('file'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const old = db.getMessage(id);
    if (!old) throw new Error('غير موجودة');

    const d = buildScheduleData(req.body);
    if (d.msgType === 'text' && !d.text?.trim()) throw new Error('نص الرسالة فارغ');

    // إدارة الملف: ملف جديد يستبدل القديم؛ النص يزيل الملف؛ وإلا يبقى القديم
    let filePath = old.file_path, fileName = old.file_name;
    if (req.file) {
      if (old.file_path) fs.unlink(old.file_path, () => {});
      filePath = req.file.path; fileName = req.file.originalname;
    } else if (d.msgType === 'text') {
      if (old.file_path) fs.unlink(old.file_path, () => {});
      filePath = null; fileName = null;
    } else if (!filePath) {
      throw new Error('يجب رفع ملف/صورة');
    }

    const recipients = await resolveRecipients(d.recipients);
    const updated = db.updateMessage(id, {
      recipients,
      section: d.section,
      msg_type: d.msgType,
      text: d.text || null,
      file_path: filePath,
      file_name: fileName,
      ...d.sched,
      scheduled_display: d.display,
    });

    scheduler.add(updated); // يلغي القديمة ويعيد جدولتها
    res.json({ ok: true, id });
  } catch (e) {
    if (req.file) fs.unlink(req.file.path, () => {});
    res.status(400).json({ error: e.message });
  }
});

// ---------- الأقسام ----------
app.get('/api/sections', (req, res) => res.json(db.getSections()));
app.post('/api/sections', requireXhr, (req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'اسم القسم فارغ' });
  res.json(db.addSection(name));
});
app.post('/api/sections/:id/delete', requireXhr, (req, res) => {
  db.deleteSection(Number(req.params.id));
  res.json({ ok: true });
});
// تحديد جهات القسم
app.post('/api/sections/:id/members', requireXhr, (req, res) => {
  let members = [];
  try { members = Array.isArray(req.body.members) ? req.body.members : JSON.parse(req.body.members || '[]'); } catch { members = []; }
  // تنظيف: أبقِ الحقول المطلوبة فقط
  members = members.filter((m) => m && m.id).map((m) => ({ type: m.type || 'contact', id: m.id, label: m.label || m.id }));
  res.json(db.setSectionMembers(Number(req.params.id), members));
});

// ---------- القوالب ----------
app.get('/api/templates', (req, res) => res.json(db.getTemplates()));
app.post('/api/templates', requireXhr, (req, res) => {
  const name = (req.body.name || '').trim();
  const content = (req.body.content || '').trim();
  if (!name || !content) return res.status(400).json({ error: 'اسم ومحتوى القالب مطلوبان' });
  res.json(db.addTemplate(name, content));
});
// تعديل قالب موجود
app.post('/api/templates/:id/update', requireXhr, (req, res) => {
  const name = (req.body.name || '').trim();
  const content = (req.body.content || '').trim();
  if (!name || !content) return res.status(400).json({ error: 'اسم ومحتوى القالب مطلوبان' });
  const updated = db.updateTemplate(Number(req.params.id), name, content);
  if (!updated) return res.status(404).json({ error: 'القالب غير موجود' });
  res.json(updated);
});
app.post('/api/templates/:id/delete', requireXhr, (req, res) => {
  db.deleteTemplate(Number(req.params.id));
  res.json({ ok: true });
});

// ---------- تقرير مبيعات المخزن (إرسال تلقائي كل ساعة 9ص–10م) ----------
app.get('/api/sales-report', (req, res) => {
  res.json(salesReport.getStatus());
});

app.post('/api/sales-report/start', requireXhr, async (req, res) => {
  try {
    const { recipients: recipientsIn, recipient, config } = req.body || {};
    const list = Array.isArray(recipientsIn) && recipientsIn.length
      ? recipientsIn
      : (recipient ? [recipient] : []);
    if (!list.length) throw new Error('اختر جهة اتصال أو كروب واحداً على الأقل');
    const resolved = await resolveRecipients(list);

    const clampHour = (v, d) => {
      const n = Math.round(Number(v));
      return Number.isFinite(n) ? Math.min(23, Math.max(0, n)) : d;
    };
    let startHour = clampHour(config?.startHour, 12);
    let endHour = clampHour(config?.endHour, 23);
    if (endHour < startHour) endHour = startHour;
    let intervalHours = Math.round(Number(config?.intervalHours));
    if (!Number.isFinite(intervalHours)) intervalHours = 1;
    intervalHours = Math.min(23, Math.max(0, intervalHours));
    let intervalMinutes = Math.round(Number(config?.intervalMinutes));
    if (!Number.isFinite(intervalMinutes)) intervalMinutes = 0;
    intervalMinutes = Math.min(59, Math.max(0, intervalMinutes));
    if (intervalHours * 60 + intervalMinutes < 1) intervalHours = 1; // منع فاصل صفري

    const cfg = {
      mainAccountId: (config?.mainAccountId || (process.env.SALES_MAIN_ACCOUNT_ID || '')).trim(),
      branch: (config?.branch || (process.env.SALES_BRANCH || '')).trim(),
      limit: Number(config?.limit) || 1000,
      page: Number(config?.page) || 1,
      startHour,
      endHour,
      intervalHours,
      intervalMinutes,
    };

    db.setSalesReportSettings({ enabled: true, recipients: resolved, config: cfg });
    salesReport.start();
    res.json({ ok: true, ...salesReport.getStatus() });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/sales-report/stop', requireXhr, (req, res) => {
  db.setSalesReportSettings({ enabled: false });
  salesReport.stop();
  res.json({ ok: true, ...salesReport.getStatus() });
});

app.post('/api/sales-report/preview', requireXhr, async (req, res) => {
  try {
    const html = await salesReport.buildPreviewHtml();
    res.json({ ok: true, html });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/sales-report/test', requireXhr, async (req, res) => {
  try {
    const { recipients: recipientsIn, recipient } = req.body || {};
    const list = Array.isArray(recipientsIn) && recipientsIn.length
      ? recipientsIn
      : (recipient ? [recipient] : []);
    if (!list.length) throw new Error('اختر جهة اتصال أو كروب واحداً على الأقل');
    if (!wa.isReady()) throw new Error('واتساب غير متصل');

    const resolved = await resolveRecipients(list);
    await salesReport.sendTestReport(resolved.map((r) => r.id));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---------- تقرير المبيعات اليومي الشامل (مستقل) ----------
app.get('/api/sales-daily', (req, res) => { res.json(salesDaily.getStatus()); });

app.post('/api/sales-daily/start', requireXhr, async (req, res) => {
  try {
    const { recipients: recipientsIn, config } = req.body || {};
    const list = Array.isArray(recipientsIn) && recipientsIn.length ? recipientsIn : [];
    if (!list.length) throw new Error('اختر جهة اتصال أو كروب واحداً على الأقل');
    const resolved = await resolveRecipients(list);
    const clampH = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(23, Math.max(0, n)) : d; };
    const clampM = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(59, Math.max(0, n)) : d; };
    let startHour = clampH(config?.startHour, 23);
    let startMinute = clampM(config?.startMinute, 58);
    let endHour = clampH(config?.endHour, 23);
    if (endHour < startHour) endHour = startHour;
    let intervalHours = Math.round(Number(config?.intervalHours)); if (!Number.isFinite(intervalHours)) intervalHours = 24;
    intervalHours = Math.min(23, Math.max(0, intervalHours));
    let intervalMinutes = Math.round(Number(config?.intervalMinutes)); if (!Number.isFinite(intervalMinutes)) intervalMinutes = 0;
    intervalMinutes = Math.min(59, Math.max(0, intervalMinutes));
    if (intervalHours === 0 && intervalMinutes === 0) intervalHours = 24;
    db.setSalesDailySettings({ enabled: true, recipients: resolved, config: { startHour, startMinute, endHour, intervalHours, intervalMinutes } });
    salesDaily.start();
    res.json({ ok: true, ...salesDaily.getStatus() });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/sales-daily/stop', requireXhr, (req, res) => {
  db.setSalesDailySettings({ enabled: false });
  salesDaily.stop();
  res.json({ ok: true, ...salesDaily.getStatus() });
});

app.post('/api/sales-daily/preview', requireXhr, async (req, res) => {
  try { res.json({ ok: true, html: await salesDaily.buildPreviewHtml() }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/sales-daily/test', requireXhr, async (req, res) => {
  try {
    const { recipients: recipientsIn } = req.body || {};
    const list = Array.isArray(recipientsIn) && recipientsIn.length ? recipientsIn : [];
    if (!list.length) throw new Error('اختر جهة اتصال أو كروب واحداً على الأقل');
    if (!wa.isReady()) throw new Error('واتساب غير متصل');
    const resolved = await resolveRecipients(list);
    await salesDaily.sendTestReport(resolved.map((r) => r.id));
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// ---------- تنبيه المطر (أربيل — شارع شورش والمناطق القريبة) ----------
app.get('/api/weather-alert', (req, res) => { res.json(weatherAlert.getStatus()); });

app.post('/api/weather-alert/start', requireXhr, async (req, res) => {
  try {
    const { recipients: recipientsIn, config } = req.body || {};
    const list = Array.isArray(recipientsIn) && recipientsIn.length ? recipientsIn : [];
    if (!list.length) throw new Error('اختر جهة اتصال أو كروب واحداً على الأقل');
    const cfg = weatherAlert.sanitizeConfig(config || {});
    if (!cfg.levels.light && !cfg.levels.moderate && !cfg.levels.heavy) throw new Error('فعّل شدّة مطر واحدة على الأقل');
    const resolved = await resolveRecipients(list);
    weatherAlert.saveSettings({ enabled: true, recipients: resolved, config: cfg });
    weatherAlert.start();
    res.json({ ok: true, ...weatherAlert.getStatus() });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

app.post('/api/weather-alert/stop', requireXhr, (req, res) => {
  weatherAlert.saveSettings({ enabled: false });
  weatherAlert.stop();
  res.json({ ok: true, ...weatherAlert.getStatus() });
});

// فحص الطقس الآن (بلا إرسال)
app.post('/api/weather-alert/check', requireXhr, async (req, res) => {
  try { res.json({ ok: true, ...(await weatherAlert.checkNow()) }); }
  catch (e) { res.status(400).json({ error: `تعذّر جلب الطقس: ${e.message}` }); }
});

app.post('/api/weather-alert/test', requireXhr, async (req, res) => {
  try {
    const { recipients: recipientsIn } = req.body || {};
    const list = Array.isArray(recipientsIn) && recipientsIn.length ? recipientsIn : [];
    if (!list.length) throw new Error('اختر جهة اتصال أو كروب واحداً على الأقل');
    if (!wa.isReady()) throw new Error('واتساب غير متصل');
    const resolved = await resolveRecipients(list);
    await weatherAlert.sendTest(resolved.map((r) => r.id));
    res.json({ ok: true, ...weatherAlert.getStatus() });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// البحث الإحصائي — مجموع كل صنف مباع خلال فترة حرّة
app.post('/api/sales-search', requireXhr, async (req, res) => {
  try {
    const norm = (s) => String(s || '').trim().replace(/-/g, '/');
    const from = norm(req.body?.fromDate);
    const to = norm(req.body?.toDate);
    if (!/^\d{4}\/\d{2}\/\d{2}$/.test(from) || !/^\d{4}\/\d{2}\/\d{2}$/.test(to)) throw new Error('اختر تاريخ البداية والنهاية');
    if (from > to) throw new Error('تاريخ البداية بعد تاريخ النهاية');
    const result = await salesDaily.statisticalSearch(from, to);
    res.json({ ok: true, result });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// إلغاء رسالة مجدولة
app.post('/api/cancel/:id', requireXhr, (req, res) => {
  const id = Number(req.params.id);
  const msg = db.getMessage(id);
  if (!msg) return res.status(404).json({ error: 'غير موجودة' });
  if (db.cancelMessage(id)) {
    scheduler.cancel(id);
    if (msg.file_path) fs.unlink(msg.file_path, () => {});
    return res.json({ ok: true });
  }
  res.status(400).json({ error: 'لا يمكن الإلغاء (ربما أُرسلت بالفعل)' });
});

// حذف رسالة نهائياً من القائمة
app.post('/api/delete/:id', requireXhr, (req, res) => {
  const id = Number(req.params.id);
  const msg = db.getMessage(id);
  if (!msg) return res.status(404).json({ error: 'غير موجودة' });
  scheduler.cancel(id); // أوقف جدولتها إن كانت معلّقة/متكررة
  if (msg.file_path) fs.unlink(msg.file_path, () => {});
  db.deleteMessage(id);
  res.json({ ok: true });
});

// معالج أخطاء multer
app.use((err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message });
  next();
});

// ---------- الإقلاع ----------
wa.init();
scheduler.loadPending();
salesReport.load();
salesDaily.load();
weatherAlert.load();

app.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  ✓ الخادم يعمل على http://127.0.0.1:${PORT}`);
  console.log(`    المنطقة الزمنية: ${process.env.TZ || 'النظام'}\n`);
});
