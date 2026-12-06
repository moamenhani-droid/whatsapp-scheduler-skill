// جلب تقرير مبيعات المخزن وإرساله عبر واتساب كل ساعة (12 ظهراً – 11 ليلاً بتوقيت بغداد)
const schedule = require('node-schedule');
const db = require('./database');
const wa = require('./whatsapp-client');
const pdfReport = require('./sales-report-pdf');
const reportHistory = require('./sales-report-history');

const TZ = 'Asia/Baghdad';
const DEFAULT_START_HOUR = 12;
const DEFAULT_END_HOUR = 23;

// قراءة توقيت الإرسال من الإعدادات (الواجهة) مع تحقّق وحدود آمنة
function getScheduleConfig() {
  const cfg = (db.getSalesReportSettings().config) || {};
  let startHour = Number(cfg.startHour);
  let endHour = Number(cfg.endHour);
  let intervalHours = Number(cfg.intervalHours);
  let intervalMinutes = Number(cfg.intervalMinutes);
  if (!Number.isFinite(startHour)) startHour = DEFAULT_START_HOUR;
  if (!Number.isFinite(endHour)) endHour = DEFAULT_END_HOUR;
  if (!Number.isFinite(intervalHours)) intervalHours = 1;
  if (!Number.isFinite(intervalMinutes)) intervalMinutes = 0;
  startHour = Math.min(23, Math.max(0, Math.round(startHour)));
  endHour = Math.min(23, Math.max(startHour, Math.round(endHour)));
  intervalHours = Math.min(23, Math.max(0, Math.round(intervalHours)));
  intervalMinutes = Math.min(59, Math.max(0, Math.round(intervalMinutes)));
  let intervalMin = intervalHours * 60 + intervalMinutes;
  if (intervalMin < 1) intervalMin = 60; // حماية: 0+0 ⇒ كل ساعة افتراضياً
  return { startHour, endHour, intervalHours, intervalMinutes, intervalMin };
}

function intervalLabel(h, m) {
  if (h && m) return `كل ${h} ساعة و${m} دقيقة`;
  if (h) return `كل ${h} ساعة`;
  return `كل ${m} دقيقة`;
}

// هل اللحظة الحالية وقت إرسال؟ (ضمن النافذة + على فاصل التكرار من ساعة البداية)
function shouldSendNow() {
  const { startHour, endHour, intervalMin } = getScheduleConfig();
  const { hour, minute } = getBaghdadHM();
  if (hour < startHour || hour > endHour) return false;
  const since = (hour - startHour) * 60 + minute;
  return since >= 0 && since % intervalMin === 0;
}

// عنوان خادم سبيدو من .env: SALES_API_BASE (مثل http://<host>:3091/api/) أو كل نقطة على حدة
const SALES_API_BASE = (process.env.SALES_API_BASE || '').replace(/\/?$/, '/');
const API_URL = process.env.SALES_API_URL || SALES_API_BASE + 'GET_ITEM_STORE_SALES_REPORT';
const SALES_URL = process.env.SALES_REPORT_SALES_URL || SALES_API_BASE + 'GET_REPORT_SALES';
const LOGIN_URL = process.env.SALES_LOGIN_URL || SALES_API_BASE + 'LOGIN';
const API_USERNAME = process.env.SALES_API_USERNAME || '';
const API_PASSWORD = process.env.SALES_API_PASSWORD || '';

// إدارة توكن الـAPI: تجديد تلقائي عبر تسجيل الدخول (التوكن صالح 24 ساعة فقط)
let cachedToken = process.env.SALES_API_TOKEN || null;
let tokenExpMs = 0;

function decodeTokenExp(tok) {
  try {
    const payload = JSON.parse(Buffer.from(String(tok).split('.')[1], 'base64').toString());
    return Number(payload.exp || 0) * 1000;
  } catch { return 0; }
}
if (cachedToken) tokenExpMs = decodeTokenExp(cachedToken);

async function loginForToken() {
  if (!API_USERNAME || !API_PASSWORD) {
    throw new Error('SALES_API_USERNAME/SALES_API_PASSWORD غير مضبوطة في .env');
  }
  const res = await fetch(LOGIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ USERNAME: API_USERNAME, PASSWORD: API_PASSWORD }),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = {}; }
  const token = data?.result?.token;
  if (!res.ok || !token) {
    throw new Error(`فشل تسجيل الدخول لجلب التوكن: ${data?.message || res.status}`);
  }
  cachedToken = token;
  tokenExpMs = decodeTokenExp(token) || (Date.now() + 23 * 3600 * 1000);
  console.log(`[تقرير] جُدّد توكن الـAPI (ينتهي ${new Date(tokenExpMs).toISOString()})`);
  return token;
}

async function getApiToken(force = false) {
  const buffer = 120000; // جدّد قبل دقيقتين من الانتهاء
  if (!force && cachedToken && Date.now() < tokenExpMs - buffer) return cachedToken;
  // لا بيانات دخول لكن يوجد توكن ثابت لم ينتهِ بعد ⇒ استخدمه
  if (!force && !API_USERNAME && cachedToken && Date.now() < tokenExpMs) return cachedToken;
  return loginForToken();
}

let scheduledJob = null;
let busy = false;

function getReportDate() {
  return reportHistory.getReportDate();
}

function getBaghdadHour() {
  return getBaghdadHM().hour;
}

function getBaghdadHM() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(new Date());
  let hour = Number(parts.find((p) => p.type === 'hour').value);
  const minute = Number(parts.find((p) => p.type === 'minute').value);
  if (hour === 24) hour = 0; // en-US قد يُعيد 24 لمنتصف الليل
  return { hour, minute };
}

function isWithinSendWindow() {
  const { startHour, endHour } = getScheduleConfig();
  const hour = getBaghdadHour();
  return hour >= startHour && hour <= endHour;
}

function buildRequestBody() {
  const date = getReportDate();
  return {
    MAIN_ACCOUNT_ID: (process.env.SALES_MAIN_ACCOUNT_ID || ''),
    BRANCH: [(process.env.SALES_BRANCH || '')],
    FROM_DATE: date,
    TO_DATE: date,
    LIMIT: 1000,
    PAGE: 1,
  };
}

// بيانات فارغة (لا أصناف أو كل القيم صفر) — يعني أن نظام نقاط البيع لم يُدخِل مخزون اليوم بعد
function isEmptyReport(data) {
  const items = Array.isArray(data?.ITEM_DETAILS) ? data.ITEM_DETAILS : [];
  if (!items.length) return true;
  const sum = items.reduce(
    (s, i) => s + Number(i.QTY_IN || 0) + Number(i.QTY_OUT || 0) + Number(i.QTY_REMAIN || 0),
    0
  );
  return sum === 0;
}

async function doApiFetch(url, body, token) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { res, data, text };
}

async function apiPost(url, body) {
  let token = await getApiToken();
  let { res, data, text } = await doApiFetch(url, body, token);

  // توكن منتهٍ/مرفوض ⇒ جدّده وأعد المحاولة مرة واحدة
  if (res.status === 401 || res.status === 403) {
    console.log('[تقرير] التوكن منتهٍ — إعادة تسجيل الدخول…');
    token = await getApiToken(true);
    ({ res, data, text } = await doApiFetch(url, body, token));
  }

  if (!res.ok) {
    const msg = data?.message || data?.error || text.slice(0, 200) || res.statusText;
    throw new Error(`API ${res.status}: ${msg}`);
  }
  return data;
}

async function fetchReport() {
  const body = buildRequestBody();
  console.log('[تقرير] الطلب:', JSON.stringify(body));
  return apiPost(API_URL, body);
}

async function fetchSalesReport(reportDate) {
  const date = reportDate || getReportDate();
  const baseBody = {
    MAIN_ACCOUNT_ID: (process.env.SALES_MAIN_ACCOUNT_ID || ''),
    BRANCH: [(process.env.SALES_BRANCH || '')],
    FROM_DATE: date,
    TO_DATE: date,
    LIMIT: 1000,
    PAGE: 1,
  };

  const first = await apiPost(SALES_URL, baseBody);
  const bills = [...(first.USER_DETAILS || [])];
  const total = Number(first.TOTAL_COUNT || bills.length);

  for (let page = 2; bills.length < total; page++) {
    const next = await apiPost(SALES_URL, { ...baseBody, PAGE: page });
    const batch = next.USER_DETAILS || [];
    if (!batch.length) break;
    bills.push(...batch);
  }

  return { ...first, USER_DETAILS: bills };
}

// جلب فواتير مدى تواريخ حرّ (من–إلى) مع ترقيم كامل — للبحث الإحصائي
async function fetchSalesRange(fromDate, toDate) {
  const baseBody = {
    MAIN_ACCOUNT_ID: (process.env.SALES_MAIN_ACCOUNT_ID || ''),
    BRANCH: [(process.env.SALES_BRANCH || '')],
    FROM_DATE: fromDate,
    TO_DATE: toDate,
    LIMIT: 1000,
    PAGE: 1,
  };
  const first = await apiPost(SALES_URL, baseBody);
  const bills = [...(first.USER_DETAILS || [])];
  const total = Number(first.TOTAL_COUNT || bills.length);
  for (let page = 2; bills.length < total; page++) {
    const next = await apiPost(SALES_URL, { ...baseBody, PAGE: page });
    const batch = next.USER_DETAILS || [];
    if (!batch.length) break;
    bills.push(...batch);
  }
  return { ...first, USER_DETAILS: bills };
}

// يولّد الـPDF مرة واحدة ويرسله لكل المستلمين (جهات و/أو كروبات)
async function sendReportAsPdf(recipientIds, data, meta = {}) {
  const ids = (Array.isArray(recipientIds) ? recipientIds : [recipientIds]).filter(Boolean);
  if (!ids.length) throw new Error('لا يوجد مستلمون');
  let pdfPath = null;
  const reportDate = meta.reportDate || getReportDate();
  const sendTime = meta.sendTime || pdfReport.getSendTimeBaghdad();
  const history = meta.history || reportHistory.getAnalysisContext(reportDate, sendTime, data);
  const { intervalHours, intervalMinutes } = getScheduleConfig();
  const scheduleLabel = intervalLabel(intervalHours, intervalMinutes);
  try {
    pdfReport.cleanupOldReports(2); // احذف تقارير أقدم من يومين
    // إرسال مستندات/وسائط PDF يفشل على واجهة واتساب الحالية (getValidatedSender)،
    // بينما إرسال النصّ يعمل — فنحفظ الـPDF ونرسل رابطه كنصّ (يبقى الملف يومين).
    pdfPath = await pdfReport.generatePdf(data, { reportDate, sendTime, history, scheduleLabel });
    const fileName = pdfPath.split('/').pop();
    const base = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
    const link = `${base}/reports/${fileName}`;
    const caption = `📊 تقرير المتبقي — ${pdfReport.fmtDateNumeric(reportDate)} — ${sendTime.label12}\n${link}`;
    const errors = [];
    for (const id of ids) {
      try {
        await wa.send({ recipientId: id, msgType: 'text', text: caption });
        console.log(`[تقرير] أُرسل رابط التقرير إلى ${id}`);
      } catch (e) {
        errors.push(`${id}: ${e.message}`);
        console.error(`[تقرير] فشل الإرسال إلى ${id}:`, e.message);
      }
    }
    reportHistory.saveSnapshot(reportDate, sendTime, data);
    if (errors.length === ids.length) throw new Error(`فشل الإرسال لكل المستلمين — ${errors.join(' | ')}`);
  } finally {
    // لا نحذف الملف الآن — يبقى يومين ليُفتح عبر الرابط، ويُنظَّف تلقائياً لاحقاً
  }
}

// يجلب البيانات ويبني نفس HTML الخاص بالـPDF — للمعاينة داخل الموقع (دون إرسال أو حفظ لقطة)
async function buildPreviewHtml() {
  const reportDate = getReportDate();
  const data = await fetchReport();
  const sendTime = pdfReport.getSendTimeBaghdad();
  const history = reportHistory.getAnalysisContext(reportDate, sendTime, data);
  const { intervalHours, intervalMinutes } = getScheduleConfig();
  const scheduleLabel = intervalLabel(intervalHours, intervalMinutes);
  // نفرد history (outEvents/returnEvents/prev) للمستوى الأعلى مثل مسار الإرسال الفعلي،
  // وإلا يقرأ analyzeDashboard ctx.outEvents=undefined فتظهر عدّادات «خرجت/عادت» صفراً بالمعاينة.
  return pdfReport.buildHtml(data, { ...history, reportDate, sendTime, scheduleLabel });
}

async function sendTestReport(recipientIds) {
  const reportDate = getReportDate();
  reportHistory.rolloverDay(reportDate);
  const data = await fetchReport();
  if (isEmptyReport(data)) {
    throw new Error('بيانات اليوم غير متوفرة بعد (كلها صفر) — لم يُدخِل نظام نقاط البيع مخزون اليوم');
  }
  const sendTime = pdfReport.getSendTimeBaghdad();
  reportHistory.recordOutEvents(reportDate, sendTime, data);
  reportHistory.recordReturnEvents(reportDate, sendTime, data);
  const history = reportHistory.getAnalysisContext(reportDate, sendTime, data);
  await sendReportAsPdf(recipientIds, data, { reportDate, sendTime, history });
}

async function runOnce() {
  const settings = db.getSalesReportSettings();
  if (!settings.enabled || !settings.recipients?.length) return;

  if (!isWithinSendWindow()) {
    const { startHour, endHour } = getScheduleConfig();
    console.log(`[تقرير] خارج أوقات الإرسال (${startHour}:00 – ${endHour}:00 بغداد) — تخطّي`);
    return;
  }

  if (busy) {
    console.log('[تقرير] تخطّي — التشغيل السابق لم ينتهِ بعد');
    return;
  }
  if (!wa.isReady()) {
    db.recordSalesReportRun('واتساب غير متصل');
    console.log('[تقرير] واتساب غير متصل');
    return;
  }

  busy = true;
  try {
    const reportDate = getReportDate();
    reportHistory.rolloverDay(reportDate);
    const data = await fetchReport();
    if (isEmptyReport(data)) {
      console.log('[تقرير] بيانات اليوم غير متوفرة بعد (كلها صفر) — تخطّي الإرسال حتى تتوفّر');
      return; // لا إرسال ولا حفظ لقطة فارغة — finally يُعيد busy=false
    }
    const sendTime = pdfReport.getSendTimeBaghdad();
    reportHistory.recordOutEvents(reportDate, sendTime, data);
    reportHistory.recordReturnEvents(reportDate, sendTime, data);
    const history = reportHistory.getAnalysisContext(reportDate, sendTime, data);
    const ids = settings.recipients.map((r) => r.id);
    await sendReportAsPdf(ids, data, { reportDate, sendTime, history });
    db.recordSalesReportRun(null);
    const labels = settings.recipients.map((r) => r.label || r.id).join('، ');
    console.log(`[تقرير] أُرسل PDF إلى ${settings.recipients.length} مستلم: ${labels}`);
  } catch (e) {
    db.recordSalesReportRun(e.message);
    console.error('[تقرير] فشل:', e.message);
  } finally {
    busy = false;
  }
}

// يُستدعى كل دقيقة؛ يُرسل فقط إن كانت اللحظة على فاصل التكرار ضمن النافذة
function tick() {
  if (!shouldSendNow()) return;
  runOnce();
}

function start() {
  stop();

  const { startHour, endHour, intervalHours, intervalMinutes } = getScheduleConfig();

  // فحص كل دقيقة (عند الثانية 0)، ويُرسَل فقط إن طابقت اللحظة فاصل التكرار ضمن النافذة
  const rule = new schedule.RecurrenceRule();
  rule.tz = TZ;
  rule.second = 0;

  scheduledJob = schedule.scheduleJob(rule, tick);

  if (shouldSendNow()) {
    setTimeout(runOnce, 2000);
  }

  console.log(`[تقرير] تفعيل الإرسال ${intervalLabel(intervalHours, intervalMinutes)} من ${startHour}:00 إلى ${endHour}:59 (بغداد)`);
}

function stop() {
  if (scheduledJob) {
    scheduledJob.cancel();
    scheduledJob = null;
    console.log('[تقرير] إيقاف الإرسال التلقائي');
  }
}

function load() {
  const settings = db.getSalesReportSettings();
  if (settings.enabled) start();
}

function getStatus() {
  const settings = db.getSalesReportSettings();
  return {
    ...settings,
    running: !!scheduledJob,
    apiConfigured: !!(cachedToken || (API_USERNAME && API_PASSWORD)),
    schedule: (() => {
      const { startHour, endHour, intervalHours, intervalMinutes } = getScheduleConfig();
      return `${intervalLabel(intervalHours, intervalMinutes)} من ${startHour}:00 إلى ${endHour}:59 (بغداد)`;
    })(),
    inWindow: isWithinSendWindow(),
  };
}

const API_BASE = API_URL.replace(/[^/]*$/, ''); // .../api/

module.exports = {
  start, stop, load, runOnce, getStatus, fetchReport, fetchSalesReport, sendReportAsPdf, sendTestReport, buildPreviewHtml, getReportDate,
  apiPost, API_BASE, intervalLabel, getBaghdadHM, fetchSalesRange,
};
