// خادم ساكن بسيط لمعاينة ملفات HTML أثناء التطوير فقط
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 4599;
const ROOT = path.join(__dirname, '..');

http.createServer((req, res) => {
  let file = decodeURIComponent(req.url.split('?')[0]);
  if (file === '/') file = '/preview_report.html';
  const full = path.join(ROOT, file);
  if (!full.startsWith(ROOT) || !fs.existsSync(full)) {
    res.writeHead(404); res.end('not found'); return;
  }
  const ext = path.extname(full).toLowerCase();
  const type = ext === '.html' ? 'text/html; charset=utf-8'
    : ext === '.pdf' ? 'application/pdf' : 'text/plain; charset=utf-8';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(full).pipe(res);
}).listen(PORT, () => console.log(`static preview on http://localhost:${PORT}`));
