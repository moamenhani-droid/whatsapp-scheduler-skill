// تنبيه المطر — يقرأ طقس أربيل (شارع شورش والمناطق القريبة منه) ويرسل إشعار واتساب
// لمستلمين يُحدَّدون من الموقع عند هطول مطر خفيف / متوسط / قوي.
// المصدر: Open-Meteo (مجاني بلا مفتاح). الإعدادات والحالة تُحفظ في جدول settings.
const db = require('./database');
const wa = require('./whatsapp-client');

const TZ = 'Asia/Baghdad';
const API = 'https://api.open-meteo.com/v1/forecast';

// شارع شورش (مركز الرصد) + أربع نقاط على بُعد ~3 كم لتغطية المناطق المجاورة.
// نأخذ أشدّ قراءة بينها، فالمطر على أطراف المنطقة يُحتسب أيضاً.
const POINTS = [
  { name: 'شارع شورش', lat: 36.2045, lon: 44.0225 },
  { name: 'شمال شورش', lat: 36.2315, lon: 44.0225 },
  { name: 'جنوب شورش', lat: 36.1775, lon: 44.0225 },
  { name: 'شرق شورش', lat: 36.2045, lon: 44.0560 },
  { name: 'غرب شورش', lat: 36.2045, lon: 43.9890 },
];

const LEVELS = { 0: 'لا مطر', 1: 'مطر خفيف', 2: 'مطر متوسط', 3: 'مطر قوي' };
const LEVEL_KEYS = { 1: 'light', 2: 'moderate', 3: 'heavy' };
const LEVEL_ICON = { 1: '🌦️', 2: '🌧️', 3: '⛈️' };

const DEFAULT_CONFIG = {
  levels: { light: true, moderate: true, heavy: true },
  intervalMin: 10,   // كل كم دقيقة يُفحص الطقس
  repeatMin: 120,    // إعادة التذكير إن استمرّ المطر بنفس الشدّة (0 = بلا تكرار)
  notifyStop: false, // إشعار عند توقّف المطر
};
const INTERVALS = [5, 10, 15, 30];
const REPEATS = [0, 30, 60, 120, 180];

let timer = null;
let busy = false;
let failStreak = 0;

// ---------- الإعدادات ----------
function sanitizeConfig(cfg = {}) {
  const lv = cfg.levels || {};
  const intervalMin = INTERVALS.includes(Number(cfg.intervalMin)) ? Number(cfg.intervalMin) : DEFAULT_CONFIG.intervalMin;
  const repeatMin = REPEATS.includes(Number(cfg.repeatMin)) ? Number(cfg.repeatMin) : DEFAULT_CONFIG.repeatMin;
  return {
    levels: {
      light: lv.light !== undefined ? !!lv.light : DEFAULT_CONFIG.levels.light,
      moderate: lv.moderate !== undefined ? !!lv.moderate : DEFAULT_CONFIG.levels.moderate,
      heavy: lv.heavy !== undefined ? !!lv.heavy : DEFAULT_CONFIG.levels.heavy,
    },
    intervalMin,
    repeatMin,
    notifyStop: !!cfg.notifyStop,
  };
}

function getSettings() {
  const recipients = db.getSetting('weather_alert_recipients', []);
  return {
    enabled: !!db.getSetting('weather_alert_enabled', false),
    recipients: Array.isArray(recipients) ? recipients : [],
    config: sanitizeConfig(db.getSetting('weather_alert_config', DEFAULT_CONFIG) || {}),
  };
}

function saveSettings({ enabled, recipients, config }) {
  if (enabled != null) db.setSetting('weather_alert_enabled', !!enabled);
  // الإيقاف يُنهي نوبة المطر المحفوظة — فإعادة التفعيل أثناء المطر تُنبّه فوراً
  if (enabled === false) setState({ sentLevel: 0, sentAt: null, dryChecks: 0, checkedAt: null });
  if (recipients !== undefined) db.setSetting('weather_alert_recipients', Array.isArray(recipients) ? recipients : []);
  if (config) db.setSetting('weather_alert_config', sanitizeConfig(config));
}

// حالة نوبة المطر الحالية: آخر مستوى أُرسل عنه إشعار ومتى، وعدد الفحوص الجافّة المتتالية
const STALE_MS = 90 * 60000;
function getState(now = Date.now()) {
  const s = db.getSetting('weather_alert_state', null) || {};
  const state = { sentLevel: Number(s.sentLevel) || 0, sentAt: s.sentAt || null, dryChecks: Number(s.dryChecks) || 0, checkedAt: s.checkedAt || null };
  // انقطع الفحص طويلاً (توقّف الخادم مثلاً) أثناء نوبة مطر ⇒ لا نعرف إن استمرّت، فنعتبرها منتهية
  // حتى لا تكتم نوبةٌ قديمة تنبيهَ المطر التالي.
  if (state.sentLevel > 0 && (!state.checkedAt || now - new Date(state.checkedAt).getTime() > STALE_MS)) {
    return { sentLevel: 0, sentAt: null, dryChecks: 0, checkedAt: state.checkedAt };
  }
  return state;
}
function setState(s) { db.setSetting('weather_alert_state', s); }

// ---------- التصنيف ----------
// الشدّة بالمعدّل (ملم/ساعة) وفق التصنيف المعتمد: خفيف < 2.5، متوسط 2.5–7.6، قوي ≥ 7.6
function levelFromRate(rate) {
  if (!(rate > 0)) return 0;
  if (rate < 2.5) return 1;
  if (rate < 7.6) return 2;
  return 3;
}
// الشدّة برمز الحالة الجوية (WMO) — المطر والرذاذ والزخّات والعواصف الرعدية فقط (لا الثلج)
function levelFromCode(code) {
  const c = Number(code);
  if ([51, 53, 56, 61, 66, 80].includes(c)) return 1;
  if ([55, 57, 63, 81, 95].includes(c)) return 2;
  if ([65, 67, 82, 96, 99].includes(c)) return 3;
  return 0;
}

// ---------- الجلب ----------
async function fetchWeather() {
  const qs = new URLSearchParams({
    latitude: POINTS.map((p) => p.lat).join(','),
    longitude: POINTS.map((p) => p.lon).join(','),
    current: 'precipitation,weather_code,temperature_2m',
    hourly: 'precipitation,weather_code,precipitation_probability',
    forecast_hours: '4',
    timezone: TZ,
  });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  let res;
  try { res = await fetch(`${API}?${qs}`, { signal: ctrl.signal }); }
  finally { clearTimeout(t); }
  if (!res.ok) throw new Error(`خدمة الطقس أعادت ${res.status}`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : [json];
  if (!list.length || !list[0]?.current) throw new Error('ردّ خدمة الطقس غير مكتمل');
  return list;
}

// يحوّل ردّ الخدمة إلى قراءة واحدة: أشدّ مستوى بين النقاط + توقّع الساعات القادمة
function analyze(list) {
  let best = null;
  list.forEach((pt, i) => {
    const cur = pt.current || {};
    const seconds = Number(cur.interval) || 900;
    const rate = Math.round((Number(cur.precipitation) || 0) * (3600 / seconds) * 10) / 10;
    const level = Math.max(levelFromRate(rate), levelFromCode(cur.weather_code));
    const row = { level, rate, code: Number(cur.weather_code), temp: cur.temperature_2m, area: POINTS[i]?.name || '', time: cur.time };
    if (!best || row.level > best.level || (row.level === best.level && row.rate > best.rate)) best = row;
  });

  // التوقّع من نقطة المركز (شارع شورش) — نتخطّى الساعة الجارية
  const h = list[0].hourly || {};
  const forecast = (h.time || []).slice(1, 4).map((time, k) => {
    const i = k + 1;
    const mm = Number(h.precipitation?.[i]) || 0;
    return {
      time: String(time).slice(11, 16),
      level: Math.max(levelFromRate(mm), levelFromCode(h.weather_code?.[i])),
      mm,
      prob: Number(h.precipitation_probability?.[i]) || 0,
    };
  });

  return { ...best, label: LEVELS[best.level], forecast, checkedAt: new Date().toISOString() };
}

async function readNow() {
  const reading = analyze(await fetchWeather());
  db.setSetting('weather_alert_last_reading', reading);
  return reading;
}

// ---------- الرسائل ----------
function nowLabel() {
  return new Intl.DateTimeFormat('ar-IQ-u-nu-latn', {
    timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true, day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(new Date());
}

function forecastLine(reading) {
  const wet = (reading.forecast || []).filter((f) => f.level > 0);
  if (!wet.length) return 'التوقّع: لا مطر متوقّع خلال الساعات الثلاث القادمة';
  return 'التوقّع: ' + wet.map((f) => `${f.time} ${LEVELS[f.level]}${f.prob ? ` (${f.prob}%)` : ''}`).join(' · ');
}

function buildRainMessage(reading, { test = false, reminder = false } = {}) {
  const lines = [];
  if (test) lines.push('🧪 رسالة تجريبية — تنبيه المطر');
  lines.push(`${LEVEL_ICON[reading.level] || '🌤️'} ${reminder ? 'تذكير: ' : 'تنبيه: '}${reading.label} الآن في أربيل — شارع شورش والمناطق القريبة`);
  if (reading.level > 0) {
    lines.push(`الشدّة: ${reading.label}${reading.rate > 0 ? ` (≈ ${reading.rate} ملم/ساعة)` : ''}`);
    if (reading.area) lines.push(`الأشدّ عند: ${reading.area}`);
  }
  if (reading.temp != null) lines.push(`الحرارة: ${Math.round(reading.temp)}°`);
  lines.push(forecastLine(reading));
  lines.push(`🕒 ${nowLabel()}`);
  return lines.join('\n');
}

function buildStopMessage(reading) {
  return [
    '🌤️ توقّف المطر في أربيل — شارع شورش والمناطق القريبة',
    reading.temp != null ? `الحرارة: ${Math.round(reading.temp)}°` : null,
    forecastLine(reading),
    `🕒 ${nowLabel()}`,
  ].filter(Boolean).join('\n');
}

// يرسل النصّ لكل المستلمين؛ يرمي فقط إن فشل الإرسال للجميع
async function sendToAll(recipientIds, text) {
  const ids = (Array.isArray(recipientIds) ? recipientIds : [recipientIds]).filter(Boolean);
  if (!ids.length) throw new Error('لا يوجد مستلمون');
  const errors = [];
  for (const id of ids) {
    try { await wa.send({ recipientId: id, msgType: 'text', text }); }
    catch (e) { errors.push(`${id}: ${e.message}`); }
  }
  if (errors.length === ids.length) throw new Error(`فشل الإرسال لكل المستلمين — ${errors.join(' | ')}`);
  if (errors.length) console.error('[طقس] تعذّر الإرسال لبعض المستلمين:', errors.join(' | '));
}

// ---------- القرار ----------
// يحدّد ما يُرسَل لهذه القراءة: 'rain' | 'reminder' | 'stop' | null
function decide(reading, config, state, now = Date.now()) {
  const level = reading.level;
  if (level === 0) {
    // نهاية النوبة بعد فحصين جافّين متتاليين (يتجنّب التذبذب عند انقطاع عابر)
    if (state.sentLevel > 0 && state.dryChecks + 1 >= 2) return config.notifyStop ? 'stop' : 'end';
    return null;
  }
  if (!config.levels[LEVEL_KEYS[level]]) return null; // هذه الشدّة غير مفعّلة
  if (state.sentLevel === 0) return 'rain';            // بداية نوبة مطر
  if (level > state.sentLevel) return 'rain';           // اشتدّ المطر
  if (config.repeatMin > 0 && state.sentAt && now - new Date(state.sentAt).getTime() >= config.repeatMin * 60000) return 'reminder';
  return null;
}

async function runOnce() {
  const settings = getSettings();
  if (!settings.enabled || busy) return;
  busy = true;
  try {
    const reading = await readNow();
    if (failStreak > 0) console.log('[طقس] عادت خدمة الطقس للعمل');
    failStreak = 0;
    db.setSetting('weather_alert_last_error', null);

    const checkedAt = new Date().toISOString();
    const state = { ...getState(), checkedAt }; // كل فحص ناجح يُثبت أن النوبة ما زالت مُتابَعة
    const action = decide(reading, settings.config, state);

    if (reading.level === 0) {
      if (action === 'stop' || action === 'end') {
        if (action === 'stop' && settings.recipients.length) {
          if (!wa.isReady()) { setState(state); return; } // نعيد المحاولة في الفحص القادم
          await sendToAll(settings.recipients.map((r) => r.id), buildStopMessage(reading));
          console.log('[طقس] أُرسل إشعار توقّف المطر');
        }
        setState({ sentLevel: 0, sentAt: null, dryChecks: 0, checkedAt });
      } else {
        setState({ ...state, dryChecks: state.sentLevel > 0 ? state.dryChecks + 1 : 0 });
      }
      return;
    }

    state.dryChecks = 0;
    setState(state);
    if (action !== 'rain' && action !== 'reminder') return;
    if (!settings.recipients.length) return;
    if (!wa.isReady()) { console.log('[طقس] مطر مرصود لكن واتساب غير متصل — إعادة المحاولة في الفحص القادم'); return; }

    await sendToAll(settings.recipients.map((r) => r.id), buildRainMessage(reading, { reminder: action === 'reminder' }));
    setState({ sentLevel: reading.level, sentAt: new Date().toISOString(), dryChecks: 0, checkedAt });
    db.setSetting('weather_alert_last_alert', { at: new Date().toISOString(), level: reading.level, label: reading.label });
    db.setSetting('weather_alert_alert_count', (Number(db.getSetting('weather_alert_alert_count', 0)) || 0) + 1);
    console.log(`[طقس] أُرسل تنبيه «${reading.label}» إلى ${settings.recipients.length} مستلم`);
  } catch (e) {
    failStreak += 1;
    db.setSetting('weather_alert_last_error', e.message);
    // نسجّل أول فشل فقط من كل سلسلة حتى لا يمتلئ سجلّ الأخطاء عند انقطاع خدمة الطقس
    if (failStreak === 1) console.error('[طقس] فشل:', e.message);
  } finally {
    busy = false;
  }
}

// ---------- التشغيل ----------
function start() {
  stop(true);
  const { intervalMin } = getSettings().config;
  timer = setInterval(runOnce, intervalMin * 60000);
  setTimeout(runOnce, 5000);
  console.log(`[طقس] تفعيل تنبيه المطر — فحص كل ${intervalMin} دقيقة (أربيل / شارع شورش)`);
}
function stop(silent = false) {
  if (timer) { clearInterval(timer); timer = null; if (!silent) console.log('[طقس] إيقاف تنبيه المطر'); }
}
function load() { if (getSettings().enabled) start(); }

function getStatus() {
  const s = getSettings();
  return {
    ...s,
    running: !!timer,
    location: 'أربيل — شارع شورش والمناطق القريبة',
    lastReading: db.getSetting('weather_alert_last_reading', null),
    lastAlert: db.getSetting('weather_alert_last_alert', null),
    alertCount: Number(db.getSetting('weather_alert_alert_count', 0)) || 0,
    lastError: db.getSetting('weather_alert_last_error', null),
  };
}

// فحص فوري من الواجهة (بلا إرسال)
async function checkNow() { await readNow(); return getStatus(); }

// إرسال تجريبي: القراءة الحالية كما هي، مع وسم «رسالة تجريبية»
async function sendTest(recipientIds) {
  const reading = await readNow();
  await sendToAll(recipientIds, buildRainMessage(reading, { test: true }));
}

module.exports = {
  start, stop, load, getStatus, checkNow, sendTest, saveSettings, sanitizeConfig,
  // للاختبار
  runOnce, getState, analyze, decide, levelFromRate, levelFromCode, buildRainMessage, buildStopMessage, POINTS,
};
