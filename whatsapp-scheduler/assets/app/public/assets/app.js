// ============ أدوات ============
const $ = (id) => document.getElementById(id);
const api = (url, opts = {}) =>
  fetch(url, { ...opts, headers: { 'X-Requested-With': 'fetch', ...(opts.headers || {}) } });
const jpost = (url, body) =>
  api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SVG = {
  copy: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  user: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  users: '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  text: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>',
  image: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
  file: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
  clock: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  send: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
  trash: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
  edit: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  tag: '<svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>',
};
const TYPE_SVG = { text: SVG.text, image: SVG.image, file: SVG.file };

// ============ الحالة ============
let msgType = 'text';
const selected = new Map();      // مستلمو النموذج: id -> {type,id,label}
let chatsData = { contacts: [], groups: [] };
let activeTab = 'contacts';
let times = ['09:00'];
let excludeDowsSet = new Set(); // أيام الأسبوع المستثناة (للتكرار اليومي)
let editingId = null;
let allMessages = [];
let templates = [];
let sectionsCache = [];          // [{id,name,members:[...]}]
let fpScheduled = null;          // منتقي flatpickr للتاريخ والوقت
let fpFirstSend = null;          // منتقي تاريخ أول إرسال (التكرار كل ٣/٦ أشهر والسنوي)
// سياق مودال الاختيار: للنموذج أو لقسم
let pickContext = { kind: 'form' };
let activeSet = selected;        // المجموعة التي يعدّلها المودال حالياً
let salesRecipients = new Map(); // مستلمو تقرير المبيعات (جهات و/أو كروبات، متعدد)
let salesRunning = false;        // هل التقرير مفعّل حالياً (لتطبيق تغيير التوقيت فوراً)
let sdRecipients = new Map();     // مستلمو تقرير المبيعات اليومي
let sdRunning = false;
let wxRecipients = new Map();     // مستلمو تنبيه المطر
let wxRunning = false;

function avatarColor(name) {
  const p = ['#16a34a', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ec4899', '#14b8a6', '#f43f5e', '#6366f1'];
  let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return p[h % p.length];
}

// ============ نوع المحتوى ============
function setupSeg(segId, onChange) {
  const seg = $(segId);
  seg.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      seg.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      onChange(b.dataset.val);
    }));
}
setupSeg('msgTypeSeg', (val) => {
  msgType = val;
  $('fileField').classList.toggle('hidden', val === 'text');
  $('textLabel').textContent = val === 'text' ? 'نص الرسالة' : 'نص مرافق (اختياري)';
});

// ============ مودال اختيار المستلمين ============
const modal = $('pickModal');
function openPicker(context) {
  pickContext = context;
  if (context.kind === 'section') {
    const sec = sectionsCache.find((s) => s.id === context.id);
    activeSet = new Map((sec?.members || []).map((m) => [m.id, m]));
    $('pickDone').textContent = 'حفظ جهات القسم';
  } else if (context.kind === 'sales') {
    activeSet = new Map(salesRecipients);
    $('pickDone').textContent = 'تأكيد المستلمين';
  } else if (context.kind === 'salesd') {
    activeSet = new Map(sdRecipients);
    $('pickDone').textContent = 'تأكيد المستلمين';
  } else if (context.kind === 'weather') {
    activeSet = new Map(wxRecipients);
    $('pickDone').textContent = 'تأكيد المستلمين';
  } else {
    activeSet = selected;
    $('pickDone').textContent = 'تأكيد الاختيار';
  }
  modal.classList.remove('hidden');
  $('pickSearch').value = '';
  if (!chatsData.contacts.length && !chatsData.groups.length) loadChats(); else renderPickList();
  $('pickSearch').focus();
}
function closeModal() { modal.classList.add('hidden'); }
$('pickBtn').addEventListener('click', () => openPicker({ kind: 'form' }));
$('modalClose').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

$('pickDone').addEventListener('click', async () => {
  if (pickContext.kind === 'section') {
    await jpost('/api/sections/' + pickContext.id + '/members', { members: [...activeSet.values()] });
    await loadSections();
    renderSectionsManager();
  } else if (pickContext.kind === 'sales') {
    salesRecipients = new Map(activeSet);
    renderSalesRecipients();
  } else if (pickContext.kind === 'salesd') {
    sdRecipients = new Map(activeSet);
    renderSdRecipients();
  } else if (pickContext.kind === 'weather') {
    wxRecipients = new Map(activeSet);
    renderWxRecipients();
    wxApplyIfRunning();
  }
  closeModal();
});

$('pickTabs').querySelectorAll('button').forEach((b) =>
  b.addEventListener('click', () => {
    $('pickTabs').querySelectorAll('button').forEach((x) => x.classList.remove('active'));
    b.classList.add('active'); activeTab = b.dataset.tab; renderPickList();
  }));
$('pickSearch').addEventListener('input', renderPickList);
$('pickRefresh').addEventListener('click', () => loadChats(true));

async function loadChats(force) {
  $('pickList').innerHTML = '<div class="empty">جارٍ التحميل…</div>';
  try {
    chatsData = await api(force ? '/api/chats/refresh' : '/api/chats', force ? { method: 'POST' } : {}).then((r) => r.json());
    renderPickList();
  } catch { $('pickList').innerHTML = '<div class="empty">تعذّر التحميل — تأكد من اتصال واتساب</div>'; }
}

function renderPickList() {
  const list = activeTab === 'groups' ? chatsData.groups : chatsData.contacts;
  const q = $('pickSearch').value.trim().toLowerCase();
  const filtered = q ? list.filter((c) => (c.name || '').toLowerCase().includes(q) || c.id.includes(q)) : list;
  $('pickCount').textContent = `${filtered.length} ${activeTab === 'groups' ? 'كروب' : 'محادثة'} • المختار: ${activeSet.size}`;
  if (!filtered.length) { $('pickList').innerHTML = '<div class="empty">لا توجد نتائج</div>'; return; }

  $('pickList').innerHTML = filtered.map((c) => {
    const name = c.name || c.id.split('@')[0];
    const isGroup = activeTab === 'groups';
    const initial = (name.trim()[0] || '?').toUpperCase();
    const avatar = isGroup
      ? `<div class="avatar group">${SVG.users}</div>`
      : `<div class="avatar" style="background:${avatarColor(name)}">${escapeHtml(initial)}</div>`;
    const on = activeSet.has(c.id) ? ' on' : '';
    return `<div class="pick-item${on}" data-id="${c.id}" data-name="${escapeHtml(name)}" data-type="${isGroup ? 'group' : 'contact'}">
      ${avatar}
      <div><div class="pick-name">${escapeHtml(name)}</div><div class="pick-sub">${isGroup ? 'كروب' : 'محادثة'}</div></div>
      <span class="check">${activeSet.has(c.id) ? '✓' : ''}</span>
    </div>`;
  }).join('');

  $('pickList').querySelectorAll('.pick-item').forEach((el) =>
    el.addEventListener('click', () => {
      const id = el.dataset.id;
      const item = { type: el.dataset.type, id, label: el.dataset.name };
      if (activeSet.has(id)) activeSet.delete(id);
      else activeSet.set(id, item);
      renderPickList();
      if (pickContext.kind === 'form') renderChips();
    }));
}

function renderChips() {
  const chips = $('chips');
  if (!selected.size) { chips.innerHTML = ''; $('pickLabel').innerHTML = SVG.user + ' اختر مستلماً أو أكثر…'; $('pickBtn').classList.remove('chosen'); return; }
  $('pickBtn').classList.add('chosen');
  $('pickLabel').innerHTML = SVG.user + ` ${selected.size} مستلم محدّد`;
  chips.innerHTML = [...selected.values()].map((r) =>
    `<span class="chip">${r.type === 'group' ? SVG.users : SVG.user}<span>${escapeHtml(r.label)}</span><button type="button" data-id="${escapeHtml(r.id)}" class="chip-x" title="إزالة">✕</button></span>`).join('');
  chips.querySelectorAll('.chip-x').forEach((b) =>
    b.addEventListener('click', () => { selected.delete(b.dataset.id); renderChips(); if (!modal.classList.contains('hidden') && pickContext.kind === 'form') renderPickList(); }));
}

// إضافة رقم يدوي
$('manualToggle').addEventListener('click', (e) => { e.preventDefault(); $('numberField').classList.toggle('hidden'); $('number').focus(); });
$('addNumberBtn').addEventListener('click', () => {
  const v = $('number').value.trim();
  if (!v) return;
  selected.set('num:' + v, { type: 'number', id: v, label: v });
  $('number').value = '';
  renderChips();
});

// ============ الأقسام ============
async function loadSections(selectName) {
  sectionsCache = await api('/api/sections').then((r) => r.json()).catch(() => []);
  const opt = (s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}${s.members && s.members.length ? ` (${s.members.length})` : ''}</option>`;
  $('section').innerHTML = '<option value="">بدون قسم</option>' + sectionsCache.map(opt).join('');
  if (selectName) $('section').value = selectName;
  const cur = $('sectionFilter').value;
  $('sectionFilter').innerHTML = '<option value="">كل الأقسام</option>' + sectionsCache.map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`).join('');
  $('sectionFilter').value = cur;
}
// اختيار قسم في النموذج → حدّد جهاته تلقائياً
$('section').addEventListener('change', () => {
  const sec = sectionsCache.find((s) => s.name === $('section').value);
  if (sec && sec.members && sec.members.length) {
    selected.clear();
    sec.members.forEach((m) => selected.set(m.id, { type: m.type, id: m.id, label: m.label }));
    renderChips();
  }
});
$('sectionFilter').addEventListener('change', renderList);

// مودال إدارة الأقسام
const sectionsModal = $('sectionsModal');
$('manageSectionsBtn').addEventListener('click', () => { sectionsModal.classList.remove('hidden'); renderSectionsManager(); });
$('sectionsClose').addEventListener('click', () => sectionsModal.classList.add('hidden'));
sectionsModal.addEventListener('click', (e) => { if (e.target === sectionsModal) sectionsModal.classList.add('hidden'); });
$('createSectionBtn').addEventListener('click', async () => {
  const name = $('newSectionName').value.trim();
  if (!name) return;
  await jpost('/api/sections', { name });
  $('newSectionName').value = '';
  await loadSections();
  renderSectionsManager();
});
function renderSectionsManager() {
  const el = $('sectionsList');
  if (!sectionsCache.length) { el.innerHTML = '<div class="empty"><p>لا توجد أقسام بعد</p></div>'; return; }
  el.innerHTML = sectionsCache.map((s) => {
    const chips = (s.members || []).map((m) =>
      `<span class="chip">${m.type === 'group' ? SVG.users : SVG.user}<span>${escapeHtml(m.label)}</span><button type="button" class="chip-x" data-sec="${s.id}" data-mid="${escapeHtml(m.id)}" title="إزالة">✕</button></span>`).join('') || '<span class="muted">لا توجد جهات</span>';
    return `<div class="manage-item">
      <div class="row between">
        <strong>${escapeHtml(s.name)} <span class="muted">(${(s.members || []).length})</span></strong>
        <div class="row">
          <button type="button" class="btn ghost small" data-act="addmem" data-id="${s.id}">إضافة جهات</button>
          <button type="button" class="btn ghost icon-btn small del-btn" data-act="delsec" data-id="${s.id}" title="حذف القسم">${SVG.trash}</button>
        </div>
      </div>
      <div class="chips" style="margin-top:8px">${chips}</div>
    </div>`;
  }).join('');
  // أحداث
  el.querySelectorAll('[data-act="addmem"]').forEach((b) =>
    b.addEventListener('click', () => openPicker({ kind: 'section', id: Number(b.dataset.id) })));
  el.querySelectorAll('[data-act="delsec"]').forEach((b) =>
    b.addEventListener('click', async () => { if (!confirm('حذف هذا القسم؟')) return; await api('/api/sections/' + b.dataset.id + '/delete', { method: 'POST' }); await loadSections(); renderSectionsManager(); }));
  el.querySelectorAll('.chip-x').forEach((b) =>
    b.addEventListener('click', async () => {
      const sec = sectionsCache.find((s) => s.id === Number(b.dataset.sec));
      if (!sec) return;
      const members = (sec.members || []).filter((m) => m.id !== b.dataset.mid);
      await jpost('/api/sections/' + sec.id + '/members', { members });
      await loadSections(); renderSectionsManager();
    }));
}

// ============ القوالب ============
async function loadTemplates() {
  templates = await api('/api/templates').then((r) => r.json()).catch(() => []);
  $('templateSelect').innerHTML = '<option value="">— إدراج قالب —</option>' +
    templates.map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
}
$('templateSelect').addEventListener('change', (e) => {
  const t = templates.find((x) => String(x.id) === e.target.value);
  if (t) $('text').value = t.content;
});
// مودال إدارة القوالب
const templatesModal = $('templatesModal');
$('manageTemplatesBtn').addEventListener('click', () => { templatesModal.classList.remove('hidden'); exitTemplateEdit(); renderTemplatesManager(); });
$('templatesClose').addEventListener('click', () => { templatesModal.classList.add('hidden'); exitTemplateEdit(); });
templatesModal.addEventListener('click', (e) => { if (e.target === templatesModal) { templatesModal.classList.add('hidden'); exitTemplateEdit(); } });
// القالب قيد التعديل (null = إنشاء قالب جديد)
let editingTemplateId = null;

function exitTemplateEdit() {
  editingTemplateId = null;
  $('newTemplateName').value = '';
  $('newTemplateContent').value = '';
  $('createTemplateBtn').textContent = 'حفظ القالب';
  $('cancelTemplateEditBtn').classList.add('hidden');
}
$('cancelTemplateEditBtn').addEventListener('click', exitTemplateEdit);

function startTemplateEdit(id) {
  const t = templates.find((x) => String(x.id) === String(id));
  if (!t) return;
  editingTemplateId = t.id;
  $('newTemplateName').value = t.name;
  $('newTemplateContent').value = t.content;
  $('createTemplateBtn').textContent = 'حفظ التعديلات';
  $('cancelTemplateEditBtn').classList.remove('hidden');
  $('newTemplateName').focus();
}

$('createTemplateBtn').addEventListener('click', async () => {
  const name = $('newTemplateName').value.trim();
  const content = $('newTemplateContent').value.trim();
  if (!name || !content) return alert('أدخل اسم ومحتوى القالب');
  const url = editingTemplateId ? '/api/templates/' + editingTemplateId + '/update' : '/api/templates';
  const res = await jpost(url, { name, content });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return alert(err.error || 'تعذّر حفظ القالب');
  }
  exitTemplateEdit();
  await loadTemplates(); renderTemplatesManager();
});
function renderTemplatesManager() {
  const el = $('templatesList');
  if (!templates.length) { el.innerHTML = '<div class="empty"><p>لا توجد قوالب بعد</p></div>'; return; }
  el.innerHTML = templates.map((t) =>
    `<div class="manage-item">
      <div class="row between">
        <strong>${escapeHtml(t.name)}</strong>
        <span class="row">
          <button type="button" class="btn ghost icon-btn small edit-btn" data-id="${t.id}" title="تعديل">${SVG.edit}</button>
          <button type="button" class="btn ghost icon-btn small del-btn" data-id="${t.id}" title="حذف">${SVG.trash}</button>
        </span>
      </div>
      <div class="muted tpl-preview">${escapeHtml(t.content)}</div>
    </div>`).join('');
  el.querySelectorAll('.edit-btn').forEach((b) =>
    b.addEventListener('click', () => startTemplateEdit(b.dataset.id)));
  el.querySelectorAll('.del-btn').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('حذف هذا القالب؟')) return;
      await api('/api/templates/' + b.dataset.id + '/delete', { method: 'POST' });
      if (String(editingTemplateId) === String(b.dataset.id)) exitTemplateEdit();
      await loadTemplates(); renderTemplatesManager();
    }));
}

// ============ الأوقات المتعددة ============
// وقت إرسال واحد لكل رسالة متكررة
function renderTimes() {
  $('timesList').innerHTML =
    `<div class="time-row">
      <input type="text" value="${times[0]}" class="time-input" readonly placeholder="اختر الوقت" />
    </div>`;
  flatpickr($('timesList').querySelector('.time-input'), {
    enableTime: true, noCalendar: true, dateFormat: 'H:i', time_24hr: false, disableMobile: true,
    altInput: true, altFormat: 'h:i K', altInputClass: 'time-input',
    defaultDate: times[0] || '09:00',
    onChange: (sel, str) => { times[0] = str; },
  });
}

// ============ استثناء أيام الأسبوع (تكرار يومي) ============
function renderExcludeDows() {
  $('excludeDows').querySelectorAll('.dow-chip').forEach((b) =>
    b.classList.toggle('active', excludeDowsSet.has(Number(b.dataset.dow))));
}
$('excludeDows').addEventListener('click', (e) => {
  const b = e.target.closest('.dow-chip');
  if (!b) return;
  const d = Number(b.dataset.dow);
  if (excludeDowsSet.has(d)) excludeDowsSet.delete(d); else excludeDowsSet.add(d);
  renderExcludeDows();
});

// ============ نوع الجدولة ============
$('dom').innerHTML = Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
const RECURRING = ['daily', 'every_n_days', 'weekly', 'monthly', 'quarterly', 'semiannual', 'yearly'];
// الأنواع التي تحتاج تاريخ أول إرسال
const DATE_ANCHORED = ['every_n_days', 'quarterly', 'semiannual', 'yearly'];
const MONTH_STEP = { quarterly: 3, semiannual: 6, yearly: 12 };
const MONTHS_AR = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

// تلميح يشرح التكرار المستنتَج من تاريخ أول إرسال
function renderFirstSendHint() {
  const t = $('scheduleType').value;
  const step = MONTH_STEP[t];
  const hint = $('firstSendHint');
  const val = $('firstSendAt').value;
  if (t === 'every_n_days') {
    const n = Math.max(1, Math.min(365, Number($('intervalDays').value) || 1));
    hint.textContent = val
      ? (n === 1 ? `يُرسل يومياً ابتداءً من ${val}.` : `يُرسل كل ${n} يوم ابتداءً من ${val}.`)
      : 'اختر تاريخ أول إرسال — ومنه يبدأ العدّ.';
    return;
  }
  if (!step) { hint.textContent = ''; return; }
  if (!val) { hint.textContent = 'يُحدَّد يوم الشهر وأشهر التكرار من هذا التاريخ.'; return; }
  const [y, mo, d] = val.split('-').map(Number);
  if (t === 'yearly') { hint.textContent = `يتكرر سنوياً يوم ${d} ${MONTHS_AR[mo - 1]}.`; return; }
  const months = [];
  for (let m = 0; m < 12; m += step) months.push((mo - 1 + m) % 12);
  hint.textContent = `يتكرر يوم ${d} من: ` + months.sort((a, b) => a - b).map((m) => MONTHS_AR[m]).join('، ');
}

$('intervalDays').addEventListener('input', renderFirstSendHint);

function applyScheduleType() {
  const t = $('scheduleType').value;
  $('onceField').classList.toggle('hidden', t !== 'once');
  $('dowField').classList.toggle('hidden', t !== 'weekly');
  $('domField').classList.toggle('hidden', t !== 'monthly');
  $('intervalField').classList.toggle('hidden', t !== 'every_n_days');
  $('firstSendField').classList.toggle('hidden', !DATE_ANCHORED.includes(t));
  $('excludeDowsField').classList.toggle('hidden', t !== 'daily');
  $('timesField').classList.toggle('hidden', !RECURRING.includes(t));
  if (RECURRING.includes(t)) renderTimes();
  renderExcludeDows();
  renderFirstSendHint();
  if (!editingId) {
    const labels = {
      now: 'إرسال الآن', once: 'جدولة الإرسال', daily: 'تفعيل التكرار اليومي',
      weekly: 'تفعيل التكرار الأسبوعي', monthly: 'تفعيل التكرار الشهري',
      every_n_days: 'تفعيل التكرار بعدد الأيام', quarterly: 'تفعيل التكرار كل ٣ أشهر', semiannual: 'تفعيل التكرار كل ٦ أشهر',
      yearly: 'تفعيل التكرار السنوي',
    };
    $('submitLabel').textContent = labels[t] || 'جدولة الإرسال';
  }
}
$('scheduleType').addEventListener('change', applyScheduleType);

// ============ الحالة + QR ============
async function pollStatus() {
  try {
    const s = await api('/api/status').then((r) => r.json());
    const dot = $('connDot'), txt = $('connText'), qr = $('qrPanel');
    if (s.state === 'ready') { dot.className = 'dot on'; txt.textContent = 'متصل'; qr.classList.add('hidden'); }
    else if (s.state === 'qr' && s.qr) { dot.className = 'dot off'; txt.textContent = 'بانتظار المسح'; $('qrImg').src = s.qr; qr.classList.remove('hidden'); }
    else if (s.state === 'error') { dot.className = 'dot off'; txt.textContent = 'خطأ — اضغط خروج واتساب'; qr.classList.add('hidden'); }
    else if (s.state === 'disconnected') { dot.className = 'dot off'; txt.textContent = 'انقطع الاتصال — جارٍ إعادة الربط…'; qr.classList.add('hidden'); }
    else if (s.state === 'loading' || s.state === 'authenticated') { dot.className = 'dot'; txt.textContent = 'جارٍ التحميل…'; qr.classList.add('hidden'); }
    else { dot.className = 'dot'; txt.textContent = 'جارٍ الاتصال…'; qr.classList.add('hidden'); }
  } catch {}
}

// ============ قائمة الرسائل ============
const STATUS_AR = { pending: 'معلّقة', active: 'متكررة', sent: 'مُرسلة', failed: 'فشلت', cancelled: 'ملغاة' };
const EMPTY_HTML = '<div class="empty"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg><p>لا توجد رسائل مجدولة</p></div>';

async function loadList() {
  try { allMessages = await api('/api/messages').then((r) => r.json()); renderList(); } catch {}
}
function renderList() {
  const el = $('list');
  const filter = $('sectionFilter').value;
  const items = filter ? allMessages.filter((m) => (m.section || '') === filter) : allMessages;
  if (!items.length) { el.innerHTML = EMPTY_HTML; return; }
  el.innerHTML = items.map((m) => {
    const recips = (m.recipients || []).map((r) => escapeHtml(r.label)).join('، ') || escapeHtml(m.recipient_label || '');
    const body = m.msg_type === 'text' ? escapeHtml(m.text || '')
      : `${TYPE_SVG[m.msg_type]} ${escapeHtml(m.file_name || '')}${m.text ? ' — ' + escapeHtml(m.text) : ''}`;
    // الإلغاء يخصّ الرسائل الحيّة فقط، أمّا التعديل فمتاح لأي رسالة
    // (حفظ التعديلات يعيد جدولتها من جديد، ولو كانت مُرسَلة أو ملغاة أو فاشلة)
    const canEdit = m.status === 'pending' || m.status === 'active';
    const runs = m.run_count > 0 ? ` • أُرسلت ${m.run_count}×` : '';
    const sectionBadge = m.section ? `<span class="sec-badge">${SVG.tag}${escapeHtml(m.section)}</span>` : '';
    const editBtn = `<button class="btn ghost icon-btn small" title="تعديل" data-action="edit" data-id="${m.id}">${SVG.edit}</button>`;
    const copyBtn = `<button class="btn ghost icon-btn small" title="نسخ" data-action="copy" data-id="${m.id}">${SVG.copy}</button>`;
    const cancelBtn = canEdit ? `<button class="btn ghost small" data-action="cancel" data-id="${m.id}">إلغاء</button>` : '';
    const delBtn = `<button class="btn ghost icon-btn small del-btn" title="حذف" data-action="delete" data-id="${m.id}">${SVG.trash}</button>`;
    return `<div class="item">
      <div class="item-body">
        <div class="item-text">${body}</div>
        <div class="item-meta">${SVG.user}<span>${recips}</span> ${SVG.clock}<span>${escapeHtml(m.scheduled_display)}${runs}</span></div>
        ${sectionBadge ? `<div class="item-meta">${sectionBadge}</div>` : ''}
        ${m.error ? `<div class="item-err">${escapeHtml(m.error)}</div>` : ''}
      </div>
      <div class="item-side">
        <span class="badge ${m.status}">${STATUS_AR[m.status]}</span>
        <div class="item-actions">${editBtn}${copyBtn}${cancelBtn}${delBtn}</div>
      </div>
    </div>`;
  }).join('');
}

async function cancelMsg(id) {
  if (!confirm('إلغاء جدولة هذه الرسالة؟')) return;
  const r = await api('/api/cancel/' + id, { method: 'POST' });
  if (!r.ok) { const d = await r.json().catch(() => ({})); alert(d.error || 'تعذّر الإلغاء'); }
  loadList();
}
async function deleteMsg(id) {
  if (!confirm('حذف هذه الرسالة نهائياً من القائمة؟')) return;
  const r = await api('/api/delete/' + id, { method: 'POST' });
  if (!r.ok) { const d = await r.json().catch(() => ({})); alert(d.error || 'تعذّر الحذف'); }
  loadList();
}
$('list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  if (btn.dataset.action === 'cancel') cancelMsg(id);
  else if (btn.dataset.action === 'delete') deleteMsg(id);
  else if (btn.dataset.action === 'edit') startEdit(id);
  else if (btn.dataset.action === 'copy') startCopy(id);
});
$('refreshList').addEventListener('click', loadList);

// ============ التعديل ============
// تاريخ اليوم بتوقيت بغداد بصيغة YYYY-MM-DD
function todayBaghdad() {
  const d = new Date(Date.now() + 3 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}
function utcToBaghdadLocal(iso) {
  const d = new Date(new Date(iso).getTime() + 3 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
function startEdit(id) {
  const m = allMessages.find((x) => x.id === id);
  if (!m) return;
  editingId = id;
  msgType = m.msg_type;
  $('msgTypeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.val === msgType));
  $('fileField').classList.toggle('hidden', msgType === 'text');
  $('currentFile').classList.toggle('hidden', !(msgType !== 'text' && m.file_name));
  if (msgType !== 'text' && m.file_name) $('currentFile').textContent = 'الملف الحالي: ' + m.file_name + ' (اختر ملفاً جديداً لاستبداله)';
  selected.clear();
  (m.recipients || []).forEach((r) => selected.set(r.id, { type: r.type, id: r.id, label: r.label }));
  renderChips();
  if (m.section && !Array.from($('section').options).some((o) => o.value === m.section))
    $('section').insertAdjacentHTML('beforeend', `<option value="${escapeHtml(m.section)}">${escapeHtml(m.section)}</option>`);
  $('section').value = m.section || '';
  $('text').value = m.text || '';
  $('scheduleType').value = m.schedule_type;
  if (m.schedule_type === 'once' && m.scheduled_utc && fpScheduled)
    fpScheduled.setDate(utcToBaghdadLocal(m.scheduled_utc).replace('T', ' '), false);
  if (m.schedule_type === 'weekly' && m.rule_dow != null) $('dow').value = m.rule_dow;
  if (m.schedule_type === 'monthly' && m.rule_dom != null) $('dom').value = m.rule_dom;
  if (m.schedule_type === 'every_n_days' && m.rule_interval_days) $('intervalDays').value = m.rule_interval_days;
  if (DATE_ANCHORED.includes(m.schedule_type) && fpFirstSend) {
    const d = m.scheduled_utc ? utcToBaghdadLocal(m.scheduled_utc).slice(0, 10) : '';
    // رسالة قديمة بدأت في الماضي: اسمح بعرض تاريخها الأصلي في المنتقي
    fpFirstSend.set('minDate', d && d < todayBaghdad() ? d : 'today');
    if (d) fpFirstSend.setDate(d, false); else fpFirstSend.clear();
  }
  times = [(m.times && m.times[0]) || '09:00'];
  excludeDowsSet = new Set((m.exclude_dows || []).map(Number));
  applyScheduleType();
  $('submitLabel').textContent = 'حفظ التعديلات';
  $('cancelEditBtn').classList.remove('hidden');
  $('formMsg').className = 'form-msg'; $('formMsg').textContent = '';
  // رسالة مُرسَلة أو ملغاة أو فاشلة: الحفظ يعيد جدولتها، ولا بدّ من وقت مستقبلي
  if (m.status !== 'pending' && m.status !== 'active') {
    $('formMsg').className = 'form-msg ok';
    $('formMsg').textContent = m.schedule_type === 'once'
      ? 'تعديل رسالة غير نشطة — اختر وقتاً جديداً في المستقبل ليُعاد تفعيلها'
      : 'تعديل رسالة غير نشطة — حفظ التعديلات يعيد تفعيلها';
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// نسخ: يملأ النموذج بمحتوى الرسالة (النص/النوع/الجدولة) كرسالة جديدة، دون نسخ المستلمين
function startCopy(id) {
  startEdit(id);
  editingId = null;
  $('cancelEditBtn').classList.add('hidden');
  // لا تُنسخ جهات الاتصال — امسحها ليختار المستخدم مستلمين جدداً
  selected.clear();
  renderChips();
  // ملف الرسالة الأصلية لا يُنسخ تلقائياً
  $('currentFile').classList.add('hidden');
  applyScheduleType(); // يعيد ضبط زر الحفظ لنص «تفعيل/جدولة»
  const msg = $('formMsg');
  msg.className = 'form-msg ok';
  msg.textContent = 'نُسخ نص الرسالة — اختر المستلمين ثم احفظها كرسالة جديدة';
}
function exitEdit() {
  editingId = null;
  $('cancelEditBtn').classList.add('hidden');
  $('currentFile').classList.add('hidden');
  resetForm();
  applyScheduleType();
}
$('cancelEditBtn').addEventListener('click', exitEdit);

function resetForm() {
  $('scheduleForm').reset();
  if (fpScheduled) fpScheduled.clear();
  if (fpFirstSend) fpFirstSend.clear();
  selected.clear(); renderChips();
  times = ['09:00'];
  excludeDowsSet = new Set();
  msgType = 'text';
  $('msgTypeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.val === 'text'));
  $('fileField').classList.add('hidden');
  $('numberField').classList.add('hidden');
  $('templateSelect').value = '';
}

// ============ إرسال النموذج ============
$('scheduleForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msgEl = $('formMsg');
  msgEl.className = 'form-msg'; msgEl.textContent = '';
  if (!selected.size) { msgEl.className = 'form-msg err'; msgEl.textContent = 'اختر مستلماً واحداً على الأقل'; return; }

  const fd = new FormData();
  fd.append('recipients', JSON.stringify([...selected.values()]));
  fd.append('section', $('section').value);
  fd.append('msgType', msgType);
  fd.append('text', $('text').value);
  fd.append('scheduleType', $('scheduleType').value);
  fd.append('scheduledAt', $('scheduledAt').value);
  fd.append('times', JSON.stringify(times));
  fd.append('dow', $('dow').value);
  fd.append('dom', $('dom').value);
  fd.append('firstSendAt', $('firstSendAt').value);
  fd.append('intervalDays', $('intervalDays').value);
  fd.append('excludeDows', JSON.stringify([...excludeDowsSet]));
  if (msgType !== 'text' && $('file').files[0]) fd.append('file', $('file').files[0]);

  const url = editingId ? '/api/messages/' + editingId : '/api/schedule';
  const method = editingId ? 'PUT' : 'POST';
  try {
    const res = await api(url, { method, body: fd });
    const data = await res.json();
    if (res.ok) {
      msgEl.className = 'form-msg ok';
      msgEl.innerHTML = SVG.send + (editingId ? ' تم حفظ التعديلات' : ' تمت الجدولة بنجاح');
      exitEdit();
      loadList();
    } else { msgEl.className = 'form-msg err'; msgEl.textContent = data.error || 'تعذّرت العملية'; }
  } catch { msgEl.className = 'form-msg err'; msgEl.textContent = 'تعذّر الاتصال بالخادم'; }
});

// ============ إدارة واتساب + الخروج ============
async function waAction(url, btn, msg) {
  if (!confirm(msg)) return;
  btn.disabled = true;
  $('connText').textContent = 'جارٍ إعادة الضبط…'; $('connDot').className = 'dot';
  try { const r = await api(url, { method: 'POST' }); if (!r.ok) { const d = await r.json().catch(() => ({})); alert(d.error || 'تعذّر'); } }
  catch { alert('تعذّر الاتصال'); }
  finally { setTimeout(() => { btn.disabled = false; }, 4000); }
}
$('waLogoutBtn').addEventListener('click', (e) =>
  waAction('/api/wa/logout', e.currentTarget, 'سيتم تسجيل الخروج من واتساب وإلغاء ربط هذا الجهاز.\nستحتاج مسح رمز QR من جديد. متابعة؟'));
$('logoutBtn').addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); window.location.href = '/login'; });

// ============ تقرير مبيعات المخزن ============
function salesConfigFromForm() {
  const num = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : d; };
  let startHour = Math.min(23, Math.max(0, num($('salesStartHour').value, 12)));
  let endHour = Math.min(23, Math.max(0, num($('salesEndHour').value, 23)));
  if (endHour < startHour) endHour = startHour;
  let intervalHours = Math.min(23, Math.max(0, num($('salesIntervalHours').value, 1)));
  let intervalMinutes = Math.min(59, Math.max(0, num($('salesIntervalMinutes').value, 0)));
  if (intervalHours * 60 + intervalMinutes < 1) intervalHours = 1; // منع فاصل صفري
  return {
    mainAccountId: $('salesMainAccountId').value.trim(),
    branch: $('salesBranch').value.trim(),
    limit: Number($('salesLimit').value) || 1000,
    page: Number($('salesPage').value) || 1,
    startHour,
    endHour,
    intervalHours,
    intervalMinutes,
  };
}

// تعبئة قوائم الاختيار (ساعات 0-23، فاصل ساعات 0-23، دقائق 0-59)
function populateSalesTimeSelects() {
  const fill = (id, max, fmt) => {
    const el = $(id);
    if (!el || el.options.length) return;
    let html = '';
    for (let i = 0; i <= max; i++) html += `<option value="${i}">${fmt(i)}</option>`;
    el.innerHTML = html;
  };
  const hh = (i) => `${String(i).padStart(2, '0')}:00`;
  fill('salesStartHour', 23, hh);
  fill('salesEndHour', 23, hh);
  fill('salesIntervalHours', 23, (i) => `${i} ساعة`);
  fill('salesIntervalMinutes', 59, (i) => `${i} دقيقة`);
}

function renderSalesRecipients() {
  const btn = $('salesPickBtn');
  const label = $('salesPickLabel');
  const chips = $('salesChips');
  if (!salesRecipients.size) {
    label.innerHTML = SVG.user + ' اختر جهات/كروبات…';
    btn.classList.remove('chosen');
    if (chips) chips.innerHTML = '';
    return;
  }
  btn.classList.add('chosen');
  label.innerHTML = SVG.user + ` ${salesRecipients.size} مستلم محدّد`;
  if (chips) {
    chips.innerHTML = [...salesRecipients.values()].map((r) =>
      `<span class="chip">${r.type === 'group' ? SVG.users : SVG.user}<span>${escapeHtml(r.label)}</span><button type="button" data-id="${escapeHtml(r.id)}" class="chip-x" title="إزالة">✕</button></span>`).join('');
    chips.querySelectorAll('.chip-x').forEach((b) =>
      b.addEventListener('click', () => { salesRecipients.delete(b.dataset.id); renderSalesRecipients(); }));
  }
}

function setSalesFieldsDisabled(on) {
  // salesTestBtn يبقى مُتاحاً دائماً — الإرسال التجريبي لا يغيّر الجدولة
  ['salesMainAccountId', 'salesBranch', 'salesLimit', 'salesPage', 'salesPickBtn', 'salesNumber', 'salesAddNumberBtn'].forEach((id) => {
    const el = $(id);
    if (el) el.disabled = on;
  });
}

function renderSalesStatus(data) {
  const badge = $('salesRunningBadge');
  const startBtn = $('salesStartBtn');
  const stopBtn = $('salesStopBtn');
  const meta = $('salesMeta');
  const on = data.enabled && data.running;
  salesRunning = on;

  badge.classList.toggle('hidden', !on);
  startBtn.classList.toggle('hidden', on);
  stopBtn.classList.toggle('hidden', !on);
  setSalesFieldsDisabled(on);

  if (Array.isArray(data.recipients) && data.recipients.length) {
    salesRecipients = new Map(data.recipients.map((r) => [r.id, r]));
    renderSalesRecipients();
  } else if (data.recipient) {
    salesRecipients = new Map([[data.recipient.id, data.recipient]]);
    renderSalesRecipients();
  }
  if (data.config) {
    populateSalesTimeSelects();
    $('salesMainAccountId').value = data.config.mainAccountId || '';
    $('salesBranch').value = data.config.branch || '';
    $('salesLimit').value = data.config.limit || 1000;
    $('salesPage').value = data.config.page || 1;
    $('salesStartHour').value = data.config.startHour ?? 12;
    $('salesEndHour').value = data.config.endHour ?? 23;
    $('salesIntervalHours').value = data.config.intervalHours ?? 1;
    $('salesIntervalMinutes').value = data.config.intervalMinutes ?? 0;
  }
  if (data.schedule) {
    const badge = $('salesRunningBadge');
    if (badge) badge.textContent = data.schedule;
  }

  const parts = [];
  if (!data.apiConfigured) parts.push('⚠️ SALES_API_TOKEN غير مضبوط في .env');
  if (data.schedule) parts.push(`الجدولة: ${data.schedule}`);
  if (data.running && data.inWindow === false) parts.push('⏸ خارج وقت الإرسال حالياً');
  if (data.lastRun) parts.push(`آخر إرسال: ${new Date(data.lastRun).toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad' })}`);
  if (data.runCount) parts.push(`عدد الإرسالات: ${data.runCount}`);
  // الأخطاء تظهر في صفحة «السجل» فقط — لا تُعرض هنا
  meta.textContent = parts.join(' • ');
}

async function loadSalesStatus() {
  try {
    const data = await api('/api/sales-report').then((r) => r.json());
    renderSalesStatus(data);
  } catch {}
}

function showSalesMsg(text, ok) {
  const el = $('salesStatus');
  el.className = 'form-msg ' + (ok ? 'ok' : 'err');
  el.textContent = text;
}

$('salesPickBtn').addEventListener('click', () => openPicker({ kind: 'sales' }));
$('salesManualToggle').addEventListener('click', (e) => { e.preventDefault(); $('salesNumberField').classList.toggle('hidden'); $('salesNumber').focus(); });
$('salesAddNumberBtn').addEventListener('click', () => {
  const v = $('salesNumber').value.trim();
  if (!v) return;
  salesRecipients.set(v, { type: 'number', id: v, label: v });
  renderSalesRecipients();
  $('salesNumber').value = '';
});

const salesRecipientsList = () => [...salesRecipients.values()];

$('salesStartBtn').addEventListener('click', async () => {
  if (!salesRecipients.size) { showSalesMsg('اختر مستلماً واحداً على الأقل', false); return; }
  $('salesStartBtn').disabled = true;
  try {
    const res = await jpost('/api/sales-report/start', { recipients: salesRecipientsList(), config: salesConfigFromForm() });
    const data = await res.json();
    if (res.ok) {
      showSalesMsg(`تم التفعيل — ${data.schedule || 'سيُرسل التقرير حسب التوقيت المحدّد'}`, true);
      renderSalesStatus(data);
    } else showSalesMsg(data.error || 'تعذّر التفعيل', false);
  } catch { showSalesMsg('تعذّر الاتصال بالخادم', false); }
  finally { $('salesStartBtn').disabled = false; }
});

// تطبيق تغيير التوقيت فوراً إن كان التقرير يعمل (إعادة جدولة)، وإلا يُطبَّق عند التفعيل التالي
['salesStartHour', 'salesEndHour', 'salesIntervalHours', 'salesIntervalMinutes'].forEach((id) => {
  const el = $(id);
  if (!el) return;
  el.addEventListener('change', async () => {
    if (!salesRunning || !salesRecipients.size) return;
    try {
      const res = await jpost('/api/sales-report/start', { recipients: salesRecipientsList(), config: salesConfigFromForm() });
      const data = await res.json();
      if (res.ok) { renderSalesStatus(data); showSalesMsg('تم تحديث التوقيت ✓', true); }
      else showSalesMsg(data.error || 'تعذّر تحديث التوقيت', false);
    } catch { showSalesMsg('تعذّر الاتصال بالخادم', false); }
  });
});

$('salesStopBtn').addEventListener('click', async () => {
  $('salesStopBtn').disabled = true;
  try {
    const res = await jpost('/api/sales-report/stop', {});
    const data = await res.json();
    if (res.ok) {
      showSalesMsg('تم إيقاف الإرسال التلقائي', true);
      renderSalesStatus(data);
    } else showSalesMsg(data.error || 'تعذّر الإيقاف', false);
  } catch { showSalesMsg('تعذّر الاتصال بالخادم', false); }
  finally { $('salesStopBtn').disabled = false; }
});

$('salesTestBtn').addEventListener('click', async () => {
  if (!salesRecipients.size) { showSalesMsg('اختر مستلماً واحداً على الأقل', false); return; }
  $('salesTestBtn').disabled = true;
  showSalesMsg('جاري الإرسال التجريبي…', true);
  try {
    const res = await jpost('/api/sales-report/test', { recipients: salesRecipientsList(), config: salesConfigFromForm() });
    const data = await res.json();
    showSalesMsg(res.ok ? 'تم إرسال ملف PDF بنجاح' : (data.error || 'فشل الإرسال'), res.ok);
  } catch { showSalesMsg('تعذّر الاتصال بالخادم', false); }
  finally { $('salesTestBtn').disabled = false; }
});

// ============ معاينة التقرير داخل الموقع (نفس HTML الخاص بالـPDF) ============
function closeSalesPreview() {
  $('salesPreviewModal').classList.add('hidden');
  $('salesPreviewFrame').srcdoc = '';
  $('salesPreviewFrame').classList.add('hidden');
}
$('salesPreviewBtn').addEventListener('click', async () => {
  $('salesPreviewModal').classList.remove('hidden');
  $('salesPreviewFrame').classList.add('hidden');
  $('salesPreviewLoading').classList.remove('hidden');
  $('salesPreviewLoading').textContent = 'جارٍ جلب البيانات…';
  try {
    const res = await jpost('/api/sales-report/preview', {});
    const data = await res.json();
    if (res.ok && data.html) {
      $('salesPreviewFrame').srcdoc = data.html;
      $('salesPreviewFrame').classList.remove('hidden');
      $('salesPreviewLoading').classList.add('hidden');
    } else {
      $('salesPreviewLoading').textContent = data.error || 'تعذّر جلب المعاينة';
    }
  } catch { $('salesPreviewLoading').textContent = 'تعذّر الاتصال بالخادم'; }
});
$('salesPreviewClose').addEventListener('click', closeSalesPreview);
$('salesPreviewModal').addEventListener('click', (e) => { if (e.target.id === 'salesPreviewModal') closeSalesPreview(); });

// ============ تهيئة ============
// تفعيل اللغة العربية لمنتقي التاريخ/الوقت مع AM/PM لاتينية
if (window.flatpickr && flatpickr.l10ns && flatpickr.l10ns.ar) {
  flatpickr.l10ns.ar.amPM = ['AM', 'PM'];
  // أسماء الأشهر المستعملة في العراق — نفس أسماء التلميحات ووصف الجدولة
  flatpickr.l10ns.ar.months.longhand = [...MONTHS_AR];
  flatpickr.localize(flatpickr.l10ns.ar);
}
// منتقي التاريخ + الوقت (تقويم رسمي) لحقل "مرة واحدة"
fpScheduled = flatpickr('#scheduledAt', {
  enableTime: true,
  dateFormat: 'Y-m-d H:i',        // القيمة الداخلية (24 ساعة — يقرأها الخادم)
  altInput: true,
  altFormat: 'Y-m-d h:i K',       // العرض للمستخدم (12 ساعة + AM/PM)
  time_24hr: false,
  minDate: 'today',
  disableMobile: true, // استخدم تقويم flatpickr دائماً (حتى على الجوال)
});
// منتقي تاريخ أول إرسال — منه يُستنتج يوم الشهر وشهر انطلاق التكرار
fpFirstSend = flatpickr('#firstSendAt', {
  dateFormat: 'Y-m-d',
  minDate: 'today',
  disableMobile: true,
  onChange: renderFirstSendHint,
});
applyScheduleType();
renderTimes();
// ============ تقرير المبيعات اليومي ============
function populateSdTimeSelects() {
  const fill = (id, max, fmt) => { const el = $(id); if (!el || el.options.length) return; let h = ''; for (let i = 0; i <= max; i++) h += `<option value="${i}">${fmt(i)}</option>`; el.innerHTML = h; };
  const hh = (i) => `${String(i).padStart(2, '0')}:00`;
  fill('sdStartHour', 23, hh); fill('sdEndHour', 23, hh);
  fill('sdStartMinute', 59, (i) => `${i} دقيقة`);
  fill('sdIntervalHours', 23, (i) => `${i} ساعة`); fill('sdIntervalMinutes', 59, (i) => `${i} دقيقة`);
}
function sdConfigFromForm() {
  const num = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : d; };
  let startMinute = Math.min(59, Math.max(0, num($('sdStartMinute').value, 58)));
  let startHour = Math.min(23, Math.max(0, num($('sdStartHour').value, 23)));
  let endHour = Math.min(23, Math.max(0, num($('sdEndHour').value, 23)));
  if (endHour < startHour) endHour = startHour;
  let intervalHours = Math.min(23, Math.max(0, num($('sdIntervalHours').value, 24)));
  let intervalMinutes = Math.min(59, Math.max(0, num($('sdIntervalMinutes').value, 0)));
  if (intervalHours === 0 && intervalMinutes === 0) intervalHours = 24;
  return { startHour, startMinute, endHour, intervalHours, intervalMinutes };
}
const sdList = () => [...sdRecipients.values()];
function renderSdRecipients() {
  const label = $('sdPickLabel'), chips = $('sdChips');
  if (!sdRecipients.size) { label.innerHTML = SVG.user + ' اختر جهات/كروبات…'; $('sdPickBtn').classList.remove('chosen'); if (chips) chips.innerHTML = ''; return; }
  $('sdPickBtn').classList.add('chosen');
  label.innerHTML = SVG.user + ` ${sdRecipients.size} مستلم محدّد`;
  if (chips) {
    chips.innerHTML = [...sdRecipients.values()].map((r) => `<span class="chip">${r.type === 'group' ? SVG.users : SVG.user}<span>${escapeHtml(r.label)}</span><button type="button" data-id="${escapeHtml(r.id)}" class="chip-x">✕</button></span>`).join('');
    chips.querySelectorAll('.chip-x').forEach((b) => b.addEventListener('click', () => { sdRecipients.delete(b.dataset.id); renderSdRecipients(); }));
  }
}
function renderSdStatus(data) {
  const on = data.enabled && data.running; sdRunning = on;
  $('sdRunningBadge').classList.toggle('hidden', !on);
  $('sdStartBtn').classList.toggle('hidden', on);
  $('sdStopBtn').classList.toggle('hidden', !on);
  if (data.schedule) $('sdRunningBadge').textContent = data.schedule;
  if (Array.isArray(data.recipients) && data.recipients.length) { sdRecipients = new Map(data.recipients.map((r) => [r.id, r])); renderSdRecipients(); }
  if (data.config) { populateSdTimeSelects(); $('sdStartHour').value = data.config.startHour ?? 23; $('sdStartMinute').value = data.config.startMinute ?? 58; $('sdEndHour').value = data.config.endHour ?? 23; $('sdIntervalHours').value = data.config.intervalHours ?? 24; $('sdIntervalMinutes').value = data.config.intervalMinutes ?? 0; }
  const meta = $('sdMeta'); const parts = [];
  if (data.lastRun) parts.push(`آخر إرسال: ${new Date(data.lastRun).toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad' })}`);
  if (data.runCount) parts.push(`عدد الإرسالات: ${data.runCount}`);
  // الأخطاء تظهر في صفحة «السجل» فقط — لا تُعرض هنا
  meta.textContent = parts.join(' • ');
}
async function loadSdStatus() { try { renderSdStatus(await api('/api/sales-daily').then((r) => r.json())); } catch {} }
function showSdMsg(t, ok) { const el = $('sdStatus'); el.className = 'form-msg ' + (ok ? 'ok' : 'err'); el.textContent = t; }
$('sdPickBtn').addEventListener('click', () => openPicker({ kind: 'salesd' }));
$('sdStartBtn').addEventListener('click', async () => {
  if (!sdRecipients.size) { showSdMsg('اختر مستلماً واحداً على الأقل', false); return; }
  $('sdStartBtn').disabled = true;
  try { const res = await jpost('/api/sales-daily/start', { recipients: sdList(), config: sdConfigFromForm() }); const d = await res.json();
    if (res.ok) { showSdMsg(`تم التفعيل — ${d.schedule || ''}`, true); renderSdStatus(d); } else showSdMsg(d.error || 'تعذّر التفعيل', false);
  } catch { showSdMsg('تعذّر الاتصال بالخادم', false); } finally { $('sdStartBtn').disabled = false; }
});
['sdStartHour', 'sdStartMinute', 'sdEndHour', 'sdIntervalHours', 'sdIntervalMinutes'].forEach((id) => { const el = $(id); if (!el) return;
  el.addEventListener('change', async () => { if (!sdRunning || !sdRecipients.size) return;
    try { const res = await jpost('/api/sales-daily/start', { recipients: sdList(), config: sdConfigFromForm() }); const d = await res.json();
      if (res.ok) { renderSdStatus(d); showSdMsg('تم تحديث التوقيت ✓', true); } } catch {} });
});
$('sdStopBtn').addEventListener('click', async () => {
  $('sdStopBtn').disabled = true;
  try { const res = await jpost('/api/sales-daily/stop', {}); const d = await res.json(); if (res.ok) { showSdMsg('تم الإيقاف', true); renderSdStatus(d); } }
  catch { showSdMsg('تعذّر الاتصال بالخادم', false); } finally { $('sdStopBtn').disabled = false; }
});
$('sdTestBtn').addEventListener('click', async () => {
  if (!sdRecipients.size) { showSdMsg('اختر مستلماً واحداً على الأقل', false); return; }
  $('sdTestBtn').disabled = true; showSdMsg('جاري الإرسال التجريبي…', true);
  try { const res = await jpost('/api/sales-daily/test', { recipients: sdList() }); const d = await res.json();
    showSdMsg(res.ok ? 'تم إرسال التقرير بنجاح' : (d.error || 'فشل الإرسال'), res.ok);
  } catch { showSdMsg('تعذّر الاتصال بالخادم', false); } finally { $('sdTestBtn').disabled = false; }
});
$('sdPreviewBtn').addEventListener('click', async () => {
  $('salesPreviewModal').classList.remove('hidden'); $('salesPreviewFrame').classList.add('hidden');
  $('salesPreviewLoading').classList.remove('hidden'); $('salesPreviewLoading').textContent = 'جارٍ جلب البيانات…';
  try { const res = await jpost('/api/sales-daily/preview', {}); const d = await res.json();
    if (res.ok && d.html) { $('salesPreviewFrame').srcdoc = d.html; $('salesPreviewFrame').classList.remove('hidden'); $('salesPreviewLoading').classList.add('hidden'); }
    else $('salesPreviewLoading').textContent = d.error || 'تعذّر جلب المعاينة';
  } catch { $('salesPreviewLoading').textContent = 'تعذّر الاتصال بالخادم'; }
});

// ============ تنبيه المطر ============
const WX_LEVEL_AR = ['لا مطر', 'مطر خفيف', 'مطر متوسط', 'مطر قوي'];
const wxList = () => [...wxRecipients.values()];
const wxTime = (iso) => new Date(iso).toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad', hour: 'numeric', minute: '2-digit', hour12: true, day: '2-digit', month: '2-digit' });
function wxSetChip(el, on) { el.classList.toggle('active', !!on); el.setAttribute('aria-pressed', on ? 'true' : 'false'); }
function wxConfigFromForm() {
  const levels = {};
  $('wxLevels').querySelectorAll('[data-level]').forEach((b) => { levels[b.dataset.level] = b.classList.contains('active'); });
  return {
    levels,
    notifyStop: $('wxNotifyStop').classList.contains('active'),
    intervalMin: Number($('wxInterval').value) || 10,
    repeatMin: Number($('wxRepeat').value) || 0,
  };
}
function renderWxRecipients() {
  const label = $('wxPickLabel'), chips = $('wxChips');
  if (!wxRecipients.size) { label.innerHTML = SVG.user + ' اختر جهات/كروبات…'; $('wxPickBtn').classList.remove('chosen'); chips.innerHTML = ''; return; }
  $('wxPickBtn').classList.add('chosen');
  label.innerHTML = SVG.user + ` ${wxRecipients.size} مستلم محدّد`;
  chips.innerHTML = wxList().map((r) => `<span class="chip">${r.type === 'group' ? SVG.users : SVG.user}<span>${escapeHtml(r.label)}</span><button type="button" data-id="${escapeHtml(r.id)}" class="chip-x" aria-label="إزالة">✕</button></span>`).join('');
  chips.querySelectorAll('.chip-x').forEach((b) => b.addEventListener('click', () => { wxRecipients.delete(b.dataset.id); renderWxRecipients(); wxApplyIfRunning(); }));
}
// القراءة الحالية + الحالة — تتحدّث دورياً دون المساس بحقول النموذج
function renderWxReading(data) {
  const on = data.enabled && data.running; wxRunning = on;
  $('wxRunningBadge').classList.toggle('hidden', !on);
  if (on) $('wxRunningBadge').textContent = `يعمل — فحص كل ${data.config?.intervalMin ?? 10} دقيقة`;
  $('wxStartBtn').classList.toggle('hidden', on);
  $('wxStopBtn').classList.toggle('hidden', !on);
  const r = data.lastReading, lvl = $('wxNowLevel'), det = $('wxNowDetail');
  if (r) {
    lvl.className = `wx-level lvl-${r.level}`;
    lvl.textContent = WX_LEVEL_AR[r.level] || '—';
    const bits = [];
    if (r.rate > 0) bits.push(`≈ ${r.rate} ملم/ساعة`);
    if (r.level > 0 && r.area) bits.push(`الأشدّ عند ${r.area}`);
    if (r.temp != null) bits.push(`${Math.round(r.temp)}°`);
    const next = (r.forecast || []).find((f) => f.level > 0);
    bits.push(next ? `متوقّع ${WX_LEVEL_AR[next.level]} الساعة ${next.time}` : 'لا مطر متوقّع خلال 3 ساعات');
    if (r.checkedAt) bits.push(`آخر فحص ${wxTime(r.checkedAt)}`);
    det.textContent = bits.join(' · ');
  }
  const parts = [];
  if (data.lastAlert?.at) parts.push(`آخر تنبيه: ${data.lastAlert.label || ''} — ${wxTime(data.lastAlert.at)}`);
  if (data.alertCount) parts.push(`عدد التنبيهات: ${data.alertCount}`);
  $('wxMeta').textContent = parts.join(' • ');
}
function renderWxStatus(data) {
  renderWxReading(data);
  if (Array.isArray(data.recipients) && data.recipients.length) { wxRecipients = new Map(data.recipients.map((r) => [r.id, r])); renderWxRecipients(); }
  if (data.config) {
    $('wxLevels').querySelectorAll('[data-level]').forEach((b) => wxSetChip(b, data.config.levels?.[b.dataset.level]));
    wxSetChip($('wxNotifyStop'), data.config.notifyStop);
    $('wxInterval').value = data.config.intervalMin ?? 10;
    $('wxRepeat').value = data.config.repeatMin ?? 120;
  }
}
function showWxMsg(t, ok) { const el = $('wxStatus'); el.className = 'form-msg ' + (ok ? 'ok' : 'err'); el.textContent = t; }
async function loadWxStatus(full) {
  try { const d = await api('/api/weather-alert').then((r) => r.json()); if (full) renderWxStatus(d); else renderWxReading(d); } catch {}
}
async function wxStart(successMsg) {
  if (!wxRecipients.size) { showWxMsg('اختر مستلماً واحداً على الأقل', false); return; }
  try {
    const res = await jpost('/api/weather-alert/start', { recipients: wxList(), config: wxConfigFromForm() }); const d = await res.json();
    if (res.ok) { renderWxStatus(d); showWxMsg(successMsg, true); } else showWxMsg(d.error || 'تعذّر التفعيل', false);
  } catch { showWxMsg('تعذّر الاتصال بالخادم', false); }
}
// أي تغيير في الإعدادات أثناء التشغيل يُحفظ فوراً
function wxApplyIfRunning() { if (wxRunning && wxRecipients.size) wxStart('تم تحديث الإعدادات ✓'); }
$('wxLevels').addEventListener('click', (e) => {
  const b = e.target.closest('.wx-chip'); if (!b) return;
  wxSetChip(b, !b.classList.contains('active'));
  wxApplyIfRunning();
});
['wxInterval', 'wxRepeat'].forEach((id) => $(id).addEventListener('change', wxApplyIfRunning));
$('wxPickBtn').addEventListener('click', () => openPicker({ kind: 'weather' }));
$('wxStartBtn').addEventListener('click', async () => { $('wxStartBtn').disabled = true; await wxStart('تم تفعيل تنبيه المطر'); $('wxStartBtn').disabled = false; });
$('wxStopBtn').addEventListener('click', async () => {
  $('wxStopBtn').disabled = true;
  try { const res = await jpost('/api/weather-alert/stop', {}); const d = await res.json(); if (res.ok) { renderWxReading(d); showWxMsg('تم الإيقاف', true); } }
  catch { showWxMsg('تعذّر الاتصال بالخادم', false); } finally { $('wxStopBtn').disabled = false; }
});
$('wxCheckBtn').addEventListener('click', async () => {
  $('wxCheckBtn').disabled = true; showWxMsg('جارٍ فحص الطقس…', true);
  try { const res = await jpost('/api/weather-alert/check', {}); const d = await res.json();
    if (res.ok) { renderWxReading(d); showWxMsg(`الطقس الآن: ${WX_LEVEL_AR[d.lastReading?.level ?? 0]}`, true); } else showWxMsg(d.error || 'تعذّر جلب الطقس', false);
  } catch { showWxMsg('تعذّر الاتصال بالخادم', false); } finally { $('wxCheckBtn').disabled = false; }
});
$('wxTestBtn').addEventListener('click', async () => {
  if (!wxRecipients.size) { showWxMsg('اختر مستلماً واحداً على الأقل', false); return; }
  $('wxTestBtn').disabled = true; showWxMsg('جارٍ الإرسال التجريبي…', true);
  try { const res = await jpost('/api/weather-alert/test', { recipients: wxList() }); const d = await res.json();
    if (res.ok) { renderWxReading(d); showWxMsg('تم إرسال الرسالة التجريبية', true); } else showWxMsg(d.error || 'فشل الإرسال', false);
  } catch { showWxMsg('تعذّر الاتصال بالخادم', false); } finally { $('wxTestBtn').disabled = false; }
});

// ============ البحث الإحصائي ============
(function initSearchDates() {
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const first = `${now.getFullYear()}-${p(now.getMonth() + 1)}-01`;
  const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  if ($('searchFrom')) $('searchFrom').value = first;
  if ($('searchTo')) $('searchTo').value = today;
})();
let searchItems = [];
const fmtN = (n) => Number(n || 0).toLocaleString('en-US');
function showSearchMsg(text, ok) { const el = $('searchStatus'); el.className = 'form-msg ' + (ok ? 'ok' : 'err'); el.textContent = text; }
function renderSearchTable() {
  const q = $('searchFilter').value.trim();
  const rows = q ? searchItems.filter((i) => i.name.includes(q)) : searchItems;
  $('searchTbody').innerHTML = rows.length
    ? rows.map((i) => `<tr><td>${escapeHtml(i.name)}</td><td class="num">${fmtN(i.qty)}</td><td class="num">${fmtN(i.value)}</td></tr>`).join('')
    : '<tr><td colspan="3" class="empty-row">لا صنف مطابق</td></tr>';
}
$('searchBtn').addEventListener('click', async () => {
  const from = $('searchFrom').value, to = $('searchTo').value;
  if (!from || !to) { showSearchMsg('اختر تاريخ البداية والنهاية', false); return; }
  $('searchBtn').disabled = true;
  showSearchMsg('جارٍ البحث وجلب البيانات…', true);
  $('searchResults').classList.add('hidden');
  try {
    const res = await jpost('/api/sales-search', { fromDate: from, toDate: to });
    const d = await res.json();
    if (res.ok && d.result) {
      const r = d.result;
      searchItems = r.items || [];
      $('searchSummary').innerHTML = `<span><b>${fmtN(r.itemCount)}</b> صنف</span><span>إجمالي المبيعات <b>${fmtN(r.totalValue)}</b></span><span><b>${fmtN(r.orders)}</b> طلب</span>`;
      $('searchFilter').value = '';
      renderSearchTable();
      $('searchResults').classList.remove('hidden');
      showSearchMsg(`النتائج من ${r.fromDate} إلى ${r.toDate}`, true);
    } else showSearchMsg(d.error || 'تعذّر البحث', false);
  } catch { showSearchMsg('تعذّر الاتصال بالخادم', false); }
  finally { $('searchBtn').disabled = false; }
});
$('searchFilter').addEventListener('input', renderSearchTable);

// ============ سجلّ الأخطاء ============
const logModal = $('logModal');
function fmtLogTime(iso) {
  try {
    return new Intl.DateTimeFormat('ar', {
      timeZone: 'Asia/Baghdad', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
    }).format(new Date(iso));
  } catch { return iso; }
}
function updateLogBadge(count) {
  const b = $('logBadge');
  if (!b) return;
  if (count > 0) { b.textContent = count > 999 ? '999+' : count; b.classList.remove('hidden'); }
  else b.classList.add('hidden');
}
function renderErrorLogs(logs, count) {
  $('logSummary').textContent = count ? (`${count} خطأ مسجّل — الأحدث أولاً`) : 'لا أخطاء';
  const el = $('logList');
  if (!logs.length) { el.innerHTML = '<div class="log-empty">لا توجد أخطاء مسجّلة ✅</div>'; return; }
  el.innerHTML = logs.map((l) => `
    <div class="log-item">
      <div class="log-item__top">
        <span class="log-item__src">${escapeHtml(l.source || 'system')}</span>
        <span class="log-item__time">${escapeHtml(fmtLogTime(l.ts))}</span>
      </div>
      <div class="log-item__msg">${escapeHtml(l.message || '')}</div>
    </div>`).join('');
}
async function loadErrorLogs() {
  try {
    const d = await api('/api/logs?limit=300').then((r) => r.json());
    renderErrorLogs(d.logs || [], d.count || 0);
    updateLogBadge(d.count || 0);
  } catch { $('logList').innerHTML = '<div class="log-empty">تعذّر جلب السجل</div>'; }
}
async function refreshLogBadge() {
  try { const d = await api('/api/logs?limit=1').then((r) => r.json()); updateLogBadge(d.count || 0); } catch {}
}
$('viewLogBtn').addEventListener('click', () => { logModal.classList.remove('hidden'); loadErrorLogs(); });
$('logClose').addEventListener('click', () => logModal.classList.add('hidden'));
logModal.addEventListener('click', (e) => { if (e.target === logModal) logModal.classList.add('hidden'); });
$('logRefreshBtn').addEventListener('click', loadErrorLogs);
$('logClearBtn').addEventListener('click', async () => {
  if (!confirm('مسح كل سجلّ الأخطاء؟')) return;
  try { await jpost('/api/logs/clear', {}); } catch {}
  loadErrorLogs();
});

loadSections();
loadTemplates();
populateSalesTimeSelects();
loadSalesStatus();
populateSdTimeSelects();
loadSdStatus();
loadWxStatus(true);
pollStatus();
loadList();
refreshLogBadge();
setInterval(pollStatus, 3000);
setInterval(loadList, 12000);
setInterval(loadSalesStatus, 15000);
setInterval(refreshLogBadge, 20000);
setInterval(() => loadWxStatus(false), 60000);
