const fs = require('node:fs');
const path = require('node:path');

const bucket = process.argv[2];
if (!bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
  throw new Error('Pass an Object Storage bucket name without dots');
}
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/gi)];
if (styles.length !== 1 || !styles[0][1].trim()) {
  throw new Error('Expected exactly one nonempty inline style block');
}
const href = `https://${bucket}.storage.yandexcloud.net/site.css`;
const cloudHtml = html.replace(styles[0][0], `<link rel="stylesheet" href="${href}">`);
fs.writeFileSync(path.join(__dirname, 'site.css'), styles[0][1], 'utf8');
fs.writeFileSync(path.join(__dirname, 'index.cloud.html'), cloudHtml, 'utf8');
