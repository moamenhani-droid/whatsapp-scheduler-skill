// رقعة ضرورية لمكتبة whatsapp-web.js (الإصدار 1.34.7 وما قبله).
//
// العطل: عند إرسال صورة أو ملف، تُنسخ خصائص نموذج الوسائط داخل كائن الرسالة
// (‎...mediaOptions‎)، ومن بينها الحقل الداخلي ‎__x_id‎ الذي يطغى على معرّف
// الرسالة الحقيقي، فيفشل getValidatedSender داخل واتساب ويب بالخطأ:
//   Data passed to getter must include an id property (it's how we memoize)
// النتيجة: كل الرسائل التي تحوي صورة/ملف تفشل، بينما الرسائل النصّية تنجح.
//
// الحل (نفسه المعتمد في المشروع الأصلي: wwebjs/whatsapp-web.js#201938):
// حذف ‎__x_id‎ من كائن الرسالة قبل بنائها.
//
// تُطبَّق الرقعة تلقائياً عند الإقلاع وقبل تحميل المكتبة، وهي آمنة للتكرار،
// فتعود من تلقاء نفسها بعد أي إعادة تثبيت لـ node_modules.

const fs = require('fs');
const path = require('path');

const TARGET = path.join(
  __dirname, '..', 'node_modules', 'whatsapp-web.js', 'src', 'util', 'Injected', 'Utils.js'
);

const FIXES = [
  // (1) عطل إرسال الصور والملفات: نموذج الوسائط يحمل حقلاً داخلياً اسمه __x_id
  // يطغى على معرّف الرسالة عند نسخ خصائصه، فيفشل getValidatedSender بالخطأ
  // «Data passed to getter must include an id property». حذفه يُبقي المعرّف الصحيح.
  {
    name: 'إرسال الوسائط (__x_id)',
    marker: 'delete message.__x_id;',
    find: "        // Bot's won't reply if canonicalUrl is set (linking)",
    replace: [
      '        // [رقعة محلية] نموذج الوسائط يحمل حقلاً داخلياً اسمه __x_id يطغى على',
      '        // معرّف الرسالة عند نسخ خصائصه أعلاه، فيفشل getValidatedSender ويتعطّل',
      '        // إرسال الصور والملفات. حذفه يُبقي معرّف الرسالة الصحيح (newMsgKey).',
      '        delete message.__x_id;',
      '',
      "        // Bot's won't reply if canonicalUrl is set (linking)",
    ].join('\n'),
  },
  // (2) واتساب ويب الحديث لم يعد يضع المعرّف المسلسل في _serialized بل في $1،
  // فكانت المكتبة ترجع undefined بعد كل إرسال؛ فيظن التطبيق أن الإرسال نجح
  // حتى حين يفشل فعلاً. نقرأ المعرّف من الحقلين معاً.
  {
    name: 'معرّف الرسالة بعد الإرسال ($1)',
    marker: 'newMsgKey.$1',
    find: [
      '        return window',
      "            .require('WAWebCollections')",
      '            .Msg.get(newMsgKey._serialized);',
    ].join('\n'),
    replace: [
      '        // [رقعة محلية] المعرّف المسلسل صار في $1 على نسخ واتساب الحديثة.',
      '        const sentKey =',
      '            newMsgKey._serialized || newMsgKey.$1 || String(newMsgKey);',
      '        return window',
      "            .require('WAWebCollections')",
      '            .Msg.get(sentKey);',
    ].join('\n'),
  },
];
function patchWwebjs() {
  try {
    if (!fs.existsSync(TARGET)) {
      console.warn('[رقعة] لم يُعثر على ملف whatsapp-web.js المطلوب ترقيعه.');
      return false;
    }
    let src = fs.readFileSync(TARGET, 'utf8');
    let changed = false;
    let ok = true;
    for (const fix of FIXES) {
      if (src.includes(fix.marker)) continue; // مُرقَّع مسبقاً
      if (!src.includes(fix.find)) {
        console.warn(`[رقعة] تعذّر تحديد موضع رقعة «${fix.name}» — ربما تغيّر إصدار المكتبة.`);
        ok = false;
        continue;
      }
      src = src.replace(fix.find, fix.replace);
      console.log(`[رقعة] طُبّقت رقعة «${fix.name}» على whatsapp-web.js ✅`);
      changed = true;
    }
    if (changed) fs.writeFileSync(TARGET, src, 'utf8');
    return ok;
  } catch (e) {
    console.warn('[رقعة] فشل تطبيق الرقعة:', e && e.message);
    return false;
  }
}

module.exports = patchWwebjs;

if (require.main === module) {
  process.exitCode = patchWwebjs() ? 0 : 1;
}
