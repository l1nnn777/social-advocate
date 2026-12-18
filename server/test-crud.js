'use strict';

// Сквозной тест CRUD для обращений. Использует отдельную временную JSON-БД;
// данные основной папки проекта и живого облачного стенда не изменяются.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

let tempDir;
let server;
let baseUrl;
let token;
let app;
const originalEnv = Object.fromEntries(['NODE_ENV', 'DB_PATH', 'JWT_SECRET', 'REQUEST_EVENT_FUNCTION_ID'].map(key => [key, process.env[key]]));
before(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'social-advocate-crud-'));
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DB_PATH: path.join(tempDir, 'data.json'),
    JWT_SECRET: 'crud-test-secret-with-more-than-thirty-two-characters',
    REQUEST_EVENT_FUNCTION_ID: ''
  };
  execFileSync(process.execPath, [path.join(__dirname, 'initDb.js')], {
    env,
    stdio: 'pipe'
  });
  process.env.NODE_ENV = env.NODE_ENV;
  process.env.DB_PATH = env.DB_PATH;
  process.env.JWT_SECRET = env.JWT_SECRET;
  delete process.env.REQUEST_EVENT_FUNCTION_ID;
  app = require('./index');
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const login = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ login: 'admin', password: 'admin123' })
  });
  assert.equal(login.status, 200, 'тестовый администратор должен войти');
  token = (await login.json()).token;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('обращение проходит полный CRUD и сохраняется между запросами', async () => {
  const publicCreate = await fetch(`${baseUrl}/api/requests`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Тестовый пользователь CRUD',
      client_phone: '+1 202 555 0109',
      tema: 'Проверка CRUD',
      description: 'Изолированный автоматический тест; не обрабатывать.'
    })
  });
  assert.equal(publicCreate.status, 201, 'Create: обращение создано');
  const created = await publicCreate.json();
  assert.equal(created.request_number, 4, 'тестовая база содержит 3 исходных обращения');

  const authHeaders = { authorization: `Bearer ${token}` };
  const listResponse = await fetch(`${baseUrl}/api/admin/requests?status=all`, { headers: authHeaders });
  assert.equal(listResponse.status, 200, 'Read: список обращений доступен');
  let requests = (await listResponse.json()).requests;
  let record = requests.find(item => item.id === created.request_id);
  assert.ok(record, 'созданное обращение присутствует в списке');

  const detailResponse = await fetch(`${baseUrl}/api/admin/requests/${encodeURIComponent(created.request_id)}`, { headers: authHeaders });
  assert.equal(detailResponse.status, 200, 'Read: карточка обращения доступна');
  assert.equal((await detailResponse.json()).tema, 'Проверка CRUD');

  const updateResponse = await fetch(`${baseUrl}/api/admin/requests/${encodeURIComponent(created.request_id)}`, {
    method: 'PATCH',
    headers: { ...authHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'in_progress', response: 'Ответ для автоматического теста' })
  });
  assert.equal(updateResponse.status, 200, 'Update: обращение изменено');
  assert.equal((await updateResponse.json()).request.status, 'in_progress');

  const reread = await fetch(`${baseUrl}/api/admin/requests/${encodeURIComponent(created.request_id)}`, { headers: authHeaders });
  assert.equal(reread.status, 200);
  assert.equal((await reread.json()).response, 'Ответ для автоматического теста', 'изменение сохранилось между запросами');

  const deleteResponse = await fetch(`${baseUrl}/api/admin/requests/${encodeURIComponent(created.request_id)}`, {
    method: 'DELETE', headers: authHeaders
  });
  assert.equal(deleteResponse.status, 200, 'Delete: администратор удалил запись');

  const afterDelete = await fetch(`${baseUrl}/api/admin/requests/${encodeURIComponent(created.request_id)}`, { headers: authHeaders });
  assert.equal(afterDelete.status, 404, 'удалённая запись больше не открывается');
  const finalList = await fetch(`${baseUrl}/api/admin/requests?status=all`, { headers: authHeaders });
  assert.equal(finalList.status, 200);
  assert.equal((await finalList.json()).requests.some(item => item.id === created.request_id), false, 'удалённая запись отсутствует в списке');
});
