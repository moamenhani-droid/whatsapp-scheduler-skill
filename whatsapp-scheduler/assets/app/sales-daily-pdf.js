// توليد PDF لتقرير المبيعات اليومي الشامل (عربي RTL) — نقدي/آجل · القنوات · التطبيقات · أعلى الأصناف
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const puppeteer = require('puppeteer');

const REPORTS_DIR = path.join(__dirname, 'uploads', 'reports');
const BRAND = 'مندي اليمن';

let FONT_CSS = null;
function fontFaceCss() {
  if (FONT_CSS !== null) return FONT_CSS;
  const dir = path.join(__dirname, 'assets', 'fonts');
  const faces = [];
  for (const w of [400, 600, 700, 800]) {
    try {
      const b64 = fs.readFileSync(path.join(dir, `cairo-${w}.woff2`)).toString('base64');
      faces.push(`@font-face{font-family:'Cairo';font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2');}`);
    } catch { /* fallback لخط النظام */ }
  }
  FONT_CSS = faces.join('\n');
  return FONT_CSS;
}

function fmtNum(n) { return Number(n ?? 0).toLocaleString('en-US'); }
function fmtMoney(n) { return `${fmtNum(Math.round(Number(n || 0)))} د.ع`; }

const CH_ICON = {
  'صالة': '<path d="M4 10h16M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3M5 10l1 10h12l1-10"/>',
  'تطبيقات': '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M10 18h4"/>',
  'ديليفري': '<path d="M3 13h13V6H3zM16 8h3l3 3v2h-6M5.5 20a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM18.5 20a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/>',
  'سفري': '<path d="M6 2h12l-1 6H7zM7 8l-1 12h12l-1-12"/>',
};
function chIcon(name, color) {
  const p = CH_ICON[name] || '<circle cx="12" cy="12" r="9"/>';
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0">${p}</svg>`;
}
function itemIcon(name) {
  const n = String(name || '');
  const col = /دجاج|شواية|كبسة|عدني|مريش/.test(n) ? '#d97706'
    : /سمك|سمچ/.test(n) ? '#0284c7'
    : /ضلع|كتف|بخاري|براسو/.test(n) ? '#7c3aed'
    : /لحم|كوشت|گوشت|مظبي|مدفون|حنيذ|مخمود|مندي|منسف/.test(n) ? '#b91c1c'
    : '#64748b';
  return `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${col};margin-inline-start:6px"></span>`;
}

const CH_COLORS = { 'صالة': '#15803d', 'تطبيقات': '#7c3aed', 'ديليفري': '#2563eb', 'سفري': '#d97706' };

function buildSalesHtml(a, ctx = {}) {
  const dateLabel = ctx.dateLabel || '';
  const kpis = [
    { lbl: 'إجمالي المبيعات', val: fmtMoney(a.totals.totalSales), cls: 'k-green' },
    { lbl: 'عدد الطلبات', val: fmtNum(a.totals.orders), cls: 'k-blue' },
    { lbl: 'متوسط الفاتورة', val: fmtMoney(a.totals.avgBill), cls: 'k-gold' },
    { lbl: 'أصناف مباعة', val: fmtNum(a.totals.itemCount), cls: 'k-teal' },
  ].map((k) => `<div class="kpi ${k.cls}"><div class="kv">${k.val}</div><div class="kl">${k.lbl}</div></div>`).join('');

  const payRows = (a.payment || []).map((p) => `
    <div class="bar-row">
      <div class="bar-top"><span class="bn">${p.name}</span><span class="bv">${fmtMoney(p.sales)} · ${p.pct}%</span></div>
      <div class="bar"><div class="bar-fill ${p.name === 'نقدي' ? 'bf-cash' : 'bf-credit'}" style="width:${Math.min(100, p.pct)}%"></div></div>
    </div>`).join('') || '<div class="empty">لا بيانات</div>';

  const chRows = (a.channels || []).map((c) => `
    <div class="ch">
      <div class="ch-ic">${chIcon(c.name, CH_COLORS[c.name] || '#14532d')}</div>
      <div class="ch-b">
        <div class="ch-top"><span>${c.name}</span><span class="ch-pct">${c.pct}%</span></div>
        <div class="ch-val">${fmtMoney(c.sales)}</div>
        <div class="bar sm"><div class="bar-fill" style="width:${Math.min(100, c.pct)}%;background:${CH_COLORS[c.name] || '#14532d'}"></div></div>
      </div>
    </div>`).join('') || '<div class="empty">لا بيانات</div>';

  const appRows = (a.apps || []).length
    ? a.apps.map((ap, i) => `
      <tr>
        <td class="rk">${i + 1}</td>
        <td class="an">${ap.name}</td>
        <td class="num">${fmtNum(ap.orders)}</td>
        <td class="num">${fmtMoney(ap.sales)}</td>
        <td class="num muted">${ap.pct}%</td>
      </tr>`).join('')
    : '<tr><td colspan="5" class="empty">لا مبيعات تطبيقات</td></tr>';

  const itemRows = (a.topItems || []).length
    ? a.topItems.map((it, i) => `
      <tr>
        <td class="rk">${i + 1}</td>
        <td class="an">${itemIcon(it.name)}${it.name}</td>
        <td class="num">${fmtNum(it.qty)}</td>
        <td class="num">${fmtMoney(it.value)}</td>
      </tr>`).join('')
    : '<tr><td colspan="4" class="empty">لا بيانات</td></tr>';

  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><style>
    ${fontFaceCss()}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Cairo','Segoe UI',Tahoma,sans-serif;color:#0f172a;background:#f1f5f9;font-size:12px;line-height:1.5;-webkit-font-smoothing:antialiased}
    .page{padding:14px 16px 10px}
    .header{background:linear-gradient(135deg,#0b3d2e,#14532d 60%,#166534);color:#fff;border-radius:14px;padding:14px 18px;display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;margin-bottom:12px}
    .brand .sub{font-size:9.5px;opacity:.85;letter-spacing:.5px}.brand .name{font-size:14px;font-weight:800}
    .title{text-align:center}.title h1{font-size:21px;font-weight:800}.title span{font-size:12px;opacity:.9}
    .meta{text-align:left;font-size:11px;line-height:1.7;opacity:.95}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:12px}
    .kpi{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 10px;text-align:center}
    .kv{font-size:17px;font-weight:800}.kl{font-size:10.5px;color:#64748b;margin-top:3px;font-weight:600}
    .k-green .kv{color:#15803d}.k-blue .kv{color:#2563eb}.k-gold .kv{color:#b45309}.k-teal .kv{color:#0e7490}
    .grid2{display:grid;grid-template-columns:1fr 1fr;gap:11px;margin-bottom:11px}
    .panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}
    .panel-hd{background:#14532d;color:#fff;padding:9px 14px;font-weight:800;font-size:13.5px;display:flex;align-items:center;gap:7px}
    .panel-hd.gold{background:#b45309}.panel-hd.purple{background:#6d28d9}
    .panel-b{padding:13px 15px}
    .bar-row{margin-bottom:12px}.bar-row:last-child{margin-bottom:0}
    .bar-top{display:flex;justify-content:space-between;margin-bottom:5px;font-size:13px}.bn{font-weight:800}.bv{color:#475569;font-weight:600;font-size:12px}
    .bar{height:11px;background:#eef2f0;border-radius:999px;overflow:hidden}.bar.sm{height:7px}
    .bar-fill{height:100%;border-radius:999px}.bf-cash{background:#15803d}.bf-credit{background:#d97706}
    .ch{display:flex;gap:11px;align-items:flex-start;margin-bottom:13px}.ch:last-child{margin-bottom:0}
    .ch-ic{width:30px;height:30px;border-radius:8px;background:#f1f5f9;display:grid;place-items:center;flex-shrink:0}
    .ch-b{flex:1}.ch-top{display:flex;justify-content:space-between;font-weight:800;font-size:13px}.ch-pct{color:#475569}
    .ch-val{font-size:12px;color:#334155;font-weight:700;margin:2px 0 5px}
    table{width:100%;border-collapse:collapse}
    th{background:#f1f5f9;color:#334155;font-size:11.5px;font-weight:800;padding:9px 12px;text-align:right;border-bottom:2px solid #cbd5e1}
    td{padding:9px 12px;border-bottom:1px solid #eef2f6;font-size:13px}
    tr:last-child td{border-bottom:none}
    .rk{color:#94a3b8;font-weight:800;width:28px}.an{font-weight:700}
    .num{text-align:center;font-weight:700;white-space:nowrap}.num.muted{color:#64748b;font-weight:600}
    th:not(:first-child):not(:nth-child(2)),td.num{text-align:center}
    .empty{text-align:center;color:#94a3b8;padding:16px}
    .note{text-align:center;color:#94a3b8;font-size:9.5px;padding:8px 8px 0}
  </style></head><body>
  <div class="page">
    <header class="header">
      <div class="brand"><div class="sub">MANDI AL YEMEN</div><div class="name">${BRAND}</div></div>
      <div class="title"><h1>تقرير المبيعات اليومي</h1><span>${BRAND}</span></div>
      <div class="meta"><div>الوقت: ${a.timeLabel}</div><div>التاريخ: ${dateLabel}</div><div>سبب الإرسال: ${ctx.scheduleLabel ? `مجدول (${ctx.scheduleLabel})` : 'مجدول'}</div></div>
    </header>

    <div class="kpis">${kpis}</div>

    <div class="grid2">
      <section class="panel">
        <div class="panel-hd">أنواع الدفع</div>
        <div class="panel-b">${payRows}</div>
      </section>
      <section class="panel">
        <div class="panel-hd">قنوات البيع</div>
        <div class="panel-b">${chRows}</div>
      </section>
    </div>

    <section class="panel" style="margin-bottom:11px">
      <div class="panel-hd purple">مبيعات تطبيقات التوصيل</div>
      <table><thead><tr><th>#</th><th>التطبيق</th><th>الطلبات</th><th>المبيعات</th><th>النسبة</th></tr></thead><tbody>${appRows}</tbody></table>
    </section>

    <section class="panel">
      <div class="panel-hd gold">أعلى الأصناف مبيعاً</div>
      <table><thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>القيمة</th></tr></thead><tbody>${itemRows}</tbody></table>
    </section>

    <p class="note">تقرير المبيعات اليومي — ${BRAND} · مصدر البيانات: نظام سبيدو</p>
  </div></body></html>`;
}

async function generatePdf(analyzed, opts = {}) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const safeDate = String(opts.reportDate || '').replace(/\//g, '-');
  const outPath = path.join(REPORTS_DIR, `sales-${safeDate}-${opts.fileSuffix || 'x'}-${crypto.randomBytes(9).toString('hex')}.pdf`);
  const html = buildSalesHtml(analyzed, { dateLabel: opts.dateLabel, scheduleLabel: opts.scheduleLabel });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-sales-'));
  const launchOpts = {
    headless: true, userDataDir: tmpDir,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run'],
  };
  const chromePath = process.env.PDF_CHROME_PATH || process.env.CHROME_PATH;
  if (chromePath) launchOpts.executablePath = chromePath;
  let browser;
  try {
    browser = await puppeteer.launch(launchOpts);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
    await Promise.race([page.evaluateHandle('document.fonts.ready'), new Promise((r) => setTimeout(r, 3000))]);
    await page.pdf({ path: outPath, format: 'A4', landscape: true, printBackground: true, margin: { top: '8mm', bottom: '8mm', left: '8mm', right: '8mm' } });
  } finally {
    if (browser) await browser.close().catch(() => {});
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return outPath;
}

function cleanupPdf(p) { if (p && fs.existsSync(p)) fs.unlink(p, () => {}); }

// تقرير البحث الإحصائي — مجموع كل صنف مباع خلال فترة (من–إلى)
function buildSearchHtml(r) {
  const items = r.items || [];
  const totalQty = r.totalQty || items.reduce((s, i) => s + i.qty, 0);
  const rows = items.length
    ? items.map((it, i) => `
      <tr>
        <td class="rk">${i + 1}</td>
        <td class="an">${itemIcon(it.name)}${it.name}</td>
        <td class="num">${fmtNum(it.qty)}</td>
        <td class="num">${fmtMoney(it.value)}</td>
        <td class="num muted">${totalQty ? (Math.round((it.qty / totalQty) * 1000) / 10) : 0}%</td>
      </tr>`).join('')
    : '<tr><td colspan="5" class="empty">لا مبيعات في هذه الفترة</td></tr>';
  const kpis = [
    { lbl: 'إجمالي المبيعات', val: fmtMoney(r.totalValue), cls: 'k-green' },
    { lbl: 'عدد الطلبات', val: fmtNum(r.orders), cls: 'k-blue' },
    { lbl: 'إجمالي الكميات', val: fmtNum(totalQty), cls: 'k-gold' },
    { lbl: 'عدد الأصناف', val: fmtNum(r.itemCount || items.length), cls: 'k-teal' },
  ].map((k) => `<div class="kpi ${k.cls}"><div class="kv">${k.val}</div><div class="kl">${k.lbl}</div></div>`).join('');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"/><style>
    ${fontFaceCss()}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Cairo','Segoe UI',Tahoma,sans-serif;color:#0f172a;background:#f1f5f9;font-size:12px;line-height:1.5;-webkit-font-smoothing:antialiased}
    .page{padding:14px 16px 10px}
    .header{background:linear-gradient(135deg,#0b3d2e,#14532d 60%,#166534);color:#fff;border-radius:14px;padding:16px 20px;text-align:center;margin-bottom:12px}
    .header h1{font-size:21px;font-weight:800}
    .header .rng{font-size:14px;margin-top:4px;color:#d1fae5;font-weight:700}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:12px}
    .kpi{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 10px;text-align:center}
    .kv{font-size:17px;font-weight:800}.kl{font-size:10.5px;color:#64748b;margin-top:3px;font-weight:600}
    .k-green .kv{color:#15803d}.k-blue .kv{color:#2563eb}.k-gold .kv{color:#b45309}.k-teal .kv{color:#0e7490}
    .panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}
    .panel-hd{background:#14532d;color:#fff;padding:9px 14px;font-weight:800;font-size:13.5px}
    table{width:100%;border-collapse:collapse}
    th{background:#f1f5f9;color:#334155;font-size:11.5px;font-weight:800;padding:9px 12px;text-align:right;border-bottom:2px solid #cbd5e1}
    td{padding:8px 12px;border-bottom:1px solid #eef2f6;font-size:12.5px}
    tr:last-child td{border-bottom:none}
    .rk{color:#94a3b8;font-weight:800;width:28px}.an{font-weight:700}
    .num{text-align:center;font-weight:700;white-space:nowrap}.num.muted{color:#64748b;font-weight:600}
    th:not(:first-child):not(:nth-child(2)){text-align:center}
    .empty{text-align:center;color:#94a3b8;padding:16px}
    .note{text-align:center;color:#94a3b8;font-size:9.5px;padding:8px 8px 0}
  </style></head><body>
  <div class="page">
    <header class="header">
      <h1>البحث الإحصائي للمبيعات</h1>
      <div class="rng">من ${r.fromDate} إلى ${r.toDate}</div>
    </header>
    <div class="kpis">${kpis}</div>
    <section class="panel">
      <div class="panel-hd">مجموع كل صنف مباع خلال الفترة (${fmtNum(r.itemCount || items.length)} صنف)</div>
      <table><thead><tr><th>#</th><th>الصنف</th><th>الكمية المباعة</th><th>القيمة</th><th>النسبة</th></tr></thead><tbody>${rows}</tbody></table>
    </section>
    <p class="note">${BRAND} · مصدر البيانات: نظام سبيدو</p>
  </div></body></html>`;
}

module.exports = { buildSalesHtml, buildSearchHtml, generatePdf, cleanupPdf };
