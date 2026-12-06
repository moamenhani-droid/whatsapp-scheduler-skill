// معاينة الواجهة أثناء التطوير فقط: يخدم public/ مع API وهمي (بلا واتساب ولا قاعدة بيانات).
// لا يُنشر على الخادم. التشغيل: node scripts/ui-preview.js ثم http://localhost:4601
// للتنقّل بين حالات واتساب: http://localhost:4601/__state/qr  (ready | qr | loading | disconnected | error)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 4601;
const PUB = path.join(__dirname, '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png',
};

// QR وهمي صغير (SVG) لمعاينة لوحة الربط
const FAKE_QR = 'data:image/svg+xml;base64,' + Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" shape-rendering="crispEdges"><rect width="21" height="21" fill="#fff"/>' +
  Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919 + (i >> 3) * 31) % 5 < 2 ? `<rect x="${i % 21}" y="${Math.floor(i / 21)}" width="1" height="1"/>` : '')).join('') +
  '</svg>').toString('base64');
let waState = 'ready';

const chats = {
  contacts: [
    { id: '9647700000001@c.us', name: 'مدير الفرع' }, { id: '9647700000002@c.us', name: 'مسؤول التوصيل' },
    { id: '9647700000003@c.us', name: 'مورّد المواد' }, { id: '9647700000004@c.us', name: 'Supplier Erbil' },
    ...Array.from({ length: 40 }, (_, i) => ({ id: `96477100000${String(i).padStart(2, '0')}@c.us`, name: `زبون ${i + 1}` })),
  ],
  groups: [
    { id: '120363000000000001@g.us', name: 'كروب السائقين' }, { id: '120363000000000002@g.us', name: 'جرد زمني' },
    { id: '120363000000000003@g.us', name: 'حسابات — مندي اليمن' },
  ],
};
const R = (type, i) => (type === 'group'
  ? { type, id: chats.groups[i].id, label: chats.groups[i].name }
  : { type, id: chats.contacts[i].id, label: chats.contacts[i].name });

let nextId = 60;
let messages = [
  { id: 52, recipients: [R('contact', 0)], msg_type: 'text', text: 'test', schedule_type: 'now', scheduled_display: 'الآن', status: 'sent', run_count: 1 },
  { id: 51, recipients: [R('contact', 2)], msg_type: 'text', text: 'السلام عليكم لا تنسى إرسال فاتورة هذا الشهر', section: 'حسابات', schedule_type: 'once', scheduled_utc: '2026-11-20T05:30:00.000Z', scheduled_display: 'مرة واحدة 20-11-2026 08:30 (بغداد)', status: 'pending', run_count: 0 },
  { id: 50, recipients: [R('group', 0), R('contact', 1)], msg_type: 'text', text: 'تذكير يومي: تجهيز مستلزمات السفري (أكياس، علب، صوصات) قبل الافتتاح', schedule_type: 'daily', scheduled_display: 'يومياً 09:00 (بغداد) — عدا الجمعة', status: 'active', run_count: 41, times: ['09:00'], exclude_dows: [5] },
  { id: 49, recipients: [R('contact', 3)], msg_type: 'text', text: 'السلام عليكم، يرجى تجهيز الطلبية الأسبوعية قبل موعد الشحن', schedule_type: 'weekly', rule_dow: 6, scheduled_display: 'كل سبت 10:00 (بغداد)', status: 'active', run_count: 7, times: ['10:00'] },
  { id: 48, recipients: [R('group', 2)], msg_type: 'file', file_name: 'كشف-حساب-تشرين.pdf', text: 'كشف الحساب الشهري', section: 'حسابات', schedule_type: 'monthly', rule_dom: 1, scheduled_display: 'يوم 1 من كل شهر 11:00 (بغداد)', status: 'active', run_count: 3, times: ['11:00'] },
  { id: 47, recipients: [R('contact', 1)], msg_type: 'image', file_name: 'عرض-الجمعة.jpg', text: 'عرض الجمعة', schedule_type: 'once', scheduled_utc: '2026-11-06T09:00:00.000Z', scheduled_display: 'مرة واحدة 06-11-2026 12:00 (بغداد)', status: 'failed', error: 'واتساب غير متصل حالياً', run_count: 0 },
  { id: 46, recipients: [R('contact', 0)], msg_type: 'text', text: 'تذكير: تجديد عقد الإيجار', schedule_type: 'yearly', scheduled_utc: '2026-03-01T06:00:00.000Z', scheduled_display: 'سنوياً 1 آذار 09:00 (بغداد)', status: 'cancelled', run_count: 1, times: ['09:00'] },
];
let sections = [
  { id: 1, name: 'حسابات', members: [R('group', 2), R('contact', 2)] },
  { id: 2, name: 'التوصيل', members: [R('group', 0), R('contact', 1)] },
];
let templates = [
  { id: 1, name: 'تذكير فاتورة', content: 'السلام عليكم ورحمة الله وبركاته\nيرجى إرسال فاتورة هذا الأسبوع لمطعم مندي اليمن.' },
  { id: 2, name: 'طلب تجهيز', content: 'السلام عليكم، ضروري تكون الطلبية جاهزة قبل الساعة 8 مساءً.' },
];
let logs = [
  { id: 3, ts: new Date(Date.now() - 3600e3).toISOString(), source: 'console', message: '[تقرير] فشل: فشل الإرسال لكل المستلمين — 120363000000000002@g.us: واتساب غير متصل حالياً' },
  { id: 2, ts: new Date(Date.now() - 86400e3).toISOString(), source: 'console', message: '[مبيعات] فشل الإرسال إلى 9647700000001@c.us انتهت مهلة الطلب' },
  { id: 1, ts: new Date(Date.now() - 2 * 86400e3).toISOString(), source: 'unhandledRejection', message: 'Error: connect ETIMEDOUT 10.0.0.5:3091' },
];

const inv = {
  enabled: true, running: true, apiConfigured: true, inWindow: true, recipients: [R('group', 1)],
  config: { mainAccountId: '000000000000000000000000', branch: 'BR01', limit: 1000, page: 1, startHour: 11, endHour: 23, intervalHours: 0, intervalMinutes: 15 },
  schedule: 'كل 15 دقيقة من 11:00 إلى 23:59 (بغداد)', lastRun: new Date(Date.now() - 6 * 60e3).toISOString(), runCount: 3805,
};
const daily = {
  enabled: true, running: true, inWindow: false, recipients: [R('contact', 0), R('contact', 1)],
  config: { startHour: 23, startMinute: 58, endHour: 23, intervalHours: 0, intervalMinutes: 0 },
  schedule: 'يومياً الساعة 23:58 (بغداد)', lastRun: new Date(Date.now() - 22 * 3600e3).toISOString(), runCount: 67,
};

// «فحص الطقس الآن» يدور بين الشدّات لمعاينة كل الحالات
const fc = (a, b, c) => [{ time: '23:00', level: a, prob: a ? 70 : 5 }, { time: '00:00', level: b, prob: b ? 85 : 10 }, { time: '01:00', level: c, prob: c ? 60 : 0 }];
const readings = [
  { level: 0, rate: 0, temp: 9.7, area: 'شارع شورش', label: 'لا مطر', forecast: fc(0, 1, 1) },
  { level: 1, rate: 1.2, temp: 9.1, area: 'شمال شورش', label: 'مطر خفيف', forecast: fc(1, 2, 2) },
  { level: 2, rate: 4.4, temp: 8.6, area: 'شرق شورش', label: 'مطر متوسط', forecast: fc(2, 3, 1) },
  { level: 3, rate: 12.8, temp: 8.2, area: 'شارع شورش', label: 'مطر قوي', forecast: fc(3, 2, 0) },
];
let readingIdx = 0;
const stamp = (r) => ({ ...r, checkedAt: new Date().toISOString() });
const wx = {
  enabled: false, running: false, recipients: [],
  config: { levels: { light: true, moderate: true, heavy: true }, intervalMin: 10, repeatMin: 120, notifyStop: false },
  location: 'أربيل — شارع شورش والمناطق القريبة', lastReading: stamp(readings[0]), lastAlert: null, alertCount: 0, lastError: null,
};

const PREVIEW_HTML = '<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;padding:32px"><h1 style="color:#15803d">معاينة التقرير</h1><p>هذه معاينة وهمية من خادم التطوير.</p></body></html>';
const SEARCH_ITEMS = ['مندي لحم', 'مندي دجاج', 'مظبي لحم', 'كبسة دجاج', 'حنيذ لحم', 'مدفون لحم', 'مخمود لحم', 'دجاج شواية', 'ضلع مظبي', 'مندي كتف', 'سمك سيباس', 'برياني', 'شوربة عدس', 'سلطة عربية', 'ماء', 'بيبسي']
  .map((name, i) => ({ name, qty: 420 - i * 23, value: (420 - i * 23) * (i < 11 ? 14000 : 2500) }));

function api(req, body, url) {
  const m = req.method;
  if (url === '/api/status') return waState === 'qr' ? { state: 'qr', qr: FAKE_QR } : { state: waState };
  if (url === '/api/login') return body.username && body.password === 'demo' ? { ok: true } : { __status: 401, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
  if (url === '/api/logout') return { ok: true };
  if (url === '/api/wa/logout') { waState = 'qr'; return { ok: true }; }
  if (url === '/api/chats' || url === '/api/chats/refresh') return chats;

  if (url === '/api/messages') return messages;
  if (url === '/api/schedule' || (m === 'PUT' && url.startsWith('/api/messages/'))) {
    // معاينة فقط: لا نحلّل multipart — نضيف/نحدّث رسالة رمزية
    if (m === 'PUT') { const id = Number(url.split('/').pop()); messages = messages.map((x) => (x.id === id ? { ...x, status: x.schedule_type === 'once' ? 'pending' : 'active', error: null } : x)); }
    else messages = [{ id: nextId++, recipients: [R('contact', 0)], msg_type: 'text', text: 'رسالة جديدة (معاينة)', schedule_type: 'once', scheduled_utc: new Date(Date.now() + 86400e3).toISOString(), scheduled_display: 'مرة واحدة — غداً', status: 'pending', run_count: 0 }, ...messages];
    return { ok: true };
  }
  if (url.startsWith('/api/cancel/')) { const id = Number(url.split('/').pop()); messages = messages.map((x) => (x.id === id ? { ...x, status: 'cancelled' } : x)); return { ok: true }; }
  if (url.startsWith('/api/delete/')) { const id = Number(url.split('/').pop()); messages = messages.filter((x) => x.id !== id); return { ok: true }; }

  if (url === '/api/sections' && m === 'GET') return sections;
  if (url === '/api/sections') { sections = [...sections, { id: Date.now(), name: body.name, members: [] }]; return sections; }
  let mm = url.match(/^\/api\/sections\/(\d+)\/(delete|members)$/);
  if (mm) {
    const id = Number(mm[1]);
    sections = mm[2] === 'delete' ? sections.filter((s) => s.id !== id) : sections.map((s) => (s.id === id ? { ...s, members: body.members || [] } : s));
    return sections;
  }
  if (url === '/api/templates' && m === 'GET') return templates;
  if (url === '/api/templates') { const t = { id: Date.now(), name: body.name, content: body.content }; templates = [t, ...templates]; return t; }
  mm = url.match(/^\/api\/templates\/(\d+)\/(delete|update)$/);
  if (mm) {
    const id = Number(mm[1]);
    templates = mm[2] === 'delete' ? templates.filter((t) => t.id !== id) : templates.map((t) => (t.id === id ? { ...t, name: body.name, content: body.content } : t));
    return { ok: true };
  }

  if (url === '/api/stats') return { total: 21705 + messages.length, today: 37, since: '2026-06-11' };
  if (url === '/api/logs') return { logs, count: logs.length };
  if (url === '/api/logs/clear') { const removed = logs.length; logs = []; return { ok: true, removed }; }

  if (url === '/api/sales-report') return inv;
  if (url === '/api/sales-report/start') { Object.assign(inv, { enabled: true, running: true, recipients: body.recipients, config: body.config, schedule: `كل ${body.config.intervalHours ? body.config.intervalHours + ' ساعة و' : ''}${body.config.intervalMinutes} دقيقة من ${body.config.startHour}:00 إلى ${body.config.endHour}:59 (بغداد)` }); return { ok: true, ...inv }; }
  if (url === '/api/sales-report/stop') { Object.assign(inv, { enabled: false, running: false }); return { ok: true, ...inv }; }
  if (url === '/api/sales-daily') return daily;
  if (url === '/api/sales-daily/start') { Object.assign(daily, { enabled: true, running: true, recipients: body.recipients, config: body.config }); return { ok: true, ...daily }; }
  if (url === '/api/sales-daily/stop') { Object.assign(daily, { enabled: false, running: false }); return { ok: true, ...daily }; }
  if (url.endsWith('/preview')) return { ok: true, html: PREVIEW_HTML };
  if (url === '/api/sales-report/test' || url === '/api/sales-daily/test') return { ok: true };
  if (url === '/api/sales-search') {
    return { ok: true, result: { items: SEARCH_ITEMS, fromDate: String(body.fromDate).replace(/-/g, '/'), toDate: String(body.toDate).replace(/-/g, '/'), itemCount: SEARCH_ITEMS.length, totalQty: 4000, totalValue: SEARCH_ITEMS.reduce((s, i) => s + i.value, 0), orders: 1873 } };
  }

  if (url === '/api/weather-alert') return wx;
  if (url === '/api/weather-alert/start') { Object.assign(wx, { enabled: true, running: true, recipients: body.recipients || [], config: body.config || wx.config }); return { ok: true, ...wx }; }
  if (url === '/api/weather-alert/stop') { Object.assign(wx, { enabled: false, running: false }); return { ok: true, ...wx }; }
  if (url === '/api/weather-alert/check') { readingIdx = (readingIdx + 1) % readings.length; wx.lastReading = stamp(readings[readingIdx]); return { ok: true, ...wx }; }
  if (url === '/api/weather-alert/test') { wx.lastReading = stamp(readings[readingIdx]); return { ok: true, ...wx }; }
  return {};
}

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url.startsWith('/__state/')) { waState = url.split('/').pop(); res.writeHead(302, { Location: '/' }); res.end(); return; }
  if (url.startsWith('/api/')) {
    let raw = '';
    req.on('data', (c) => { if (raw.length < 1e6) raw += c; });
    req.on('end', () => {
      let body = {};
      try { body = raw && raw.trim().startsWith('{') ? JSON.parse(raw) : {}; } catch { body = {}; }
      const out = api(req, body, url) || {};
      const status = out.__status || 200; delete out.__status;
      setTimeout(() => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(out));
      }, 180); // تأخير بسيط لمعاينة حالات التحميل
    });
    return;
  }
  const file = url === '/' ? 'index.html' : url === '/login' ? 'login.html' : url;
  const full = path.join(PUB, file);
  if (!full.startsWith(PUB) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  // نفس سياسة CSP التي يرسلها helmet في server.js — حتى تُكشف أي مخالفة قبل النشر
  const CSP = "default-src 'self';script-src 'self';style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;font-src 'self' https://fonts.gstatic.com;img-src 'self' data:;connect-src 'self';object-src 'none';frame-ancestors 'none';base-uri 'self';form-action 'self';script-src-attr 'none'";
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Content-Security-Policy': CSP });
  fs.createReadStream(full).pipe(res);
}).listen(PORT, () => console.log(`ui preview on http://localhost:${PORT}`));
