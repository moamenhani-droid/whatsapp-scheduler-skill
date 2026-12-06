// إدارة الاتصال بواتساب عبر whatsapp-web.js
// ترقيع المكتبة يسبق تحميلها: شيفرة الحقن تُقرأ لحظة require.
require('./scripts/patch-wwebjs')();
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const db = require('./database');

let client = null;
let qrDataUrl = null;
let state = 'starting'; // starting | loading | qr | authenticated | ready | disconnected | error
let groupsCache = [];
let contactsCache = [];
let intentional = false;
let initTimer = null;
let waOpChain = Promise.resolve();
let initInProgress = false;
let readyPollActive = false;
let recoverAttempts = 0;
const MAX_RECOVER = 3;
let clientEpoch = 0; // يتزايد مع كل عميل جديد — لتجاهل أحداث العملاء القدامى (الزومبي)

function isTransientWaError(msg) {
  return /detached|destroyed|closed|Target closed|Execution context|Protocol error/i.test(String(msg || ''));
}

// أخطاء سببها انقطاع الاتصال/المتصفّح — تستحق إعادة محاولة تلقائية عند عودة الاتصال
function isRetryableSendError(msg) {
  const m = String(msg || '');
  return isTransientWaError(m)
    || /واتساب غير متصل|واتساب غير جاهز|انقطع اتصال واتساب|Session closed|page has been closed|Navigation/i.test(m);
}

// مستمعون يُنادَون عند جاهزية الاتصال (تستعملهم إعادة المحاولة التلقائية)
const readyListeners = [];
function onReady(cb) { if (typeof cb === 'function') readyListeners.push(cb); }
function emitReady() {
  for (const cb of readyListeners) {
    try { cb(); } catch (e) { console.error('[واتساب] مستمع الجاهزية:', e.message || e); }
  }
}

function runWaOp(fn) {
  const op = waOpChain.then(fn);
  waOpChain = op.catch(() => {});
  return op;
}

async function ensureClientAlive() {
  if (!client || state !== 'ready') {
    const err = new Error('واتساب غير متصل حالياً');
    err.transient = true;
    throw err;
  }
  try {
    const s = await client.getState();
    if (s && s !== 'CONNECTED') {
      const err = new Error(`واتساب غير جاهز للإرسال (${s})`);
      err.transient = true;
      throw err;
    }
  } catch (e) {
    if (e.transient) throw e;
    if (isTransientWaError(e.message)) {
      // احتفظ بنص الخطأ الأصلي — بدونه يستحيل تشخيص سبب الانقطاع
      const err = new Error(`انقطع اتصال واتساب مؤقتاً — ${String(e.message || '').slice(0, 120)}`);
      err.transient = true;
      err.pageDead = true;
      throw err;
    }
    throw e;
  }
}

async function resolveSendId(rawId) {
  const id = String(rawId || '').trim();
  if (!id) throw new Error('معرّف المستلم غير صالح');
  // رقم بدون @ — حوّله عبر واتساب
  if (!id.includes('@')) {
    const digits = id.replace(/\D/g, '');
    if (!digits) throw new Error('رقم غير صالح');
    const numberId = await client.getNumberId(digits);
    if (!numberId) throw new Error('هذا الرقم غير مسجّل في واتساب');
    return numberId._serialized;
  }
  // على واجهة واتساب الحديثة يفشل الإرسال لعناوين @lid (خطأ getValidatedSender)،
  // بينما الإرسال لأرقام @c.us ينجح — فنحوّل @lid إلى رقمه إن أمكن قبل الإرسال.
  if (id.endsWith('@lid') && client?.pupPage) {
    try {
      const pn = await client.pupPage.evaluate((lid) => {
        try {
          const wid = window.require('WAWebWidFactory').createWid(lid);
          const M = window.require('WAWebLidMigrationUtils');
          const pnWid = (M && M.toPn && M.toPn(wid)) || null;
          return pnWid && pnWid._serialized ? pnWid._serialized : null;
        } catch (e) { return null; }
      }, id);
      if (pn && pn.endsWith('@c.us')) {
        console.log(`[واتساب] حوّلت ${id} ← ${pn} للإرسال`);
        return pn;
      }
    } catch (e) { /* أبقِ @lid إن تعذّر التحويل */ }
  }
  // معرّف واتساب جاهز — استخدمه مباشرة دون WidFactory
  return id;
}

// تشخيص لمرة واحدة: هل يمكن تحويل عناوين @lid المعروفة إلى أرقام؟
async function diagnoseLidResolve() {
  // معرّفات @lid للفحص تُمرَّر عبر DIAG_LID_IDS (مفصولة بفواصل) — فارغة افتراضياً فلا يحدث شيء
  const ids = String(process.env.DIAG_LID_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return;
  try {
    const out = await client.pupPage.evaluate((ids) => {
      const F = window.require('WAWebWidFactory');
      const M = window.require('WAWebLidMigrationUtils');
      return ids.map((lid) => {
        try {
          const pn = M && M.toPn ? M.toPn(F.createWid(lid)) : null;
          return lid + ' -> ' + (pn && pn._serialized ? pn._serialized : 'null');
        } catch (e) { return lid + ' -> ERR:' + (e && e.message); }
      });
    }, ids);
    console.log('[تشخيص-lid] ' + JSON.stringify(out));
  } catch (e) { console.log('[تشخيص-lid] فشل: ' + (e && e.message)); }
}

// العدّاد الدائم للرسائل المُرسلة — فشل التسجيل لا يجب أن يُفشل الإرسال نفسه
function countSent() {
  try { db.recordSend(); } catch (e) { console.error('[عدّاد] تعذّر تسجيل الإرسال:', e.message); }
}

async function sendOnce({ recipientId, msgType, text, filePath }) {
  await ensureClientAlive();
  const targetId = await resolveSendId(recipientId);
  let result;
  if (msgType === 'text') {
    result = await client.sendMessage(targetId, text || '', { waitUntilMsgSent: true });
  } else {
    if (!filePath || !fs.existsSync(filePath)) throw new Error('الملف غير موجود');
    const media = MessageMedia.fromFilePath(filePath);
    result = await client.sendMessage(targetId, media, {
      caption: text || '',
      // الصور تُرسل كصورة؛ الملفات/الـPDF كمستند
      sendMediaAsDocument: msgType !== 'image',
      waitUntilMsgSent: true,
    });
  }
  if (!result) {
    // المستلم تم التحقق منه في resolveSendId، وأي عطل نقل حقيقي يرمي استثناءً.
    // مع عنونة @lid الحديثة يعجز whatsapp-web.js أحياناً عن إرجاع نموذج الرسالة
    // رغم إرسالها فعلياً — فلا نعتبر ذلك فشلاً حتى لا يظهر «فشل» كاذب.
    console.log(`[واتساب] أُرسلت الرسالة إلى ${targetId} (بلا تأكيد نموذج — عنونة @lid)`);
    countSent();
    return { id: { id: 'sent-unconfirmed' }, unconfirmed: true };
  }
  console.log(`[واتساب] تم الإرسال إلى ${targetId} (id: ${result.id?.id || 'ok'})`);
  countSent();
  return result;
}

async function send(params) {
  return runWaOp(async () => {
    if (state !== 'ready') {
      const err = new Error('واتساب غير متصل حالياً');
      err.transient = true;
      throw err;
    }
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await sendOnce(params);
        return;
      } catch (e) {
        lastErr = e;
        if (attempt < 3 && (e.transient || isTransientWaError(e.message))) {
          console.log(`[واتساب] إعادة محاولة الإرسال (${attempt}/3)… ${String(e.message || '').slice(0, 90)}`);
          await new Promise((r) => setTimeout(r, 1500 * attempt));
          continue;
        }
        break;
      }
    }
    // صفحة واتساب ماتت فعلاً — أعد بناء العميل، وقائمة إعادة الإرسال تتكفّل بما فشل
    if (lastErr && (lastErr.pageDead || isTransientWaError(lastErr.message))) {
      console.log('[واتساب] تعذّر الإرسال لتعطّل الصفحة — بدء تعافٍ تلقائي…');
      state = 'disconnected';
      setTimeout(() => recoverStuck('تعطّل الصفحة أثناء الإرسال'), 0);
    }
    throw lastErr;
  });
}

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const SESSION_DIR = path.join(__dirname, '.wwebjs_auth', 'session');

function cleanupStaleBrowser() {
  for (const f of ['SingletonLock', 'DevToolsActivePort']) {
    try { fs.unlinkSync(path.join(SESSION_DIR, f)); } catch (e) {}
  }
  try {
    // يقتل أي متصفّح متبقٍّ يستخدم جلسة هذا المشروع — يطابق على Linux وmacOS
    // عبر مسار user-data-dir. حيلة [w] تمنع النمط من مطابقة الـ shell المُنفِّذ نفسه.
    execSync('pkill -f "user-data-dir=.*[w]webjs_auth" 2>/dev/null || true', { stdio: 'ignore' });
  } catch (e) {}
}

function clearInitWatchdog() {
  if (initTimer) { clearTimeout(initTimer); initTimer = null; }
}

// إعلان الجاهزية مرة واحدة فقط (يستدعيه حدث ready و pollReadyFallback معاً)
function markReady() {
  if (state === 'ready') return;
  state = 'ready';
  qrDataUrl = null;
  recoverAttempts = 0;
  clearInitWatchdog();
  console.log('[واتساب] تم الاتصال بنجاح ✅');
  attachPageDiagnostics(client);
  setTimeout(() => refreshChats(), 4000);
  setTimeout(() => diagnoseLidResolve(), 8000);
  // أمهل الواجهة قليلاً حتى تستقر قبل إعادة إرسال ما فشل
  setTimeout(() => emitReady(), 12000);
}

// تشخيص الصفحة: يكشف هل تموت بسبب إعادة تحميل من واتساب أم انهيار المتصفّح
function attachPageDiagnostics(c) {
  try {
    if (!c || !c.pupPage || c.__diagBound) return;
    c.__diagBound = true;
    c.pupPage.on('framenavigated', (f) => {
      try { if (f === c.pupPage.mainFrame()) console.log(`[واتساب-تشخيص] أُعيد تحميل الصفحة → ${f.url()}`); } catch (e) {}
    });
    c.pupPage.on('close', () => console.log('[واتساب-تشخيص] أُغلقت صفحة واتساب'));
    c.pupPage.on('error', (e) => console.log('[واتساب-تشخيص] انهيار الصفحة:', String(e && e.message || e).slice(0, 120)));
    c.pupBrowser?.on('disconnected', () => console.log('[واتساب-تشخيص] انفصل المتصفّح عن العميل'));
  } catch (e) {}
}

async function pollReadyFallback(c) {
  if (readyPollActive) return;
  readyPollActive = true;
  try {
    for (let i = 0; i < 40; i++) {
      if (state === 'ready' || intentional) return;
      if (c !== client) return; // عميل قديم أُهمل — لا تستطلعه
      await new Promise((r) => setTimeout(r, 3000));
      try {
        if (c !== client) return;
        const waState = await c.getState();
        if (waState !== 'CONNECTED') continue;
        if (c !== client) return;
        markReady();
        return;
      } catch (e) {
        if (i % 5 === 4) console.log('[واتساب] انتظار الاتصال…', e.message || e);
      }
    }
    // علِق في التحميل/المصادقة دون أن يجهز — تعافٍ تلقائي بدل البقاء عالقاً
    readyPollActive = false;
    await recoverStuck('علوق في تحميل المحادثات');
  } finally {
    readyPollActive = false;
  }
}

function armInitWatchdog() {
  clearInitWatchdog();
  initTimer = setTimeout(() => {
    if (state === 'ready' || state === 'qr') return;
    // أي حالة غير جاهزة بعد المهلة (loading/authenticated/starting/disconnected/error)
    // ⇒ تعافٍ تلقائي نظيف بدل البقاء عالقاً في «جاري التحميل».
    console.log(`[واتساب] لم تكتمل التهيئة خلال المهلة (الحالة: ${state}) — تعافٍ تلقائي…`);
    recoverStuck('انتهت مهلة التهيئة');
  }, 150000);
}

async function retryInit() {
  if (intentional || initInProgress) return;
  cleanupStaleBrowser();
  try { if (client) client.removeAllListeners(); } catch (e) {} // امنع أي أحداث متأخرة من العميل القديم
  try { if (client) await client.destroy(); } catch (e) {}
  client = null;
  state = 'starting';
  qrDataUrl = null;
  readyPollActive = false;
  await new Promise((r) => setTimeout(r, 3000));
  startClient();
}

// تعافٍ تلقائي عند العلوق في التحميل/المصادقة — إعادة تشغيل نظيفة دون مسح الجلسة،
// مع حدّ أقصى للمحاولات قبل طلب QR يدوياً. يُصفّر العدّاد عند نجاح الاتصال.
async function recoverStuck(reason) {
  if (intentional || initInProgress) return;
  if (recoverAttempts >= MAX_RECOVER) {
    state = 'error';
    clearInitWatchdog();
    console.log(`[واتساب] تعذّر الاتصال بعد ${MAX_RECOVER} محاولات تعافٍ (${reason}) — اضغط «خروج واتساب» ثم امسح QR.`);
    return;
  }
  recoverAttempts += 1;
  console.log(`[واتساب] تعافٍ تلقائي (${recoverAttempts}/${MAX_RECOVER}) — ${reason} — إعادة تشغيل نظيفة دون مسح الجلسة…`);
  await retryInit();
}

// ====== مراقبة صحّة صفحة واتساب ======
// الصفحة قد "تموت" بصمت (إطار منفصل بعد تحديث واتساب ويب) بينما تبقى الحالة «جاهز»،
// فيفشل كل إرسال لاحق بلا سبب ظاهر. نفحصها كل دقيقة ونتعافى قبل موعد أي رسالة.
let healthChecking = false;
async function healthCheck() {
  if (healthChecking || intentional || initInProgress || state !== 'ready' || !client) return;
  healthChecking = true;
  try {
    const s = await client.getState();
    if (s && s !== 'CONNECTED') {
      console.log(`[واتساب] فحص الصحة: الحالة ${s} — تعافٍ تلقائي…`);
      state = 'disconnected';
      await recoverStuck(`حالة غير متصلة (${s})`);
    }
  } catch (e) {
    if (isTransientWaError(e.message)) {
      // قد تكون الصفحة في لحظة إعادة تحميل تتعافى منها المكتبة وحدها — تأكّد مرة ثانية
      console.log(`[واتساب] فحص الصحة: الصفحة متعطّلة (${String(e.message || '').slice(0, 90)}) — تأكيد بعد ٢٠ ثانية…`);
      await new Promise((r) => setTimeout(r, 20000));
      if (state !== 'ready' || !client) return;
      try {
        const s2 = await client.getState();
        if (s2 === 'CONNECTED') { console.log('[واتساب] فحص الصحة: تعافت الصفحة ذاتياً ✅'); return; }
      } catch (e2) { /* ما زالت معطّلة */ }
      console.log('[واتساب] فحص الصحة: الصفحة ما زالت معطّلة — تعافٍ تلقائي…');
      state = 'disconnected';
      await recoverStuck('تعطّل صفحة واتساب');
    }
  } finally {
    healthChecking = false;
  }
}
setInterval(() => { healthCheck().catch(() => {}); }, 60000).unref?.();

function buildClient() {
  const puppeteerOpts = {
    headless: true,
    protocolTimeout: 300000,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--disable-extensions',
    ],
  };
  if (process.env.CHROME_PATH) puppeteerOpts.executablePath = process.env.CHROME_PATH;

  return new Client({
    authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wwebjs_auth') }),
    puppeteer: puppeteerOpts,
    userAgent: USER_AGENT,
    bypassCSP: true,
    takeoverOnConflict: true,
    takeoverTimeoutMs: 10000,
    // تثبيت نسخة واتساب ويب على آخر نسخة عاملة (17 سبتمبر 2026) — نسخة 18 سبتمبر
    // (1047824257 فأحدث) كسرت مسار الإرسال بخطأ getValidatedSender/memoize.
    // النسخة مخزّنة في .wwebjs_cache؛ التثبيت يمنع تحديثها التلقائي المُعطِب.
    webVersion: process.env.WWEB_VERSION || '2.3000.1047727819',
    webVersionCache: {
      type: 'local',
      path: path.join(__dirname, '.wwebjs_cache'),
    },
  });
}

function bindClientEvents(c, epoch) {
  // أحداث العملاء القدامى (التي أُعيد استبدالها) تُتجاهَل حتى لا تتلوّث الحالة
  const stale = () => epoch !== clientEpoch || c !== client;

  c.on('loading_screen', (percent, message) => {
    if (stale()) return;
    if (state === 'ready') return; // لا تُرجِع الحالة إلى التحميل بعد الجاهزية (أحداث متأخرة)
    state = 'loading';
    console.log(`[واتساب] تحميل… ${percent || 0}% ${message || ''}`.trim());
  });

  c.on('qr', async (qr) => {
    if (stale()) return;
    qrDataUrl = await qrcode.toDataURL(qr);
    state = 'qr';
    clearInitWatchdog();
    console.log('[واتساب] امسح رمز QR من الواجهة لربط الحساب.');
  });

  c.on('authenticated', () => {
    if (stale()) return;
    // واتساب قد يُطلق هذا الحدث عشرات المرات في ثانية أثناء عاصفة مصادقة/إلغاء ربط.
    // نتفاعل مرة واحدة فقط لكل عميل حتى لا نُكرّر السجل ولا استدعاء pollReadyFallback.
    if (c.__authHandled) return;
    c.__authHandled = true;
    state = 'authenticated';
    qrDataUrl = null;
    console.log('[واتساب] تمت المصادقة — جارٍ تحميل المحادثات…');
    pollReadyFallback(c);
  });

  c.on('auth_failure', (msg) => {
    if (stale()) return;
    state = 'error';
    qrDataUrl = null;
    clearInitWatchdog();
    console.error('[واتساب] فشل المصادقة:', msg);
  });

  c.on('ready', async () => {
    if (stale()) return;
    markReady();
  });

  c.on('disconnected', (reason) => {
    if (stale()) return;
    state = 'disconnected';
    clearInitWatchdog();
    console.log('[واتساب] انقطع الاتصال:', reason);
    if (intentional) return;
    setTimeout(() => recoverStuck('انقطاع الاتصال'), 5000);
  });
}

// إنشاء عميل جديد مع epoch فريد (يُبطل أحداث العميل السابق تلقائياً)
function createClient() {
  clientEpoch += 1;
  client = buildClient();
  bindClientEvents(client, clientEpoch);
  return client;
}

async function safeInitialize(c, retries = 3) {
  initInProgress = true;
  try {
    await c.initialize();
  } catch (e) {
    const msg = String(e.message || e);
    console.error('[واتساب] فشل التهيئة:', msg);
    const retriable = /already running|EBUSY|lock|Target closed|Protocol error|detached|context was destroyed/i.test(msg);
    if (retries > 0 && retriable) {
      await new Promise((r) => setTimeout(r, 3000));
      try { c.removeAllListeners(); } catch (err) {}
      try { await c.destroy(); } catch (err) {}
      cleanupStaleBrowser();
      await new Promise((r) => setTimeout(r, 2000));
      createClient();
      return safeInitialize(client, retries - 1);
    }
    state = 'error';
    clearInitWatchdog();
  } finally {
    initInProgress = false;
  }
}

function startClient() {
  if (initInProgress) return;
  createClient();
  armInitWatchdog();
  safeInitialize(client);
}

function init() {
  cleanupStaleBrowser();
  startClient();
}

async function hardRestart(wipe) {
  intentional = true;
  clearInitWatchdog();
  state = 'starting';
  qrDataUrl = null;
  groupsCache = [];
  contactsCache = [];
  cleanupStaleBrowser();
  try { if (client) await client.destroy(); } catch (e) {}
  client = null;
  if (wipe) {
    for (const dir of ['.wwebjs_auth', '.wwebjs_cache']) {
      try { fs.rmSync(path.join(__dirname, dir), { recursive: true, force: true }); } catch (e) {}
    }
    console.log('[واتساب] حُذفت جلسة واتساب.');
  }
  intentional = false;
  startClient();
}

async function logout() {
  intentional = true;
  try {
    if (client) await client.logout();
    console.log('[واتساب] تم تسجيل الخروج وإلغاء ربط الجهاز.');
  } catch (e) {
    console.log('[واتساب] تعذّر الخروج السليم، سيُحذف محلياً:', e.message);
  }
  await hardRestart(true);
}

async function reset() {
  await hardRestart(true);
}

// قراءة المحادثات مباشرةً من سجلّ وحدات واتساب ويب الحديث.
// السبب: النسخ الحديثة (2.3000.x بعنونة @lid) لم تعد تبني window.Store، كما أن
// client.getChats() الرسمية تفشل لأنها تُنمذج كل محادثة عبر getChatModel التي
// ترمي على شكل @lid/مجموعة جديد فيسقط Promise.all وتُمحى القائمة. هنا نقرأ
// النماذج الخام من WAWebCollections بلا نمذجة، وكل عنصر داخل try/catch.
async function fetchChatsLight() {
  return client.pupPage.evaluate(() => {
    try {
      const col =
        (typeof window.require === 'function' && window.require('WAWebCollections')?.Chat) ||
        window.Store?.Chat;
      const models = col?.getModelsArray?.() || col?.models || [];
      const out = [];
      for (const c of models) {
        try {
          const id = c.id?._serialized || '';
          // استبعاد الحالات وقنوات البثّ
          if (!id || id === 'status@broadcast' || id.endsWith('@newsletter')) continue;
          const isGroup = id.endsWith('@g.us') || !!c.groupMetadata;
          let name =
            c.name ||
            c.formattedTitle ||
            c.contact?.name ||
            c.contact?.pushname ||
            c.contact?.shortName ||
            c.id?.user ||
            '';
          if (!name && id.includes('@')) name = id.split('@')[0];
          out.push({
            id, // معرّف المحادثة كما هو (@lid للأفراد، @g.us للمجموعات)
            name: String(name || ''),
            isGroup,
            unread: c.unreadCount || 0,
            ts: Number(c.t || c.timestamp || 0),
          });
        } catch (e) { /* عنصر واحد غير قابل للقراءة لا يُسقط القائمة كلها */ }
      }
      return out;
    } catch (e) {
      return [];
    }
  });
}

function applyChatLists(entries) {
  const groups = [];
  const contacts = [];
  for (const c of entries) {
    const entry = { id: c.id, name: c.name, unread: c.unread, ts: c.ts };
    if (c.isGroup) groups.push(entry);
    else contacts.push(entry);
  }
  groups.sort((a, b) => b.ts - a.ts);
  contacts.sort((a, b) => b.ts - a.ts);
  groupsCache = groups;
  contactsCache = contacts;
  console.log(`[واتساب] حُمّلت ${contacts.length} محادثة و ${groups.length} كروب.`);
}

async function refreshChats() {
  if (state !== 'ready' || !client?.pupPage) return;
  try {
    let entries = [];

    // المرتبة 1: القراءة المباشرة من مخزن الصفحة (المصدر الأكمل — أفراد + مجموعات).
    // نعيد المحاولة بتراجع بسيط لأن مخزن واتساب قد لا يكون زامَن بعد لحظة "ready".
    for (const delay of [0, 400, 800, 1200]) {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      try {
        entries = await fetchChatsLight();
      } catch (e) {
        entries = [];
      }
      if (entries.length) break;
    }

    // المرتبة 2: دالة المكتبة الرسمية (قد ترمي — مغلّفة).
    if (!entries.length) {
      try {
        const chats = await client.getChats();
        entries = chats.map((c) => ({
          id: c.id._serialized,
          name: c.name || c.id.user,
          isGroup: c.isGroup,
          unread: c.unreadCount || 0,
          ts: c.timestamp || 0,
        }));
      } catch (e) { /* تُتجاهَل — ننتقل لدفتر العناوين */ }
    }

    // المرتبة 3: دفتر العناوين (بلا مجموعات، لكنه أفضل من قائمة فارغة).
    if (!entries.length) {
      try {
        const contacts = await client.getContacts();
        entries = contacts
          .filter((c) => c.id?._serialized && !c.isMe && (c.isMyContact || c.isWAContact))
          .map((c) => ({
            id: c.id._serialized,
            name: c.name || c.pushname || c.shortName || c.id.user || '',
            isGroup: false,
            unread: 0,
            ts: 0,
          }));
      } catch (e) { /* تُتجاهَل */ }
    }

    applyChatLists(entries);
  } catch (e) {
    console.error('[واتساب] تعذّر جلب المحادثات:', e.message || e);
  }
}

function getStatus() {
  return { state, qr: qrDataUrl };
}

function getGroups() { return groupsCache; }
function getContacts() { return contactsCache; }
function getChats() { return { contacts: contactsCache, groups: groupsCache }; }

async function resolveNumberId(rawNumber) {
  return resolveSendId(rawNumber);
}

module.exports = {
  init,
  getStatus,
  getGroups,
  getContacts,
  getChats,
  refreshChats,
  resolveNumberId,
  resolveSendId,
  send,
  logout,
  reset,
  isReady: () => state === 'ready',
  isRetryableSendError,
  onReady,
};
