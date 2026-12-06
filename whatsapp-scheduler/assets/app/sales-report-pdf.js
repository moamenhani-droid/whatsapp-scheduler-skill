// توليد تقرير PDF — تقرير المتبقي (عربي RTL) من بيانات المخزن
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const puppeteer = require('puppeteer');

const REPORTS_DIR = path.join(__dirname, 'uploads', 'reports');
const TZ = 'Asia/Baghdad';
const BRAND = 'مندي اليمن';

const SVG_BASE = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

const ICON_PATHS = {
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  warning: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  ban: '<circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  cook: '<path d="M6 2v6a6 6 0 0 0 12 0V2"/><line x1="6" y1="12" x2="6" y2="22"/><line x1="18" y1="12" x2="18" y2="22"/><line x1="2" y1="22" x2="22" y2="22"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  chicken: '<path d="M12 3c-2 2-4 4-4 7a4 4 0 0 0 8 0c0-3-2-5-4-7z"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  fish: '<path d="M6.5 12c.94-3.46 4-6 8.5-6 2.5 0 4.5 1 5.5 2.5"/><path d="M18 8c-2 1-3 3-3 5s1 4 3 5"/><circle cx="16" cy="10" r="1"/>',
  meat: '<path d="M12 2c-3 3-5 6-5 9a5 5 0 0 0 10 0c0-3-2-6-5-9z"/><path d="M8 22h8"/>',
  rib: '<rect x="3" y="8" width="18" height="4" rx="1"/><rect x="5" y="14" width="14" height="3" rx="1"/>',
  package: '<line x1="16.5" y1="9.4" x2="7.5" y2="4.21"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>',
};

// تضمين خط Cairo (نسخة عربية) داخل الـ PDF كـ base64 — يعمل دون إنترنت
let FONT_CSS_CACHE = null;
function fontFaceCss() {
  if (FONT_CSS_CACHE !== null) return FONT_CSS_CACHE;
  const dir = path.join(__dirname, 'assets', 'fonts');
  const weights = [400, 600, 700, 800];
  const faces = [];
  for (const w of weights) {
    const fp = path.join(dir, `cairo-${w}.woff2`);
    try {
      const b64 = fs.readFileSync(fp).toString('base64');
      faces.push(
        `@font-face{font-family:'Cairo';font-style:normal;font-weight:${w};` +
        `font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
      );
    } catch { /* الخط غير موجود — fallback لخط النظام */ }
  }
  FONT_CSS_CACHE = faces.join('\n');
  return FONT_CSS_CACHE;
}

function icon(name, size = 16, color = 'currentColor') {
  const path = ICON_PATHS[name] || ICON_PATHS.box;
  return `<svg width="${size}" height="${size}" ${SVG_BASE} style="color:${color};flex-shrink:0">${path}</svg>`;
}

function itemIcon(name) {
  const n = String(name || '');
  if (/دجاج|شواية|كبسة|عدني/.test(n)) return icon('chicken', 18, '#d97706');
  if (/سمك/.test(n)) return icon('fish', 18, '#0284c7');
  if (/ضلع|كتف|بخاري/.test(n)) return icon('rib', 18, '#7c3aed');
  if (/لحم|مظبي|مدفون|حنيذ|مخمود|برم|مسبوك|مندي/.test(n)) return icon('meat', 18, '#b91c1c');
  return icon('box', 18, '#64748b');
}

function fmtNum(n) {
  return Number(n ?? 0).toLocaleString('en-US');
}

function displayName(name) {
  return String(name || '').replace(/\s*خام\s*$/, '').trim();
}

function getReportDate() {
  const history = require('./sales-report-history');
  return history.getReportDate();
}

function getSendTimeBaghdad() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hour = parts.find((p) => p.type === 'hour').value;
  const minute = parts.find((p) => p.type === 'minute').value;
  const label12 = new Intl.DateTimeFormat('ar-IQ', {
    timeZone: TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    numberingSystem: 'latn',
  }).format(now);
  return {
    hour,
    minute,
    label: `${hour}:${minute}`,
    label12,
    fileSuffix: `${hour}-${minute}`,
  };
}

function fmtDateNumeric(dateStr) {
  const [y, m, d] = String(dateStr).split('/');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

function fmtDateDisplay(dateStr) {
  const [y, m, d] = String(dateStr).split('/').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('ar-IQ', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
  });
}

function itemStatus(item) {
  const rem = Number(item.QTY_REMAIN || 0);
  const qin = Number(item.QTY_IN || 0);
  if (rem === 0 && qin > 0) return { key: 'out', label: 'خرج من البيع', cls: 'st-out' };
  if (rem > 0 && rem <= 3) return { key: 'critical', label: 'حرجة', cls: 'st-critical' };
  if (rem >= 4 && rem <= 10) return { key: 'risk', label: 'تحت الخطر', cls: 'st-risk' };
  return { key: 'ok', label: 'مستقر', cls: 'st-ok' };
}

function statusRank(s) {
  return { critical: 0, risk: 1, ok: 2, out: 3 }[s.key] ?? 9;
}

// الأصناف الأساسية الخمسة بترتيب العرض المطلوب
const BASE_CATEGORIES = [
  { key: 'meat', label: 'لحم', icon: () => itemIcon('لحم') },
  { key: 'chicken', label: 'دجاج', icon: () => itemIcon('دجاج') },
  { key: 'fish', label: 'سمك', icon: () => itemIcon('سمك') },
  { key: 'rib', label: 'ضلع', icon: () => itemIcon('ضلع') },
  { key: 'shoulder', label: 'كتف', icon: () => itemIcon('كتف') },
];

// تصنيف الصنف إلى أساسه — ضلع/كتف قبل لحم/دجاج لأنها أكثر تحديداً
function classifyBase(name) {
  const n = String(name || '');
  if (/ضلع/.test(n)) return 'rib';
  if (/كتف/.test(n)) return 'shoulder';
  if (/سمك/.test(n)) return 'fish';
  if (/دجاج/.test(n)) return 'chicken';
  if (/لحم/.test(n)) return 'meat';
  return 'other';
}

// حالة الفئة المجمّعة (أرقام إجمالية أكبر من الصنف المفرد)
function categoryStatus(remain, qin) {
  if (remain === 0 && qin > 0) return { key: 'out', label: 'نفد', cls: 'st-out' };
  if (remain === 0) return { key: 'out', label: 'غير متوفر', cls: 'st-out' };
  if (remain <= 5) return { key: 'critical', label: 'حرجة', cls: 'st-critical' };
  if (remain <= 15) return { key: 'risk', label: 'تحت الخطر', cls: 'st-risk' };
  return { key: 'ok', label: 'متوفر', cls: 'st-ok' };
}

// تجميع كل الأصناف ضمن 5 فئات أساسية مع إجمالي المتبقي وعدد الأطباق المتوفرة
function buildBaseCategories(items) {
  const agg = {};
  for (const def of BASE_CATEGORIES) {
    agg[def.key] = { ...def, remain: 0, qin: 0, dishes: 0 };
  }
  for (const item of items || []) {
    const key = classifyBase(item.ITEM_NAME);
    if (!agg[key]) continue;
    const rem = Number(item.QTY_REMAIN || 0);
    agg[key].remain += rem;
    agg[key].qin += Number(item.QTY_IN || 0);
    if (rem > 0) agg[key].dishes += 1;
  }
  return BASE_CATEGORIES.map((def) => {
    const a = agg[def.key];
    return {
      key: def.key,
      name: def.label,
      icon: def.icon(),
      remain: a.remain,
      dishes: a.dishes,
      status: categoryStatus(a.remain, a.qin),
    };
  });
}

// تفاصيل الأصناف الفعلية مجمّعة تحت كل أساس (لصفحة التفاصيل)
function buildCategoryDetails(items) {
  const groups = {};
  for (const def of BASE_CATEGORIES) groups[def.key] = [];
  for (const item of items || []) {
    const key = classifyBase(item.ITEM_NAME);
    if (!groups[key]) continue;
    groups[key].push({
      name: displayName(item.ITEM_NAME),
      qin: Number(item.QTY_IN || 0),
      qout: Number(item.QTY_OUT || 0),
      remain: Number(item.QTY_REMAIN || 0),
      status: itemStatus(item),
      icon: itemIcon(item.ITEM_NAME),
    });
  }
  return BASE_CATEGORIES
    .map((def) => {
      const list = groups[def.key].sort((a, b) => b.remain - a.remain);
      return {
        key: def.key,
        label: def.label,
        icon: itemIcon(def.label),
        items: list,
        totalRemain: list.reduce((s, i) => s + i.remain, 0),
      };
    })
    .filter((g) => g.items.length);
}

function diffFromPrevious(prev, items, sendTime) {
  const outOfSale = [];
  const returnedToSale = [];
  if (!prev?.items) return { outOfSale, returnedToSale };

  for (const item of items) {
    const code = item.ITEM_CODE;
    const rem = Number(item.QTY_REMAIN || 0);
    const qin = Number(item.QTY_IN || 0);
    const prevRem = Number(prev.items[code]?.remain ?? -1);
    const prevIn = Number(prev.items[code]?.in ?? -1);
    const name = displayName(item.ITEM_NAME);

    if (rem === 0 && prevRem > 0) {
      outOfSale.push({ name, time: sendTime.label12 });
    }
    // عاد للبيع: إمّا كان نافداً (0) وعاد، أو طُبخت منه دفعة جديدة وأُضيفت (زاد QTY_IN) وهو متوفر الآن
    const restocked = prevIn >= 0 && qin > prevIn;
    if (rem > 0 && (prevRem === 0 || restocked)) {
      const added = restocked ? qin - prevIn : rem;
      returnedToSale.push({ name, remain: rem, added, time: sendTime.label12 });
    }
  }
  return { outOfSale, returnedToSale };
}

// كل الأصناف النافدة حالياً (المتبقي = 0 وكان لها داخل اليوم)
// مع تقدير وقت النفاد من أول لقطة ظهر فيها الصنف = 0 اليوم
// الأصناف التي نفدت اليوم من سجلّ الأحداث الدائم — الاسم ووقت النفاد ثابتان طوال اليوم
function buildOutOfSale(outEvents) {
  const events = Array.isArray(outEvents) ? outEvents : [];
  return events
    .filter((e) => classifyBase(e.item_name) !== 'other')
    .map((e) => ({
      name: e.item_name,
      time: e.out_time,
      icon: itemIcon(e.item_name),
    }));
}

// الأصناف التي عادت للبيع اليوم من سجلّ الأحداث الدائم — الاسم والوقت يبقيان طوال اليوم
function buildReturnedToSale(returnEvents) {
  const events = Array.isArray(returnEvents) ? returnEvents : [];
  return events
    .filter((e) => classifyBase(e.item_name) !== 'other')
    .map((e) => ({
      name: e.item_name,
      added: Number(e.added || 0),
      time: e.return_time,
      icon: itemIcon(e.item_name),
    }));
}

function analyzeDashboard(data, ctx = {}) {
  const allItems = Array.isArray(data?.ITEM_DETAILS) ? data.ITEM_DETAILS : [];
  // الأصناف الأساسية فقط (لحم/دجاج/سمك/ضلع/كتف) — التقرير كله مبني عليها
  // حتى يتطابق «إجمالي المتبقي» مع مجموع الأقسام المعروضة (تُستبعد الأرز/المشروبات/الإضافات).
  const items = allItems.filter((i) => classifyBase(i.ITEM_NAME) !== 'other');
  const reportDate = ctx.reportDate || getReportDate();
  const sendTime = ctx.sendTime || getSendTimeBaghdad();
  const prev = ctx.prev || null;

  const returnedToSale = buildReturnedToSale(ctx.returnEvents);
  const outOfSale = buildOutOfSale(ctx.outEvents);

  const enriched = items.map((item) => {
    const status = itemStatus(item);
    return {
      ...item,
      rawName: item.ITEM_NAME,
      name: displayName(item.ITEM_NAME),
      remain: Number(item.QTY_REMAIN || 0),
      status,
      icon: itemIcon(item.ITEM_NAME),
    };
  });

  const withStock = enriched.filter((i) => i.remain > 0);
  const critical = withStock.filter((i) => i.status.key === 'critical');
  const atRisk = withStock.filter((i) => i.status.key === 'risk');

  const baseCategories = buildBaseCategories(items);
  const remainTotal = baseCategories.reduce((s, c) => s + c.remain, 0);
  const dayIn = items.reduce((s, i) => s + Number(i.QTY_IN || 0), 0);
  const daySold = items.reduce((s, i) => s + Number(i.QTY_OUT || 0), 0);
  const consumePct = dayIn > 0 ? Math.round((daySold / dayIn) * 100) : 0;

  return {
    reportDate,
    sendTime,
    totals: {
      remain: remainTotal,
      critical: critical.length,
      atRisk: atRisk.length,
      outOfSale: outOfSale.length,
      returned: returnedToSale.length,
      dayIn,
      daySold,
      consumePct,
    },
    baseCategories,
    categoryDetails: buildCategoryDetails(items),
    outOfSale,
    returnedToSale,
  };
}

function analyzeData(data, ctx = {}) {
  const dash = analyzeDashboard(data, ctx);
  return { ...dash, items: data?.ITEM_DETAILS || [] };
}

const LOGO_SVG = `<svg viewBox="0 0 48 48" width="44" height="44" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="24" cy="24" r="22" stroke="#fff" stroke-width="2" opacity=".9"/>
  <path d="M14 28c0-6 4-12 10-12s10 6 10 12" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
  <ellipse cx="24" cy="28" rx="12" ry="4" stroke="#fff" stroke-width="2"/>
  <path d="M18 18l6-6 6 6" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function buildHtml(data, ctx = {}) {
  const reportDate = ctx.reportDate || getReportDate();
  const sendTime = ctx.sendTime || getSendTimeBaghdad();
  const d = analyzeDashboard(data, { ...ctx, reportDate, sendTime });
  const dateLabel = fmtDateNumeric(reportDate);

  const statCards = [
    { icon: icon('box', 18, '#15803d'), label: 'إجمالي المتبقي', value: `${fmtNum(d.totals.remain)} نفر`, cls: 'c-green' },
    { icon: icon('alert', 18, '#dc2626'), label: 'أصناف حرجة', value: `${fmtNum(d.totals.critical)} أصناف`, cls: 'c-red' },
    { icon: icon('warning', 18, '#d97706'), label: 'تحت الخطر', value: `${fmtNum(d.totals.atRisk)} أصناف`, cls: 'c-orange' },
    { icon: icon('ban', 18, '#b91c1c'), label: 'خرجت من البيع', value: `${fmtNum(d.totals.outOfSale)} صنف`, cls: 'c-red-soft' },
    { icon: icon('refresh', 18, '#2563eb'), label: 'عادت للبيع', value: `${fmtNum(d.totals.returned)} صنف`, cls: 'c-blue' },
  ].map((c) => `
    <div class="stat ${c.cls}">
      <div class="stat-ico">${c.icon}</div>
      <div class="stat-body">
        <div class="stat-lbl">${c.label}</div>
        <div class="stat-val">${c.value}</div>
      </div>
    </div>`).join('');

  const categoryRows = d.baseCategories.length
    ? d.baseCategories.map((c) => `
      <tr>
        <td class="item-cell"><span class="ico">${c.icon}</span><span>${c.name}</span></td>
        <td class="num">${fmtNum(c.remain)} نفر${c.dishes ? ` <span class="sub">· ${fmtNum(c.dishes)} طبق متوفر</span>` : ''}</td>
        <td><span class="badge ${c.status.cls}">${c.status.label}</span></td>
      </tr>`).join('')
    : '<tr><td colspan="3" class="empty-row">لا توجد بيانات أصناف حالياً</td></tr>';

  const returnedRows = d.returnedToSale.length
    ? d.returnedToSale.map((r) => `
      <div class="mini-row">
        <span class="mini-item"><span class="ico">${itemIcon(r.name)}</span>${r.name}</span>
        <span class="muted">${r.added ? `+${fmtNum(r.added)} نفر` : 'عادت'}${r.time ? ` · ${r.time}` : ''}</span>
      </div>`).join('')
    : '<div class="empty-box">لا أصناف عادت للبيع اليوم</div>';

  const outRows = d.outOfSale.length
    ? d.outOfSale.map((o) => `
      <div class="mini-row">
        <span class="mini-item"><span class="ico">${o.icon || itemIcon(o.name)}</span>${o.name}</span>
        <span class="muted">${o.time}</span>
      </div>`).join('')
    : '<div class="empty-box">لا أصناف نافدة حالياً</div>';

  const detailSections = d.categoryDetails.length
    ? d.categoryDetails.map((g) => `
      <section class="cat-block">
        <div class="cat-head">
          <span class="ico">${g.icon}</span>
          <span>${g.label}</span>
          <span class="cat-total">الإجمالي المتبقي: ${fmtNum(g.totalRemain)} نفر · ${fmtNum(g.items.length)} صنف</span>
        </div>
        <table class="detail-table">
          <thead>
            <tr>
              <th>الصنف</th>
              <th>الداخل</th>
              <th>المباع</th>
              <th>المتبقي</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            ${g.items.map((i) => `
            <tr>
              <td class="item-cell"><span class="ico">${i.icon}</span><span>${i.name}</span></td>
              <td class="num">${fmtNum(i.qin)}</td>
              <td class="num">${fmtNum(i.qout)}</td>
              <td class="num">${fmtNum(i.remain)}</td>
              <td><span class="badge ${i.status.cls}">${i.status.label}</span></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </section>`).join('')
    : '<div class="empty-box">لا توجد تفاصيل أصناف</div>';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <style>
    ${fontFaceCss()}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Cairo', 'Segoe UI', Tahoma, 'Noto Sans Arabic', Arial, sans-serif;
      color: #0f172a;
      background: #f1f5f9;
      font-size: 12px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    .page { padding: 14px 16px 10px; }
    .header {
      background: linear-gradient(135deg, #0b3d2e 0%, #14532d 55%, #166534 100%);
      color: #fff;
      border-radius: 14px;
      padding: 14px 18px;
      display: grid;
      grid-template-columns: auto 1fr auto;
      gap: 14px;
      align-items: center;
      margin-bottom: 12px;
    }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-txt .sub { font-size: 9px; opacity: .85; letter-spacing: .5px; }
    .brand-txt .name { font-size: 13px; font-weight: 800; }
    .title-block { text-align: center; }
    .title-block h1 { font-size: 21px; font-weight: 800; margin-bottom: 2px; }
    .title-block .brand-name { font-size: 13px; opacity: .9; }
    .meta { text-align: left; font-size: 11px; line-height: 1.7; opacity: .95; }
    .stats {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
      margin-bottom: 12px;
    }
    .glance {
      background: linear-gradient(135deg, #0b3d2e, #14532d);
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 12px;
      box-shadow: 0 1px 2px rgba(15,23,42,.06);
    }
    .glance-hd {
      color: #d1fae5;
      font-size: 11.5px;
      font-weight: 800;
      padding: 7px 14px 0;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .glance-body {
      display: flex;
      align-items: stretch;
      padding: 6px 8px 10px;
    }
    .gcell { flex: 1; text-align: center; padding: 4px 6px; }
    .gsep { width: 1px; background: rgba(255,255,255,.14); margin: 4px 0; }
    .gval { font-size: 22px; font-weight: 800; line-height: 1.1; }
    .gval.gin { color: #6ee7b7; }
    .gval.gout { color: #fcd34d; }
    .gval.grem { color: #ffffff; }
    .gval.gpct { color: #f0abfc; }
    .glbl { font-size: 10.5px; color: #a7c3b6; margin-top: 3px; font-weight: 600; }
    .stat {
      background: #fff;
      border-radius: 12px;
      padding: 10px 10px;
      display: flex;
      gap: 8px;
      align-items: center;
      border: 1px solid #e2e8f0;
      box-shadow: 0 1px 2px rgba(15,23,42,.04);
    }
    .stat-ico { display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .stat-ico svg { display: block; }
    .stat-lbl { color: #475569; font-size: 10.5px; margin-bottom: 2px; font-weight: 600; }
    .stat-val { font-size: 19px; font-weight: 800; color: #0f172a; }
    .c-green .stat-val { color: #15803d; }
    .c-red .stat-val { color: #dc2626; }
    .c-orange .stat-val { color: #d97706; }
    .c-red-soft .stat-val { color: #b91c1c; }
    .c-blue .stat-val { color: #2563eb; }
    .main-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      margin-bottom: 10px;
    }
    .panel {
      background: #fff;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      overflow: hidden;
      box-shadow: 0 1px 2px rgba(15,23,42,.04);
    }
    .panel-hd {
      background: #14532d;
      color: #fff;
      padding: 10px 14px;
      font-weight: 800;
      font-size: 14px;
    }
    table { width: 100%; border-collapse: collapse; }
    th {
      background: #f1f5f9;
      color: #334155;
      font-size: 11.5px;
      font-weight: 800;
      padding: 9px 12px;
      text-align: right;
      border-bottom: 2px solid #cbd5e1;
    }
    td {
      padding: 10px 12px;
      border-bottom: 1px solid #e8edf2;
      font-size: 13px;
      vertical-align: middle;
    }
    .item-cell { font-weight: 700; font-size: 13.5px; display: flex; align-items: center; gap: 7px; }
    .ico { display: inline-flex; align-items: center; flex-shrink: 0; }
    .num { font-weight: 800; font-size: 14.5px; color: #0f172a; white-space: nowrap; }
    .num .sub { font-weight: 500; color: #94a3b8; font-size: 10px; }
    .badge {
      display: inline-block;
      padding: 4px 11px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 800;
    }
    .st-critical { background: #fee2e2; color: #b91c1c; }
    .st-risk { background: #ffedd5; color: #c2410c; }
    .st-out { background: #fecaca; color: #991b1b; }
    .st-ok { background: #dcfce7; color: #166534; }
    .bottom-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
      margin-bottom: 10px;
    }
    .lower { display: flex; flex-direction: column; gap: 10px; margin-bottom: 10px; }
    .out-panel { break-inside: avoid; page-break-inside: avoid; }
    .out-cols { columns: 3; column-gap: 20px; }
    .out-cols .mini-row { break-inside: avoid; }
    @media (max-width: 640px) { .out-cols { columns: 2; } }
    .mini-hd {
      padding: 9px 12px;
      font-weight: 800;
      font-size: 12.5px;
      border-bottom: 1px solid #e2e8f0;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .mini-hd.warn { background: #fff7ed; color: #c2410c; }
    .mini-hd.back { background: #eff6ff; color: #1d4ed8; }
    .mini-hd.out { background: #fef2f2; color: #b91c1c; }
    .mini-body { padding: 9px 12px; }
    .mini-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 0;
      border-bottom: 1px dashed #e2e8f0;
      font-size: 12px;
      align-items: center;
    }
    .mini-item { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; }
    .mini-row:last-child { border-bottom: none; }
    .muted { color: #475569; white-space: nowrap; font-weight: 600; }
    .mini-more { padding: 6px 0 0; font-size: 10px; color: #b91c1c; font-weight: 700; text-align: center; }
    .note {
      text-align: center;
      color: #94a3b8;
      font-size: 9.5px;
      padding: 6px 8px 0;
    }
    .empty-row, .empty-box {
      text-align: center;
      color: #94a3b8;
      padding: 16px 8px;
      font-size: 11.5px;
    }
    /* ===== صفحة التفاصيل ===== */
    .page-2 { page-break-before: always; }
    .detail-hd {
      background: linear-gradient(135deg, #0b3d2e 0%, #14532d 55%, #166534 100%);
      color: #fff;
      border-radius: 14px;
      padding: 12px 18px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .detail-hd h2 { font-size: 19px; font-weight: 800; }
    .detail-hd .detail-meta { font-size: 11.5px; opacity: .9; text-align: left; }
    .cat-block {
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 10px;
      box-shadow: 0 1px 2px rgba(15,23,42,.04);
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .cat-head {
      background: #14532d;
      color: #fff;
      padding: 10px 14px;
      font-weight: 800;
      font-size: 15px;
      display: flex;
      align-items: center;
      gap: 9px;
    }
    .cat-head .ico svg { color: #fff !important; }
    .cat-head .cat-total {
      margin-inline-start: auto;
      font-weight: 600;
      font-size: 12px;
      opacity: .92;
    }
    .detail-table th:not(:first-child),
    .detail-table td:not(:first-child) { text-align: center; }
  </style>
</head>
<body>
  <div class="page">
    <header class="header">
      <div class="brand">
        ${LOGO_SVG}
        <div class="brand-txt">
          <div class="sub">MANDI AL YEMEN</div>
          <div class="name">${BRAND}</div>
        </div>
      </div>
      <div class="title-block">
        <h1>تقرير المتبقي</h1>
        <div class="brand-name">${BRAND}</div>
      </div>
      <div class="meta">
        <div>الوقت: ${d.sendTime.label12}</div>
        <div>التاريخ: ${dateLabel}</div>
        <div>سبب الإرسال: ${ctx.scheduleLabel ? `تقرير مجدول (${ctx.scheduleLabel})` : 'تقرير مجدول'}</div>
      </div>
    </header>

    <div class="stats">${statCards}</div>

    <div class="glance">
      <div class="glance-hd">${icon('box', 15, '#fff')} لمحة الحركة اليومية</div>
      <div class="glance-body">
        <div class="gcell"><div class="gval gin">${fmtNum(d.totals.dayIn)}</div><div class="glbl">الداخل اليوم</div></div>
        <div class="gsep"></div>
        <div class="gcell"><div class="gval gout">${fmtNum(d.totals.daySold)}</div><div class="glbl">المباع اليوم</div></div>
        <div class="gsep"></div>
        <div class="gcell"><div class="gval grem">${fmtNum(d.totals.remain)}</div><div class="glbl">المتبقي</div></div>
        <div class="gsep"></div>
        <div class="gcell"><div class="gval gpct">${fmtNum(d.totals.consumePct)}%</div><div class="glbl">نسبة الاستهلاك</div></div>
      </div>
    </div>

    <div class="main-grid">
      <section class="panel">
        <div class="panel-hd">الأصناف الأساسية المتبقية الآن</div>
        <table>
          <thead>
            <tr>
              <th>الصنف</th>
              <th>المتبقي</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${categoryRows}</tbody>
        </table>
      </section>
    </div>

    <div class="lower">
      <section class="panel">
        <div class="mini-hd back">${icon('refresh', 14, '#1d4ed8')} أصناف عادت للبيع</div>
        <div class="mini-body">${returnedRows}</div>
      </section>
      <section class="panel out-panel">
        <div class="mini-hd out">${icon('ban', 14, '#b91c1c')} أصناف خرجت من البيع${d.outOfSale.length ? ` (${fmtNum(d.outOfSale.length)})` : ''}</div>
        <div class="mini-body out-cols">${outRows}</div>
      </section>
    </div>

    <p class="note">ملاحظة: يتم إخفاء الأصناف ذات الرصيد صفر من القائمة الرئيسية، وتظهر فقط في الأقسام الخاصة بالتغييرات (خرجت من البيع / عادت للبيع).</p>
  </div>

  <div class="page page-2">
    <header class="detail-hd">
      <h2>تفاصيل الأصناف الأساسية</h2>
      <div class="detail-meta">
        <div>${BRAND} — ${dateLabel}</div>
        <div>الوقت: ${d.sendTime.label12}</div>
      </div>
    </header>
    ${detailSections}
  </div>
</body>
</html>`;
}

async function generatePdf(data, opts = {}) {
  const reportDate = opts.reportDate || getReportDate();
  const sendTime = opts.sendTime || getSendTimeBaghdad();
  const ctx = { ...(opts.history || opts.ctx || {}), scheduleLabel: opts.scheduleLabel || null };
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const safeDate = reportDate.replace(/\//g, '-');
  // رمز عشوائي في اسم الملف: الرابط غير قابل للتخمين (لا يصله إلا من يملك الرابط)
  const token = crypto.randomBytes(9).toString('hex');
  const outPath = path.join(REPORTS_DIR, `report-${safeDate}-${sendTime.fileSuffix}-${token}.pdf`);
  const html = buildHtml(data, { ...ctx, reportDate, sendTime });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-pdf-'));

  const launchOpts = {
    headless: true,
    userDataDir: tmpDir,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  };
  const chromePath = process.env.PDF_CHROME_PATH || process.env.CHROME_PATH;
  if (chromePath) launchOpts.executablePath = chromePath;

  let browser;
  try {
    browser = await puppeteer.launch(launchOpts);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
    await Promise.race([
      page.evaluateHandle('document.fonts.ready'),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
    await page.pdf({
      path: outPath,
      format: 'A4',
      landscape: true,
      printBackground: true,
      margin: { top: '8mm', bottom: '8mm', left: '8mm', right: '8mm' },
    });
  } finally {
    if (browser) await browser.close().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return outPath;
}

// يولّد التقرير كصورة PNG (بديل عن مستند PDF) — لأن إرسال المستندات يفشل على
// واجهة واتساب الحالية بخطأ getValidatedSender، بينما إرسال الصور يسلك مساراً مختلفاً.
async function generateImage(data, opts = {}) {
  const reportDate = opts.reportDate || getReportDate();
  const sendTime = opts.sendTime || getSendTimeBaghdad();
  const ctx = { ...(opts.history || opts.ctx || {}), scheduleLabel: opts.scheduleLabel || null };
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const safeDate = reportDate.replace(/\//g, '-');
  const outPath = path.join(REPORTS_DIR, `report-${safeDate}-${sendTime.fileSuffix}.png`);
  const html = buildHtml(data, { ...ctx, reportDate, sendTime });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-png-'));

  const launchOpts = {
    headless: true,
    userDataDir: tmpDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run', '--no-default-browser-check'],
  };
  const chromePath = process.env.PDF_CHROME_PATH || process.env.CHROME_PATH;
  if (chromePath) launchOpts.executablePath = chromePath;

  let browser;
  try {
    browser = await puppeteer.launch(launchOpts);
    const page = await browser.newPage();
    await page.setViewport({ width: 1160, height: 1400, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
    await Promise.race([
      page.evaluateHandle('document.fonts.ready'),
      new Promise((r) => setTimeout(r, 3000)),
    ]);
    await page.screenshot({ path: outPath, fullPage: true, type: 'png' });
  } finally {
    if (browser) await browser.close().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return outPath;
}

function cleanupPdf(filePath) {
  if (filePath && fs.existsSync(filePath)) fs.unlink(filePath, () => {});
}

// يحذف ملفات التقارير الأقدم من عدد الأيام المحدّد (افتراضياً يومان)
function cleanupOldReports(days = 2) {
  try {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    for (const name of fs.readdirSync(REPORTS_DIR)) {
      if (!/\.(pdf|png)$/i.test(name)) continue;
      const fp = path.join(REPORTS_DIR, name);
      try {
        if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp);
      } catch (e) { /* تجاهل ملفاً واحداً */ }
    }
  } catch (e) { /* المجلد غير موجود بعد */ }
}

module.exports = {
  generatePdf,
  generateImage,
  cleanupPdf,
  cleanupOldReports,
  REPORTS_DIR,
  buildHtml,
  analyzeData,
  analyzeDashboard,
  fmtDateDisplay,
  fmtDateNumeric,
  getReportDate,
  getSendTimeBaghdad,
};
