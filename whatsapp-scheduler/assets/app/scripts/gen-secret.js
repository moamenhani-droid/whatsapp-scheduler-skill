// أداة لتوليد سر جلسة عشوائي قوي
// الاستخدام:  npm run secret
const crypto = require('crypto');

const secret = crypto.randomBytes(48).toString('hex');
console.log('\n  ضع هذه القيمة في ملف .env بجانب SESSION_SECRET=\n');
console.log('  ' + secret + '\n');
