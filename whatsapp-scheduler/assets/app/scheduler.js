// محرك الجدولة — يومي/كل N يوم/أسبوعي/شهري/كل ٣ أشهر/كل ٦ أشهر/سنوي بتوقيت بغداد
const schedule = require('node-schedule');
const fs = require('fs');
const db = require('./database');
const wa = require('./whatsapp-client');

const TZ = 'Asia/Baghdad';
const RECURRING = ['daily', 'every_n_days', 'weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'];

// رقم اليوم بتوقيت بغداد (UTC+3 ثابت) — لحساب الفارق بالأيام بدقة
function baghdadDayNumber(date) {
  return Math.floor((date.getTime() + 3 * 3600 * 1000) / 86400000);
}

// تكرار كل N يوم: هل اليوم من أيام الإرسال؟ (يُحسب من تاريخ أول إرسال)
function isIntervalDay(msg) {
  const n = Math.max(1, Number(msg.rule_interval_days) || 1);
  const anchor = msg.scheduled_utc ? new Date(msg.scheduled_utc) : null;
  if (!anchor || isNaN(anchor)) return true;
  const diff = baghdadDayNumber(new Date()) - baghdadDayNumber(anchor);
  return diff >= 0 && diff % n === 0;
}
const jobs = new Map(); // id -> [job, job, ...] (وظيفة لكل وقت)

// ====== إعادة الإرسال التلقائية بعد انقطاع الاتصال ======
// ما يفشل بسبب انقطاع واتساب يُحفَظ هنا ويُعاد إرساله تلقائياً أول ما يعود الاتصال.
const RETRY_KEY = 'pending_retries';
const RETRY_MAX_ATTEMPTS = 30;     // سقف المحاولات لكل مستلم
const RETRY_MAX_AGE_MS = 12 * 3600 * 1000; // لا تُرسل ما مضى عليه أكثر من 12 ساعة
let flushing = false;

function loadRetries() {
  const list = db.getSetting(RETRY_KEY, []);
  return Array.isArray(list) ? list : [];
}
function saveRetries(list) { db.setSetting(RETRY_KEY, list); }

// أضف مستلمين فشل إرسالهم لرسالة ما إلى قائمة الانتظار
function queueRetry(msgId, recipients) {
  if (!recipients.length) return;
  const list = loadRetries();
  const now = new Date().toISOString();
  for (const r of recipients) {
    const found = list.find((x) => x.id === msgId && x.recipientId === r.id);
    if (found) { found.lastError = r.error; continue; }
    list.push({ id: msgId, recipientId: r.id, label: r.label, lastError: r.error, attempts: 0, queuedAt: now });
  }
  saveRetries(list);
  console.log(`[إعادة إرسال] بانتظار عودة الاتصال: ${recipients.length} مستلم (رسالة #${msgId})`);
}

// حدِّث حالة الرسالة بعد نجاح/فشل إعادة المحاولة
function settleMessage(msg, stillFailing) {
  const errStr = stillFailing.length ? stillFailing.join(' | ') : null;
  if (RECURRING.includes(msg.schedule_type)) {
    db.setStatus(msg.id, 'active', errStr);
  } else if (!errStr) {
    db.setStatus(msg.id, 'sent', null);
    cleanupFile(msg);
    cancel(msg.id);
  }
}

// أعد إرسال كل ما في قائمة الانتظار — تُنادى عند عودة الاتصال ودورياً
async function flushRetries() {
  if (flushing || !wa.isReady()) return;
  let list = loadRetries();
  if (!list.length) return;
  flushing = true;
  try {
    const cutoff = Date.now() - RETRY_MAX_AGE_MS;
    const keep = [];
    const touched = new Set();
    const finalErrors = []; // فشل نهائي — يبقى ظاهراً على الرسالة
    for (const item of list) {
      const msg = db.getMessage(item.id);
      // رسالة محذوفة أو ملغاة أو انتهى وقتها — أسقطها
      if (!msg || msg.status === 'cancelled' || new Date(item.queuedAt).getTime() < cutoff) continue;
      if (item.attempts >= RETRY_MAX_ATTEMPTS) continue;
      if (!wa.isReady()) { keep.push(item); continue; }
      try {
        await wa.send({ recipientId: item.recipientId, msgType: msg.msg_type, text: msg.text, filePath: msg.file_path });
        touched.add(msg.id);
        console.log(`[إعادة إرسال] نجح الإرسال إلى ${item.label} (رسالة #${msg.id})`);
      } catch (e) {
        item.attempts += 1;
        item.lastError = e.message;
        if (wa.isRetryableSendError(e.message) && item.attempts < RETRY_MAX_ATTEMPTS) {
          keep.push(item);
        } else {
          touched.add(msg.id);
          finalErrors.push({ id: msg.id, text: `${item.label}: ${e.message}` });
          console.log(`[إعادة إرسال] فشل نهائي إلى ${item.label} (رسالة #${msg.id}): ${e.message}`);
          db.logError('إعادة إرسال', `رسالة #${msg.id} → ${item.label}: ${e.message}`);
        }
      }
    }
    saveRetries(keep);
    // صفِّ حالة كل رسالة تغيّرت: يبقى الخطأ فقط لمن لا يزال فاشلاً
    for (const id of touched) {
      const msg = db.getMessage(id);
      if (!msg) continue;
      const stillFailing = [
        ...keep.filter((x) => x.id === id).map((x) => `${x.label}: ${x.lastError}`),
        ...finalErrors.filter((x) => x.id === id).map((x) => x.text),
      ];
      settleMessage(msg, stillFailing);
    }
  } finally {
    flushing = false;
  }
}

// عند عودة الاتصال: أفرغ قائمة الانتظار فوراً
wa.onReady(() => { flushRetries().catch((e) => console.error('[إعادة إرسال]', e.message || e)); });
// وشبكة أمان دورية كل دقيقتين (لو فات حدث الجاهزية)
setInterval(() => { flushRetries().catch(() => {}); }, 2 * 60 * 1000).unref?.();

// تنفيذ الإرسال لكل المستلمين
async function runJob(id) {
  const msg = db.getMessage(id);
  if (!msg) return;
  const recurring = RECURRING.includes(msg.schedule_type);
  if (!recurring && msg.status !== 'pending') return;
  if (recurring && msg.status !== 'active') return;
  // تكرار كل N يوم: الوظيفة تعمل يومياً، فنتخطّى الأيام التي ليست ضمن الفاصل
  if (msg.schedule_type === 'every_n_days' && !isIntervalDay(msg)) return;

  const recipients = msg.recipients || [];
  const errors = [];
  const retryable = [];
  for (const r of recipients) {
    try {
      await wa.send({ recipientId: r.id, msgType: msg.msg_type, text: msg.text, filePath: msg.file_path });
    } catch (e) {
      errors.push(`${r.label}: ${e.message}`);
      // فشل سببه انقطاع الاتصال — يُعاد تلقائياً عند عودته
      if (wa.isRetryableSendError(e.message)) retryable.push({ id: r.id, label: r.label, error: e.message });
    }
  }
  if (retryable.length) queueRetry(id, retryable);

  const errStr = errors.length ? errors.join(' | ') : null;
  if (recurring) {
    db.recordRun(id, errStr);
    console.log(`[جدولة] رسالة متكررة #${id} → ${recipients.length} مستلم${errStr ? ' (بعضها فشل)' : ''}`);
  } else {
    if (errors.length === recipients.length && recipients.length) {
      // إن كان الفشل بسبب الاتصال فالرسالة ما زالت بانتظار إعادة المحاولة
      db.setStatus(id, retryable.length ? 'pending' : 'failed', errStr);
    } else {
      db.setStatus(id, 'sent', errStr);
      // لا تحذف الملف ما دام مستلم ينتظر إعادة الإرسال
      if (!retryable.length) cleanupFile(msg);
    }
    cancel(id);
  }
}

function cleanupFile(msg) {
  if (msg.file_path && fs.existsSync(msg.file_path)) fs.unlink(msg.file_path, () => {});
}

// قاعدة تكرار بوقت محدد
function buildRule(msg, hhmm) {
  const [hh, mm] = String(hhmm || '00:00').split(':').map(Number);
  const rule = new schedule.RecurrenceRule();
  rule.tz = TZ;
  rule.hour = hh;
  rule.minute = mm;
  if (msg.schedule_type === 'weekly') rule.dayOfWeek = msg.rule_dow;
  if (['monthly', 'quarterly', 'semiannual', 'yearly'].includes(msg.schedule_type)) rule.date = msg.rule_dom;
  // كل ٣ أشهر / كل ٦ أشهر / سنوي: أشهر محددة انطلاقاً من شهر البداية
  const step = { quarterly: 3, semiannual: 6, yearly: 12 }[msg.schedule_type];
  if (step) {
    const start = Number(msg.rule_month) || 0;
    const months = [];
    for (let m = 0; m < 12; m += step) months.push((start + m) % 12);
    rule.month = months.sort((a, b) => a - b);
  }
  // التكرار اليومي مع استثناء أيام أسبوع: يُرسَل فقط في الأيام المسموحة
  if (msg.schedule_type === 'daily' && Array.isArray(msg.exclude_dows) && msg.exclude_dows.length) {
    const excl = msg.exclude_dows.map(Number);
    const allowed = [0, 1, 2, 3, 4, 5, 6].filter((d) => !excl.includes(d));
    if (allowed.length) rule.dayOfWeek = allowed;
  }
  return rule;
}

function add(msg) {
  cancel(msg.id);
  const list = [];

  if (msg.schedule_type === 'now') {
    setTimeout(() => runJob(msg.id), 1500);
    return;
  }
  if (msg.schedule_type === 'once') {
    const when = new Date(msg.scheduled_utc);
    if (when.getTime() <= Date.now()) { setTimeout(() => runJob(msg.id), 3000); return; }
    const job = schedule.scheduleJob(when, () => runJob(msg.id));
    if (job) list.push(job);
  } else {
    // متكرر: وظيفة لكل وقت
    const times = (msg.times && msg.times.length) ? msg.times : ['00:00'];
    // كل ٣/٦ أشهر والسنوي: لا يُرسَل قبل تاريخ أول إرسال المحدَّد
    const start = msg.scheduled_utc ? new Date(msg.scheduled_utc) : null;
    const useStart = start && !isNaN(start) && start.getTime() > Date.now();
    for (const t of times) {
      const rule = buildRule(msg, t);
      const job = useStart
        ? schedule.scheduleJob({ start, rule }, () => runJob(msg.id))
        : schedule.scheduleJob(rule, () => runJob(msg.id));
      if (job) list.push(job);
    }
  }
  if (list.length) jobs.set(msg.id, list);
}

function cancel(id) {
  const list = jobs.get(id);
  if (list) { list.forEach((j) => j.cancel()); jobs.delete(id); }
}

function loadPending() {
  const live = db.getLive();
  live.forEach(add);
  console.log(`[جدولة] أُعيد تحميل ${live.length} رسالة.`);
}

module.exports = { add, cancel, loadPending, flushRetries, runJob };
