// حفظ لقطات التقرير كل ساعة ومقارنتها ضمن نفس اليوم
const db = require('./database');

const TZ = 'Asia/Baghdad';

function getTodayBaghdad() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}/${m}/${d}`;
}

function getReportDate() {
  return process.env.SALES_REPORT_DATE || getTodayBaghdad();
}

function itemsToMap(items) {
  const map = {};
  for (const item of items || []) {
    map[item.ITEM_CODE] = {
      code: item.ITEM_CODE,
      name: item.ITEM_NAME,
      in: Number(item.QTY_IN || 0),
      out: Number(item.QTY_OUT || 0),
      remain: Number(item.QTY_REMAIN || 0),
    };
  }
  return map;
}

function rolloverDay(currentDate) {
  const deleted = db.deleteSalesSnapshotsBeforeDate(currentDate);
  db.deleteOutEventsBeforeDate(currentDate);
  db.deleteReturnEventsBeforeDate(currentDate);
  if (deleted > 0) {
    console.log(`[تقرير] حُذفت ${deleted} لقطة من أيام سابقة (قبل ${currentDate})`);
  }
}

// يسجّل أحداث «عادت للبيع» في سجلّ يومي دائم (يقارن الحالة الحالية بآخر لقطة محفوظة)
function recordReturnEvents(reportDate, sendTime, data) {
  const items = Array.isArray(data?.ITEM_DETAILS) ? data.ITEM_DETAILS : [];
  const snaps = db.getSalesSnapshotsByDate(reportDate);
  const prev = snaps.length ? snaps[snaps.length - 1].items : null;
  if (!prev) return; // أول تقرير اليوم — لا لقطة سابقة للمقارنة
  for (const item of items) {
    const code = item.ITEM_CODE;
    const rem = Number(item.QTY_REMAIN || 0);
    // «عادت للبيع» = كان الصنف موجوداً في اللقطة السابقة بمتبقٍّ ≤ 0
    // (نافد أو مُفرَط بيعه) ثم أصبح متبقيه > 0 الآن. نشترط وجوده سابقاً حتى لا
    // نلتقط أصنافاً جديدة تظهر لأول مرة، ونتجنّب ضجيج إعادة التخزين لصنفٍ لم ينفد.
    if (!Object.prototype.hasOwnProperty.call(prev, code)) continue;
    const prevRem = Number(prev[code]?.remain ?? 0);
    if (rem > 0 && prevRem <= 0) {
      db.recordReturnEvent({
        report_date: reportDate,
        item_code: code,
        item_name: String(item.ITEM_NAME || '').replace(/\s*خام\s*$/, '').trim(),
        return_time: sendTime.label12,
        added: rem, // المتبقي المتاح بعد العودة
      });
    }
  }
}

// يسجّل وقت نفاد كل صنف (المتبقي=0 وله داخل) أول مرة يُرصد، ويبقى ثابتاً لبقية اليوم
function recordOutEvents(reportDate, sendTime, data) {
  const items = Array.isArray(data?.ITEM_DETAILS) ? data.ITEM_DETAILS : [];
  for (const item of items) {
    const rem = Number(item.QTY_REMAIN || 0);
    const qin = Number(item.QTY_IN || 0);
    if (rem === 0 && qin > 0) {
      db.recordOutEvent({
        report_date: reportDate,
        item_code: item.ITEM_CODE,
        item_name: String(item.ITEM_NAME || '').replace(/\s*خام\s*$/, '').trim(),
        out_time: sendTime.label12,
      });
    }
  }
}

function getAnalysisContext(reportDate, sendTime, data) {
  const items = Array.isArray(data?.ITEM_DETAILS) ? data.ITEM_DETAILS : [];
  const todaySnapshots = db.getSalesSnapshotsByDate(reportDate);
  const prevRow = todaySnapshots.length ? todaySnapshots[todaySnapshots.length - 1] : null;

  const prev = prevRow
    ? { items: prevRow.items, hour_label: prevRow.hour_label, captured_at: prevRow.captured_at }
    : null;

  const normalizedSnaps = todaySnapshots.map((s) => ({
    captured_at: s.captured_at,
    hour_label: s.hour_label,
    items: s.items,
  }));

  return {
    reportDate,
    sendTime,
    prev,
    todaySnapshots: normalizedSnaps,
    currentItems: items,
    outEvents: db.getOutEventsByDate(reportDate),
    returnEvents: db.getReturnEventsByDate(reportDate),
  };
}

function saveSnapshot(reportDate, sendTime, data) {
  const capturedAt = new Date().toISOString();
  db.insertSalesSnapshot({
    report_date: reportDate,
    captured_at: capturedAt,
    hour_label: sendTime.label12,
    items: itemsToMap(data?.ITEM_DETAILS),
    totals: {
      in: Number(data?.ALL_QTY_IN || 0),
      out: Number(data?.ALL_QTY_OUT || 0),
      remain: Number(data?.ALL_QTY_REMAIN || 0),
      count: Number(data?.TOTAL_COUNT || 0),
    },
  });
}

module.exports = {
  getTodayBaghdad,
  getReportDate,
  rolloverDay,
  recordOutEvents,
  recordReturnEvents,
  getAnalysisContext,
  saveSnapshot,
  itemsToMap,
};
