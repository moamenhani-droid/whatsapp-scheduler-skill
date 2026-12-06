// تقرير المبيعات اليومي الشامل — مستقل بجدولته ومستلميه (نقدي/آجل · القنوات · التطبيقات · أعلى الأصناف)
const schedule = require('node-schedule');
const db = require('./database');
const wa = require('./whatsapp-client');
const salesPdf = require('./sales-daily-pdf');
const pdfReport = require('./sales-report-pdf'); // getSendTimeBaghdad, fmtDateNumeric
const sr = require('./sales-report');            // apiPost, API_BASE, getReportDate, intervalLabel, getBaghdadHM

const TZ = 'Asia/Baghdad';
let scheduledJob = null;
let busy = false;

function getReportDate() { return sr.getReportDate(); }

function getScheduleConfig() {
  const cfg = (db.getSalesDailySettings().config) || {};
  let startHour = Number(cfg.startHour); let startMinute = Number(cfg.startMinute);
  let endHour = Number(cfg.endHour);
  let intervalHours = Number(cfg.intervalHours); let intervalMinutes = Number(cfg.intervalMinutes);
  if (!Number.isFinite(startHour)) startHour = 23;
  if (!Number.isFinite(startMinute)) startMinute = 58;
  if (!Number.isFinite(endHour)) endHour = 23;
  if (!Number.isFinite(intervalHours)) intervalHours = 24;
  if (!Number.isFinite(intervalMinutes)) intervalMinutes = 0;
  startHour = Math.min(23, Math.max(0, Math.round(startHour)));
  startMinute = Math.min(59, Math.max(0, Math.round(startMinute)));
  endHour = Math.min(23, Math.max(startHour, Math.round(endHour)));
  intervalHours = Math.min(23, Math.max(0, Math.round(intervalHours)));
  intervalMinutes = Math.min(59, Math.max(0, Math.round(intervalMinutes)));
  let intervalMin = intervalHours * 60 + intervalMinutes;
  if (intervalMin < 1) intervalMin = 24 * 60;
  return { startHour, startMinute, endHour, intervalHours, intervalMinutes, intervalMin };
}

const pad2 = (n) => String(n).padStart(2, '0');

function scheduleLabel() {
  const { startHour, startMinute, endHour, intervalHours, intervalMinutes, intervalMin } = getScheduleConfig();
  const t = `${pad2(startHour)}:${pad2(startMinute)}`;
  if (intervalMin >= 24 * 60) return `يومياً الساعة ${t} (بغداد)`;
  return `${sr.intervalLabel(intervalHours, intervalMinutes)} من ${t} إلى ${pad2(endHour)}:59 (بغداد)`;
}

function shouldSendNow() {
  const { startHour, startMinute, endHour, intervalMin } = getScheduleConfig();
  const { hour, minute } = sr.getBaghdadHM();
  if (hour < startHour || hour > endHour) return false;
  const since = (hour * 60 + minute) - (startHour * 60 + startMinute);
  return since >= 0 && since % intervalMin === 0;
}

function displayName(name) {
  return String(name || '').split('/')[0].split('-')[0].trim() || String(name || '').trim();
}

async function fetchAll(reportDate) {
  const date = reportDate || getReportDate();
  const body = { MAIN_ACCOUNT_ID: (process.env.SALES_MAIN_ACCOUNT_ID || ''), BRANCH: [(process.env.SALES_BRANCH || '')], FROM_DATE: date, TO_DATE: date, LIMIT: 1000, PAGE: 1 };
  const base = sr.API_BASE;
  const [ivc, invType, apps, bills] = await Promise.all([
    sr.apiPost(base + 'GET_IVC_SALES_REPORT', body).catch(() => null),
    sr.apiPost(base + 'GET_INVOICE_TYPE_SALES_REPORT', body).catch(() => null),
    sr.apiPost(base + 'GET_SALES_APPLICATION', body).catch(() => null),
    sr.fetchSalesReport(date).catch(() => null),
  ]);
  return { ivc, invType, apps, bills };
}

function analyze(raw) {
  const payment = (raw.ivc?.IVC_DETAILS || []).map((p) => ({ name: p.IVC_NAME, sales: Number(p.TOTAL_SALES || 0), pct: Number(p.PERCENTAGE || 0) }));
  const channels = (raw.invType?.INVOICE_DETAILS || []).map((c) => ({ name: c.INVOICE_NAME, sales: Number(c.TOTAL_SALES || 0), pct: Number(c.PERCENTAGE || 0) }));

  const appMap = {};
  for (const r of (raw.apps?.SALES_DETAILS || [])) {
    const k = r.APP_NAME || '—';
    if (!appMap[k]) appMap[k] = { name: k, sales: 0, orders: 0 };
    appMap[k].sales += Number(r.NET_SALES || 0);
    appMap[k].orders += Number(r.COUNT_ORDER || 0);
  }
  const appsTotal = Object.values(appMap).reduce((s, a) => s + a.sales, 0);
  const apps = Object.values(appMap)
    .map((a) => ({ ...a, pct: appsTotal ? Math.round((a.sales / appsTotal) * 1000) / 10 : 0 }))
    .filter((a) => a.sales > 0).sort((a, b) => b.sales - a.sales);

  const itemMap = {};
  for (const bill of (raw.bills?.USER_DETAILS || [])) {
    for (const line of (bill.SALES_DETAILS || [])) {
      const k = displayName(line.ITEM_NAME);
      if (!itemMap[k]) itemMap[k] = { name: k, qty: 0, value: 0 };
      itemMap[k].qty += Number(line.QTY || 0);
      itemMap[k].value += Number(line.TOTAL || 0);
    }
  }
  const allItems = Object.values(itemMap);
  const topItems = allItems.slice().sort((a, b) => b.value - a.value).slice(0, 12);

  const totalSales = Number(raw.bills?.ALL_TOTAL_SALES ?? raw.invType?.TOTAL_SALES_ALL ?? 0);
  const orders = Number(raw.bills?.ALL_TOTAL_ORDERS ?? raw.bills?.TOTAL_COUNT ?? 0);
  const avgBill = orders ? Math.round(totalSales / orders) : 0;

  return { totals: { totalSales, orders, avgBill, itemCount: allItems.length }, payment, channels, apps, topItems };
}

function isEmpty(a) {
  return (!a || (Number(a.totals?.totalSales || 0) === 0 && (a.topItems || []).length === 0));
}

async function sendToRecipients(recipientIds, analyzed, sendTime, reportDate) {
  const ids = (Array.isArray(recipientIds) ? recipientIds : [recipientIds]).filter(Boolean);
  if (!ids.length) throw new Error('لا يوجد مستلمون');
  const { intervalHours, intervalMinutes } = getScheduleConfig();
  analyzed.timeLabel = sendTime.label12;
  let pdfPath = null;
  try {
    pdfReport.cleanupOldReports(2); // احذف تقارير أقدم من يومين
    pdfPath = await salesPdf.generatePdf(analyzed, {
      reportDate, fileSuffix: sendTime.fileSuffix,
      dateLabel: pdfReport.fmtDateNumeric(reportDate),
      scheduleLabel: sr.intervalLabel(intervalHours, intervalMinutes),
    });
    // إرسال PDF كوسائط يفشل على واجهة واتساب الحالية — نرسل رابط الملف كنصّ (يبقى يومين)
    const fileName = pdfPath.split('/').pop();
    const base = (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
    const link = `${base}/reports/${fileName}`;
    const caption = `📊 تقرير المبيعات اليومي — ${pdfReport.fmtDateNumeric(reportDate)} — ${sendTime.label12}\n${link}`;
    const errors = [];
    for (const id of ids) {
      try { await wa.send({ recipientId: id, msgType: 'text', text: caption }); }
      catch (e) { errors.push(`${id}: ${e.message}`); console.error('[مبيعات] فشل الإرسال إلى', id, e.message); }
    }
    if (errors.length === ids.length) throw new Error(`فشل الإرسال لكل المستلمين — ${errors.join(' | ')}`);
  } finally { /* لا نحذف الملف الآن — يبقى يومين ثم يُنظَّف تلقائياً */ }
}

async function buildPreviewHtml() {
  const reportDate = getReportDate();
  const analyzed = analyze(await fetchAll(reportDate));
  const sendTime = pdfReport.getSendTimeBaghdad();
  analyzed.timeLabel = sendTime.label12;
  const { intervalHours, intervalMinutes } = getScheduleConfig();
  return salesPdf.buildSalesHtml(analyzed, { dateLabel: pdfReport.fmtDateNumeric(reportDate), scheduleLabel: sr.intervalLabel(intervalHours, intervalMinutes) });
}

async function sendTestReport(recipientIds) {
  const reportDate = getReportDate();
  const analyzed = analyze(await fetchAll(reportDate));
  if (isEmpty(analyzed)) throw new Error('لا مبيعات لهذا اليوم بعد');
  await sendToRecipients(recipientIds, analyzed, pdfReport.getSendTimeBaghdad(), reportDate);
}

function isWithinSendWindow() {
  const { startHour, endHour } = getScheduleConfig();
  const hour = sr.getBaghdadHM().hour;
  return hour >= startHour && hour <= endHour;
}

async function runOnce() {
  const settings = db.getSalesDailySettings();
  if (!settings.enabled || !settings.recipients?.length) return;
  if (busy) return;
  if (!wa.isReady()) { console.log('[مبيعات] واتساب غير متصل'); return; }
  busy = true;
  try {
    const reportDate = getReportDate();
    const analyzed = analyze(await fetchAll(reportDate));
    if (isEmpty(analyzed)) { console.log('[مبيعات] لا مبيعات بعد — تخطّي'); return; }
    const ids = settings.recipients.map((r) => r.id);
    await sendToRecipients(ids, analyzed, pdfReport.getSendTimeBaghdad(), reportDate);
    db.recordSalesDailyRun(null);
    console.log(`[مبيعات] أُرسل تقرير المبيعات إلى ${ids.length} مستلم`);
  } catch (e) { db.recordSalesDailyRun(e.message); console.error('[مبيعات] فشل:', e.message); }
  finally { busy = false; }
}

function tick() { if (shouldSendNow()) runOnce(); }

function start() {
  stop();
  const rule = new schedule.RecurrenceRule(); rule.tz = TZ; rule.second = 0;
  scheduledJob = schedule.scheduleJob(rule, tick);
  if (shouldSendNow()) setTimeout(runOnce, 3000);
  console.log(`[مبيعات] تفعيل تقرير المبيعات — ${scheduleLabel()}`);
}
function stop() { if (scheduledJob) { scheduledJob.cancel(); scheduledJob = null; console.log('[مبيعات] إيقاف تقرير المبيعات'); } }
function load() { if (db.getSalesDailySettings().enabled) start(); }

function getStatus() {
  const s = db.getSalesDailySettings();
  return {
    ...s, running: !!scheduledJob, inWindow: isWithinSendWindow(),
    schedule: scheduleLabel(),
  };
}

// ---- البحث الإحصائي: مجموع كل صنف مباع خلال فترة حرّة (من–إلى) ----
async function statisticalSearch(fromDate, toDate) {
  const bills = await sr.fetchSalesRange(fromDate, toDate);
  const im = {};
  for (const b of (bills.USER_DETAILS || [])) {
    for (const l of (b.SALES_DETAILS || [])) {
      const k = displayName(l.ITEM_NAME);
      if (!im[k]) im[k] = { name: k, qty: 0, value: 0 };
      im[k].qty += Number(l.QTY || 0);
      im[k].value += Number(l.TOTAL || 0);
    }
  }
  const items = Object.values(im).sort((a, b) => b.qty - a.qty);
  return {
    items, fromDate, toDate, itemCount: items.length,
    totalQty: items.reduce((s, i) => s + i.qty, 0),
    totalValue: Number(bills.ALL_TOTAL_SALES || items.reduce((s, i) => s + i.value, 0)),
    orders: Number(bills.ALL_TOTAL_ORDERS || bills.TOTAL_COUNT || 0),
  };
}
async function buildSearchHtml(fromDate, toDate) {
  return salesPdf.buildSearchHtml(await statisticalSearch(fromDate, toDate));
}

module.exports = { start, stop, load, getStatus, sendTestReport, buildPreviewHtml, runOnce, statisticalSearch, buildSearchHtml };
