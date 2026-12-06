// أداة لتوليد كلمة مرور مشفّرة بـ bcrypt
// الاستخدام:  npm run hash "كلمة المرور"
const bcrypt = require('bcryptjs');

const password = process.argv[2];

if (!password) {
  console.error('\n  الاستخدام:  npm run hash "كلمة_المرور"\n');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 12);
console.log('\n  ضع هذه القيمة في ملف .env بجانب ADMIN_PASSWORD_HASH=\n');
console.log('  ' + hash + '\n');
