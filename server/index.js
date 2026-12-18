/**
 * ============================================================
 * server/index.js — Главный файл сервера (точка входа)
 * ============================================================
 * Express.js HTTP-сервер, реализующий REST API для системы
 * юридической помощи «Социальный Адвокат».
 *
 * Структура API:
 *   Публичные маршруты (без авторизации):
 *     POST /api/requests          — подать обращение с сайта
 *     GET  /api/requests/status   — проверить статус обращения
 *
 *   Авторизация:
 *     POST /api/admin/login       — вход для админа и юриста
 *
 *   Защищённые маршруты (требуют JWT-токен):
 *     /api/admin/stats            — статистика дашборда
 *     /api/admin/requests/*       — управление обращениями
 *     /api/admin/cases/*          — управление делами
 *     /api/admin/clients/*        — управление клиентами
 *     /api/admin/lawyers/*        — управление юристами и профилями
 *     /api/admin/normative-acts/* — справочник нормативных актов
 *     /api/admin/case-acts        — привязка актов к делу
 * ============================================================
 */

// ── Подключение внешних библиотек ──────────────────────────

// express — веб-фреймворк: роутинг, middleware, обработка запросов
const express = require('express');

// cors — Cross-Origin Resource Sharing: разрешает запросы с других доменов
// (нужно когда фронтенд и бэкенд работают на разных портах/доменах)
const cors = require('cors');

// path — построение путей к файлам (кроссплатформенно)
const path = require('path');

// fs — работа с файловой системой (удаление загруженных файлов)
const fs = require('fs');

// bcryptjs — хеширование и проверка паролей
const bcrypt = require('bcryptjs');

// jsonwebtoken — создание и верификация JWT-токенов авторизации
const jwt = require('jsonwebtoken');

// multer — middleware для обработки загрузки файлов (multipart/form-data)
const multer = require('multer');

// uuid — генерация уникальных идентификаторов (UUID v4)
// Деструктурируем v4 и переименовываем в uuid для краткости
const { v4: uuid } = require('uuid');

// Наши функции для работы с JSON-базой данных
const { loadDB, saveDB } = require('./db');

// ── Создание приложения и конфигурация ─────────────────────

// Создаём экземпляр Express-приложения
const app = express();

// Порт: берём из переменной окружения PORT, иначе используем 3000.
// process.env.PORT устанавливается на хостингах (Railway, Render и др.)
const PORT = process.env.PORT || 3000;

// Секретный ключ для подписи JWT-токенов.
// В production ОБЯЗАТЕЛЬНО задайте JWT_SECRET в переменных окружения!
// Случайная строка из 32+ символов: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
const configuredSecret = process.env.JWT_SECRET?.trim();
if (process.env.NODE_ENV === 'production' && (!configuredSecret || configuredSecret.length < 32)) {
  throw new Error('Set JWT_SECRET to a random secret of at least 32 characters for production');
}
const SECRET = configuredSecret || 'social_advocate_2026';

// ── Глобальные Middleware ───────────────────────────────────

// Разрешаем CORS-запросы с любых источников (можно ограничить в production)
app.use(cors());

// Парсим тело запроса как JSON — наполняет req.body объектом
app.use(express.json());

// В облачном режиме HTML берётся из deploy/index.cloud.html: он загружает CSS
// из Object Storage, но API оставляет на том же origin (ALB). Локально
// продолжается обычная раздача public/index.html со встроенными стилями.
if (process.env.OBJECT_STORAGE_FRONTEND === '1') {
  app.get('/', (req, res) => res.sendFile(path.join(__dirname, '../deploy/index.cloud.html')));
}

// Отдаём статичные файлы публичного сайта из папки /public
// (HTML, CSS, JS, картинки для посетителей)
app.use(express.static(path.join(__dirname, '../public')));

// Отдаём загруженные файлы (документы дел, фото юристов) по URL /uploads/
// Например: http://localhost:3000/uploads/photo.jpg
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health-check для Application Load Balancer и мониторинга Yandex Cloud.
// Endpoint не обращается к пользовательским данным и отвечает быстро.
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'social-advocate' });
});

/* ══════════════════════════════════════════════════════════
   КОНФИГУРАЦИЯ MULTER (загрузка файлов)
══════════════════════════════════════════════════════════ */

/**
 * storage — настройка хранилища для загружаемых файлов.
 * diskStorage сохраняет файлы на диск (альтернатива — memoryStorage в ОЗУ)
 */
const storage = multer.diskStorage({
  /**
   * destination — определяет папку для сохранения файла.
   * @param {Object} req  — HTTP-запрос
   * @param {Object} file — информация о загружаемом файле
   * @param {Function} cb — callback(ошибка, путь_к_папке)
   */
  destination: (req, file, cb) => {
    // Путь к папке для хранения загруженных файлов
    const dir = path.join(__dirname, '../uploads');

    // Создаём папку если не существует (не падаем с ошибкой если она есть)
    fs.mkdirSync(dir, { recursive: true });

    // Передаём путь в multer (null = нет ошибки)
    cb(null, dir);
  },

  /**
   * filename — определяет имя файла на диске.
   * Используем временную метку + случайный UUID, чтобы:
   *   1. Избежать коллизий при одинаковых именах файлов
   *   2. Предотвратить перезапись существующих файлов
   * @param {Function} cb — callback(ошибка, имя_файла)
   */
  filename: (req, file, cb) => {
    // Извлекаем расширение из оригинального имени (.pdf, .docx и т.д.)
    const ext = path.extname(file.originalname);

    // Формируем уникальное имя: timestamp-8символовUUID.расширение
    // Например: 1717000000000-A1B2C3D4.pdf
    const name = `${Date.now()}-${uuid().slice(0, 8)}${ext}`;

    cb(null, name);
  }
});

/**
 * upload — настроенный экземпляр multer для использования в маршрутах.
 * upload.single('fieldName') — принимает один файл из поля формы fieldName
 */
const upload = multer({
  storage, // Используем настроенное хранилище на диске

  limits: {
    fileSize: 20 * 1024 * 1024 // Максимальный размер файла: 20 МБ
  },

  /**
   * fileFilter — фильтрует файлы по расширению.
   * Принимаем только офисные документы и изображения.
   * @param {Function} cb — callback(ошибка, принять_файл)
   */
  fileFilter: (req, file, cb) => {
    // Список разрешённых расширений
    const allowed = ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.jpg', '.jpeg', '.png'];

    // Получаем расширение файла в нижнем регистре
    const ext = path.extname(file.originalname).toLowerCase();

    // Если расширение разрешено — принимаем (true), иначе — отклоняем
    allowed.includes(ext)
      ? cb(null, true)
      : cb(new Error('Недопустимый тип файла'));
  }
});

/* ══════════════════════════════════════════════════════════
   ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ (helpers)
══════════════════════════════════════════════════════════ */

/**
 * uid() — генерирует короткий уникальный идентификатор.
 * Берёт первые 8 символов UUID v4 и переводит в верхний регистр.
 * Используется для создания ID записей: REQ-A1B2C3D4, CASE-F5E6D7C8
 * @returns {string} — 8-символьный ID, например 'A1B2C3D4'
 */
const uid = () => uuid().slice(0, 8).toUpperCase();

/**
 * now() — возвращает текущий момент в ISO 8601 формате.
 * Пример: '2024-06-01T12:00:00.000Z'
 * Используется для полей created_at и updated_at
 * @returns {string} — текущая дата-время в ISO-формате
 */
const now = () => new Date().toISOString();

/* ══════════════════════════════════════════════════════════
   MIDDLEWARE АВТОРИЗАЦИИ
══════════════════════════════════════════════════════════ */

/**
 * auth — middleware для проверки JWT-токена.
 *
 * Ожидает заголовок: Authorization: Bearer <токен>
 * При успешной проверке добавляет данные пользователя в req.user:
 *   req.user.id    — ID пользователя (ADM-001 или LAW-001)
 *   req.user.role  — роль: 'admin' или 'lawyer'
 *   req.user.login — логин пользователя
 *   req.user.name  — имя пользователя
 *
 * @param {Object}   req  — HTTP-запрос
 * @param {Object}   res  — HTTP-ответ
 * @param {Function} next — следующий middleware в цепочке
 */
function auth(req, res, next) {
  // Извлекаем токен из заголовка Authorization: "Bearer <token>"
  // split(' ')[1] берёт часть после пробела
  const token = (req.headers['authorization'] || '').split(' ')[1];

  // Если токен отсутствует — возвращаем 401 Unauthorized
  if (!token) return res.status(401).json({ error: 'Нет токена' });

  try {
    // Верифицируем токен с помощью секретного ключа.
    // jwt.verify выбросит ошибку если токен неверный или просрочен
    req.user = jwt.verify(token, SECRET);

    // Передаём управление следующему обработчику
    next();
  } catch {
    // Токен неверный или истёк — возвращаем 401
    res.status(401).json({ error: 'Токен недействителен' });
  }
}

/**
 * adminOnly — middleware для ограничения доступа только администраторам.
 * Используется после auth для маршрутов, недоступных юристам:
 * удаление записей, создание аккаунтов, управление справочниками.
 *
 * @param {Object}   req  — HTTP-запрос (req.user уже заполнен auth)
 * @param {Object}   res  — HTTP-ответ
 * @param {Function} next — следующий middleware
 */
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Только для администратора' });
  }
  next();
}

/* ══════════════════════════════════════════════════════════
   ПУБЛИЧНЫЕ МАРШРУТЫ (без авторизации)
   Доступны всем посетителям сайта
══════════════════════════════════════════════════════════ */

/**
 * POST /api/requests — подача нового обращения с публичного сайта.
 *
 * Тело запроса (JSON):
 *   client_name    {string} — ФИО клиента (обязательно)
 *   client_phone   {string} — телефон (обязательно)
 *   client_email   {string} — email (необязательно)
 *   client_address {string} — адрес (необязательно)
 *   tema           {string} — тема обращения (обязательно)
 *   description    {string} — описание проблемы (обязательно)
 *
 * Ответ: { success, request_id, request_number }
 */
async function notifyRequestCreated(functionId) {
  if (!/^[a-z0-9]{20}$/.test(functionId)) throw new Error('Invalid REQUEST_EVENT_FUNCTION_ID');
  const metadata = await fetch('http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token', {
    headers: { 'Metadata-Flavor': 'Google' }, redirect: 'error', signal: AbortSignal.timeout(2000)
  });
  if (!metadata.ok) throw new Error(`IAM metadata HTTP ${metadata.status}`);
  const { access_token } = await metadata.json();
  if (!access_token) throw new Error('IAM metadata did not return a token');
  const result = await fetch(`https://functions.yandexcloud.net/${functionId}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
    headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'legal-aid-app' })
  });
  if (!result.ok) throw new Error(`Cloud Function HTTP ${result.status}`);
  if ((await result.json()).processed !== true) throw new Error('Cloud Function did not confirm processing');
  console.info('request_event: processed');
}

app.post('/api/requests', (req, res) => {
  // Деструктурируем нужные поля из тела запроса
  const { client_name, client_phone, client_email, client_address, tema, description } = req.body;

  // Проверяем наличие обязательных полей
  if (!client_name || !client_phone || !description)
    return res.status(400).json({ error: 'Заполните обязательные поля' });

  // Загружаем текущее состояние базы данных
  const db = loadDB();

  // Вычисляем следующий порядковый номер обращения.
  // Math.max(...array) находит максимальный number среди всех обращений,
  // затем +1 даёт следующий. Если обращений нет — начинаем с 1
  const num = db.requests.length
    ? Math.max(...db.requests.map(r => r.number)) + 1
    : 1;

  // Ищем существующего клиента по номеру телефона.
  // replace(/\D/g,'') удаляет все нецифровые символы для сравнения
  // ('+7 (999) 123-45-67' и '79991234567' — один и тот же телефон)
  let client = db.clients.find(
    c => c.phone.replace(/\D/g, '') === client_phone.replace(/\D/g, '')
  );

  // Если клиент с таким телефоном не найден — создаём новую запись
  if (!client) {
    client = {
      id: `CLI-${uid()}`,     // Уникальный ID вида CLI-A1B2C3D4
      fio: client_name,
      phone: client_phone,
      email: client_email || '',
      address: client_address || '',
      created_at: now()
    };
    db.clients.push(client);  // Добавляем клиента в базу
  }

  // Формируем объект нового обращения
  const req_ = {
    id: `REQ-${uid()}`,           // Уникальный ID обращения
    number: num,                   // Порядковый номер для клиента
    client_id: client.id,          // Ссылка на клиента

    // Дублируем контактные данные для быстрого отображения
    // без необходимости дополнительного запроса к таблице clients
    client_name,
    client_phone,
    client_email: client_email || '',
    client_address: client_address || '',

    tema: tema || 'Не указана',    // Тема обращения
    description,                   // Описание проблемы

    status: 'new',                 // Новые обращения всегда 'new'
    created_at: now(),             // Дата и время создания
    updated_at: now(),             // Дата последнего изменения
    response: null,                // Ответ юриста (пока не дан)
    lawyer_id: null                // Юрист ещё не назначен
  };

  // Добавляем обращение в базу и сохраняем на диск
  db.requests.push(req_);
  saveDB(db);

  const eventFunction = process.env.REQUEST_EVENT_FUNCTION_ID;
  if (eventFunction) {
    void notifyRequestCreated(eventFunction).catch(error => {
      console.error(`request_event: ${error.message}`);
    });
  }

  // Возвращаем клиенту 201 Created с данными созданного обращения
  res.status(201).json({
    success: true,
    request_id: req_.id,          // ID для внутреннего использования
    request_number: num            // Номер, который клиент сохраняет для статуса
  });
});

/**
 * GET /api/requests/status — проверка статуса обращения клиентом.
 *
 * Параметры URL:
 *   number {number} — порядковый номер обращения
 *   phone  {string} — последние 4 цифры телефона (для верификации)
 *
 * Ответ: данные обращения без конфиденциальной информации
 */
app.get('/api/requests/status', (req, res) => {
  const { number, phone } = req.query;

  const db = loadDB();

  // Ищем обращение по номеру и последним 4 цифрам телефона.
  // endsWith() проверяет что конец номера совпадает —
  // защита: клиент может проверить только своё обращение
  const r = db.requests.find(r =>
    r.number == number &&
    r.client_phone.replace(/\D/g, '').endsWith(phone.replace(/\D/g, '').slice(-4))
  );

  // Если обращение не найдено — возвращаем 404
  if (!r) return res.status(404).json({ error: 'Обращение не найдено' });

  // Ищем связанное дело (если юрист уже создал его)
  const case_ = db.cases.find(c => c.request_id === r.id);

  // Ищем назначенного юриста для отображения его имени
  const lawyer = r.lawyer_id ? db.lawyers.find(l => l.id === r.lawyer_id) : null;

  // Возвращаем только публичные данные (без ID клиента, внутренних полей)
  res.json({
    id: r.id,
    number: r.number,
    tema: r.tema,
    status: r.status,
    created_at: r.created_at,
    updated_at: r.updated_at,
    description: r.description,
    response: r.response,
    lawyer_name: lawyer ? lawyer.fio : null,    // Имя юриста или null
    case_status: case_ ? case_.status : null    // Статус дела или null
  });
});

/* ══════════════════════════════════════════════════════════
   АВТОРИЗАЦИЯ (единая точка входа для админов и юристов)
══════════════════════════════════════════════════════════ */

/**
 * POST /api/admin/login — вход в систему.
 *
 * Работает для двух типов пользователей:
 *   1. Администраторы (из таблицы admins) — полный доступ
 *   2. Юристы (из таблицы lawyers) — ограниченный доступ
 *
 * Тело запроса: { login, password }
 * Ответ: { token, name, role }
 */
app.post('/api/admin/login', async (req, res) => {
  const { login, password } = req.body;
  const db = loadDB();

  // Сначала ищем среди администраторов
  let user = db.admins.find(a => a.login === login);
  let role = 'admin';
  let id_field = user?.id; // Опциональная цепочка: user?.id = undefined если user не найден

  // Если не нашли среди админов — ищем среди активных юристов
  // is_active: true — деактивированные аккаунты не могут войти
  if (!user) {
    user = db.lawyers.find(l => l.login === login && l.is_active);
    role = 'lawyer';
    id_field = user?.id;
  }

  // Если пользователь не найден ни там ни там — возвращаем ошибку
  // Намеренно не говорим «пользователь не существует» — это утечка данных
  if (!user) return res.status(401).json({ error: 'Неверный логин или пароль' });

  // Проверяем пароль: bcrypt.compare сравнивает открытый пароль с хешем
  // Это асинхронная операция — await обязателен
  const ok = await bcrypt.compare(password, user.password_hash);

  // Если пароль неверный — возвращаем ту же ошибку
  if (!ok) return res.status(401).json({ error: 'Неверный логин или пароль' });

  // Создаём JWT-токен с данными пользователя (payload).
  // Токен подписывается SECRET и содержит: id, login, name, role
  // expiresIn: '24h' — токен истечёт через 24 часа
  const token = jwt.sign(
    { id: id_field, login: user.login, name: user.name || user.fio, role },
    SECRET,
    { expiresIn: '24h' }
  );

  // Возвращаем токен и базовые данные пользователя
  res.json({ token, name: user.name || user.fio, role });
});

/* ══════════════════════════════════════════════════════════
   СТАТИСТИКА ДАШБОРДА
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/stats — агрегированная статистика для главного экрана.
 * Требует авторизации (любой роли).
 *
 * Ответ: счётчики по обращениям, делам, клиентам, юристам
 *        + 5 последних обращений для виджета дашборда
 */
app.get('/api/admin/stats', auth, (req, res) => {
  const db = loadDB();
  const rq = db.requests; // Сокращение для удобства

  // Определяем начало текущих суток для подсчёта «сегодняшних» обращений
  const today = new Date();
  today.setHours(0, 0, 0, 0); // Обнуляем часы, минуты, секунды, миллисекунды

  res.json({
    requests: {
      total:       rq.length,                                              // Всего
      new:         rq.filter(r => r.status === 'new').length,             // Новых
      in_progress: rq.filter(r => r.status === 'in_progress').length,    // В работе
      closed:      rq.filter(r => r.status === 'closed').length,          // Завершённых
      today:       rq.filter(r => new Date(r.created_at) >= today).length // За сегодня
    },
    cases: {
      total:  db.cases.length,
      active: db.cases.filter(c => c.status === 'active').length,
      closed: db.cases.filter(c => c.status === 'closed').length
    },
    clients: { total: db.clients.length },
    lawyers:  { total: db.lawyers.length },

    // 5 самых последних обращений: сортируем по дате убывания, берём первые 5
    recent_requests: [...rq]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 5)
  });
});

/* ══════════════════════════════════════════════════════════
   ОБРАЩЕНИЯ (CRUD)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/requests — список обращений с фильтрацией.
 *
 * Параметры URL:
 *   status {string} — фильтр по статусу ('new', 'in_progress', 'closed', 'all')
 *   search {string} — поиск по имени клиента, описанию, теме, ID
 *
 * Особенность: юрист видит только СВОИ обращения (где lawyer_id === его ID).
 * Администратор видит все.
 */
app.get('/api/admin/requests', auth, (req, res) => {
  const db = loadDB();
  const { status, search } = req.query;

  // Создаём копию массива [...db.requests] чтобы не мутировать оригинал,
  // сортируем по дате убывания (новые — первыми)
  let list = [...db.requests].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  // Юрист видит только обращения, назначенные ему
  if (req.user.role === 'lawyer') {
    list = list.filter(r => r.lawyer_id === req.user.id);
  }

  // Фильтр по статусу (если не 'all')
  if (status && status !== 'all') {
    list = list.filter(r => r.status === status);
  }

  // Текстовый поиск по нескольким полям
  if (search) {
    const s = search.toLowerCase();
    list = list.filter(r =>
      r.client_name.toLowerCase().includes(s) ||
      r.description.toLowerCase().includes(s) ||
      r.id.toLowerCase().includes(s) ||
      (r.tema || '').toLowerCase().includes(s)
    );
  }

  // Обогащаем каждое обращение именем юриста для отображения в таблице
  // Без этого пришлось бы делать отдельный запрос на фронте
  list = list.map(r => ({
    ...r,
    lawyer_name: r.lawyer_id
      ? (db.lawyers.find(l => l.id === r.lawyer_id) || {}).fio
      : null
  }));

  res.json({ requests: list });
});

/**
 * GET /api/admin/requests/:id — одно обращение по ID.
 * Дополнительно возвращает связанное дело и данные юриста.
 */
app.get('/api/admin/requests/:id', auth, (req, res) => {
  const db = loadDB();

  // Ищем обращение по ID из URL-параметра
  const r = db.requests.find(r => r.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Не найдено' });

  // Ищем связанное дело (если оно было создано)
  const case_ = db.cases.find(c => c.request_id === r.id);

  // Ищем юриста если назначен
  const lawyer = r.lawyer_id ? db.lawyers.find(l => l.id === r.lawyer_id) : null;

  // Spread-оператор ...r копирует все поля обращения,
  // затем добавляем вычисленные поля
  res.json({ ...r, case: case_ || null, lawyer: lawyer || null });
});

/**
 * PATCH /api/admin/requests/:id — частичное обновление обращения.
 * Разрешены к изменению: status, response, lawyer_id, tema
 */
app.patch('/api/admin/requests/:id', auth, (req, res) => {
  const db  = loadDB();

  // findIndex возвращает позицию элемента или -1 если не найден
  const idx = db.requests.findIndex(r => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // Обновляем только разрешённые поля, которые пришли в теле запроса.
  // Проверка !== undefined позволяет передать пустую строку '' или null
  ['status', 'response', 'lawyer_id', 'tema'].forEach(k => {
    if (req.body[k] !== undefined) db.requests[idx][k] = req.body[k];
  });

  // Обновляем метку времени последнего изменения
  db.requests[idx].updated_at = now();

  saveDB(db);
  res.json({ success: true, request: db.requests[idx] });
});

/**
 * DELETE /api/admin/requests/:id — удаление обращения.
 * Доступно только администраторам (middleware adminOnly)
 */
app.delete('/api/admin/requests/:id', auth, adminOnly, (req, res) => {
  const db  = loadDB();
  const idx = db.requests.findIndex(r => r.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // splice(idx, 1) удаляет 1 элемент начиная с позиции idx
  db.requests.splice(idx, 1);
  saveDB(db);
  res.json({ success: true });
});

/* ══════════════════════════════════════════════════════════
   ДЕЛА (CRUD)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/cases — список дел с полной агрегацией данных.
 *
 * Для каждого дела собирает:
 *   — данные из связанного обращения (имя клиента, тема)
 *   — данные юриста (ФИО)
 *   — список прикреплённых документов
 *   — список привязанных услуг с объектами услуг
 *   — список привязанных нормативных актов с объектами актов
 */
app.get('/api/admin/cases', auth, (req, res) => {
  const db = loadDB();

  // Юрист видит только свои дела
  let cases = db.cases;
  if (req.user.role === 'lawyer') {
    cases = cases.filter(c => c.lawyer_id === req.user.id);
  }

  const list = cases.map(c => {
    // Находим связанное обращение для имени клиента и темы
    const req_ = db.requests.find(r => r.id === c.request_id) || {};

    // Находим юриста по ID
    const law = db.lawyers.find(l => l.id === c.lawyer_id) || {};

    // Все документы, прикреплённые к этому делу
    const docs = db.documents.filter(d => d.case_id === c.id);

    // Нормативные акты дела с полными данными
    const acts = db.case_acts
      .filter(a => a.case_id === c.id)
      .map(ca => ({
        ...ca,
        act: db.normative_acts.find(a => a.id === ca.act_id)
      }));

    return {
      ...c,
      client_name:    req_.client_name,
      tema:           req_.tema,
      lawyer_name:    law.fio,
      documents:      docs,
      services: db.case_services
        .filter(cs => cs.case_id === c.id)
        .map(cs => ({
          ...cs,
          service: db.services.find(s => s.id === cs.service_id) || null
        })),
      acts
    };
  }).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  res.json({ cases: list });
});

/**
 * POST /api/admin/cases — создание нового дела.
 *
 * При создании дела автоматически обновляет статус обращения
 * на 'in_progress' и назначает юриста в обращении.
 *
 * Тело запроса: { request_id, lawyer_id, date_start, status, result }
 */
app.post('/api/admin/cases', auth, (req, res) => {
  const { request_id, lawyer_id, date_start, status, result } = req.body;

  if (!request_id) return res.status(400).json({ error: 'Укажите обращение' });

  const db = loadDB();

  // Формируем объект нового дела
  const case_ = {
    id:         `CASE-${uid()}`,
    request_id,
    lawyer_id:  lawyer_id || null,
    date_start: date_start || now(),  // Если не указана — текущая дата
    status:     status || 'active',
    result:     result || null,
    created_at: now(),
    updated_at: now()
  };

  db.cases.push(case_);

  // Синхронизируем статус и юриста в связанном обращении
  const ri = db.requests.findIndex(r => r.id === request_id);
  if (ri !== -1) {
    db.requests[ri].status    = 'in_progress'; // Обращение теперь «в работе»
    db.requests[ri].lawyer_id = lawyer_id || null;
    db.requests[ri].updated_at = now();
  }

  saveDB(db);
  res.status(201).json({ success: true, case: case_ });
});

/**
 * PATCH /api/admin/cases/:id — обновление данных дела.
 * При смене юриста синхронизирует изменение в связанном обращении.
 */
app.patch('/api/admin/cases/:id', auth, (req, res) => {
  const db  = loadDB();
  const idx = db.cases.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // Обновляем разрешённые поля
  ['lawyer_id', 'status', 'result', 'date_start'].forEach(k => {
    if (req.body[k] !== undefined) db.cases[idx][k] = req.body[k];
  });

  db.cases[idx].updated_at = now();

  // Если сменился юрист — обновляем и в связанном обращении
  if (req.body.lawyer_id !== undefined) {
    const ri = db.requests.findIndex(r => r.id === db.cases[idx].request_id);
    if (ri !== -1) {
      db.requests[ri].lawyer_id  = req.body.lawyer_id;
      db.requests[ri].updated_at = now();
    }
  }

  saveDB(db);
  res.json({ success: true, case: db.cases[idx] });
});

/**
 * DELETE /api/admin/cases/:id — удаление дела (только для админа).
 */
app.delete('/api/admin/cases/:id', auth, adminOnly, (req, res) => {
  const db  = loadDB();
  const idx = db.cases.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });
  db.cases.splice(idx, 1);
  saveDB(db);
  res.json({ success: true });
});

/* ══════════════════════════════════════════════════════════
   ДОКУМЕНТЫ (загрузка файлов)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/documents — список документов (с фильтром по делу).
 * Параметр URL: case_id — ID дела для фильтрации
 */
app.get('/api/admin/documents', auth, (req, res) => {
  const db = loadDB();
  const { case_id } = req.query;

  let list = db.documents;
  if (case_id) list = list.filter(d => d.case_id === case_id);

  res.json({ documents: list });
});

/**
 * POST /api/admin/documents — загрузка файла и создание записи документа.
 *
 * Принимает multipart/form-data с полями:
 *   file     {File}   — загружаемый файл (PDF, Word, Excel, изображение)
 *   case_id  {string} — ID дела (обязательно)
 *   name     {string} — название документа (обязательно)
 *   type     {string} — тип документа (Договор, Претензия и т.д.)
 *
 * upload.single('file') — multer middleware, обрабатывает файл
 * и помещает его данные в req.file
 */
app.post('/api/admin/documents', auth, upload.single('file'), (req, res) => {
  const { case_id, name, type } = req.body;
  if (!case_id || !name) return res.status(400).json({ error: 'Укажите дело и название' });

  const db = loadDB();

  // Формируем запись документа.
  // req.file содержит: fieldname, originalname, mimetype, size, filename, path
  // Если файл не был загружен — поля будут null
  const d = {
    id:           `DOC-${uid()}`,
    case_id,
    name,
    type:         type || 'Документ',
    date_created: now(),
    filename:     req.file ? req.file.filename     : null, // Имя на диске (уникальное)
    originalname: req.file ? req.file.originalname : null, // Оригинальное имя файла
    mimetype:     req.file ? req.file.mimetype     : null, // MIME-тип файла
    size:         req.file ? req.file.size         : null  // Размер в байтах
  };

  db.documents.push(d);
  saveDB(db);
  res.status(201).json({ success: true, document: d });
});

/**
 * DELETE /api/admin/documents/:id — удаление документа.
 * Также удаляет физический файл с диска.
 */
app.delete('/api/admin/documents/:id', auth, (req, res) => {
  const db  = loadDB();
  const idx = db.documents.findIndex(d => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // Удаляем физический файл с диска (если он был загружен)
  if (db.documents[idx].filename) {
    const fp = path.join(__dirname, '../uploads', db.documents[idx].filename);

    // fs.existsSync — проверяем наличие файла перед удалением
    if (fs.existsSync(fp)) fs.unlinkSync(fp); // unlinkSync — синхронное удаление файла
  }

  db.documents.splice(idx, 1);
  saveDB(db);
  res.json({ success: true });
});

/* ══════════════════════════════════════════════════════════
   КЛИЕНТЫ (CRUD)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/clients — список всех клиентов.
 * Дополнительно возвращает количество обращений каждого клиента.
 */
app.get('/api/admin/clients', auth, (req, res) => {
  const db = loadDB();

  const list = db.clients
    .map(c => ({
      ...c,
      // Подсчёт обращений клиента через filter по client_id
      requests_count: db.requests.filter(r => r.client_id === c.id).length
    }))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  res.json({ clients: list });
});

/**
 * GET /api/admin/clients/:id — один клиент со всеми его обращениями.
 */
app.get('/api/admin/clients/:id', auth, (req, res) => {
  const db = loadDB();
  const c  = db.clients.find(c => c.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'Не найдено' });

  // Возвращаем клиента + все его обращения для отображения истории
  res.json({ ...c, requests: db.requests.filter(r => r.client_id === c.id) });
});

/**
 * PATCH /api/admin/clients/:id — обновление данных клиента.
 */
app.patch('/api/admin/clients/:id', auth, (req, res) => {
  const db  = loadDB();
  const idx = db.clients.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // Обновляем только разрешённые поля
  ['fio', 'phone', 'email', 'address'].forEach(k => {
    if (req.body[k] !== undefined) db.clients[idx][k] = req.body[k];
  });

  saveDB(db);
  res.json({ success: true, client: db.clients[idx] });
});

/* ══════════════════════════════════════════════════════════
   ЮРИСТЫ (профили и аккаунты)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/lawyers — список всех юристов.
 * password_hash намеренно исключается из ответа (никогда не передавать клиенту).
 * Дополнительно: количество дел и активных дел каждого юриста.
 */
app.get('/api/admin/lawyers', auth, (req, res) => {
  const db = loadDB();

  const list = db.lawyers.map(l => ({
    ...l,
    password_hash: undefined,  // Убираем хеш пароля из ответа
    cases_count:  db.cases.filter(c => c.lawyer_id === l.id).length,
    active_cases: db.cases.filter(c => c.lawyer_id === l.id && c.status === 'active').length
  }));

  res.json({ lawyers: list });
});

/**
 * GET /api/admin/lawyers/:id — профиль одного юриста.
 * Доступен самому юристу и администратору.
 */
app.get('/api/admin/lawyers/:id', auth, (req, res) => {
  const db = loadDB();
  const l  = db.lawyers.find(l => l.id === req.params.id);
  if (!l) return res.status(404).json({ error: 'Не найдено' });

  // Деструктурируем: password_hash остаётся внутри, safe — всё остальное
  const { password_hash, ...safe } = l;

  res.json({
    ...safe,
    cases_count:  db.cases.filter(c => c.lawyer_id === l.id).length,
    active_cases: db.cases.filter(c => c.lawyer_id === l.id && c.status === 'active').length
  });
});

/**
 * POST /api/admin/lawyers — создание нового юриста с аккаунтом.
 * Только для администратора. Создаёт профиль и учётные данные одновременно.
 *
 * Тело запроса: все поля профиля + login + password
 */
app.post('/api/admin/lawyers', auth, adminOnly, async (req, res) => {
  const {
    fio, specialization, phone, email, login, password,
    bio, education, experience_years, court_practice,
    work_practice, won_cases, total_cases
  } = req.body;

  // Обязательные поля: ФИО, логин и пароль
  if (!fio || !login || !password)
    return res.status(400).json({ error: 'ФИО, логин и пароль обязательны' });

  const db = loadDB();

  // Проверяем уникальность логина среди юристов И администраторов
  if (
    db.lawyers.find(l => l.login === login) ||
    db.admins.find(a => a.login === login)
  ) {
    return res.status(400).json({ error: 'Логин уже занят' });
  }

  // Хешируем пароль перед сохранением
  const hash = await bcrypt.hash(password, 10);

  // Создаём полный объект юриста
  const l = {
    id: `LAW-${uid()}`,
    fio,
    specialization: specialization || '',
    phone:          phone || '',
    email:          email || '',
    photo:          null,               // Фото добавляется отдельным запросом
    bio:            bio || '',
    education:      education || '',
    experience_years: +experience_years || 0,  // Приводим к числу (+)
    court_practice:   court_practice || '',
    work_practice:    work_practice || '',
    won_cases:        +won_cases || 0,
    total_cases:      +total_cases || 0,
    login,
    password_hash: hash,               // Никогда не храним пароль открыто
    role:       'lawyer',
    is_active:  true,
    created_at: now()
  };

  db.lawyers.push(l);
  saveDB(db);

  // Отвечаем без password_hash
  const { password_hash, ...safe } = l;
  res.status(201).json({ success: true, lawyer: safe });
});

/**
 * PATCH /api/admin/lawyers/:id — обновление профиля юриста.
 *
 * Доступен: администратору (любой юрист) и юристу (только свой профиль).
 * Опционально: смена пароля через поле password
 */
app.patch('/api/admin/lawyers/:id', auth, async (req, res) => {
  const db  = loadDB();
  const idx = db.lawyers.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // Юрист может редактировать только собственный профиль
  if (req.user.role === 'lawyer' && req.user.id !== req.params.id) {
    return res.status(403).json({ error: 'Нет доступа' });
  }

  // Список полей профиля разрешённых к изменению
  const fields = [
    'fio', 'specialization', 'phone', 'email', 'bio', 'education',
    'experience_years', 'court_practice', 'work_practice',
    'won_cases', 'total_cases', 'is_active'
  ];

  fields.forEach(k => {
    if (req.body[k] !== undefined) db.lawyers[idx][k] = req.body[k];
  });

  // Если передан новый пароль — хешируем и обновляем
  if (req.body.password) {
    db.lawyers[idx].password_hash = await bcrypt.hash(req.body.password, 10);
  }

  saveDB(db);
  const { password_hash, ...safe } = db.lawyers[idx];
  res.json({ success: true, lawyer: safe });
});

/**
 * POST /api/admin/lawyers/:id/photo — загрузка фотографии юриста.
 * Принимает multipart/form-data с полем 'photo'.
 * Если у юриста уже было фото — старый файл удаляется с диска.
 */
app.post('/api/admin/lawyers/:id/photo', auth, upload.single('photo'), (req, res) => {
  // Юрист может загружать фото только для себя
  if (req.user.role === 'lawyer' && req.user.id !== req.params.id)
    return res.status(403).json({ error: 'Нет доступа' });

  const db  = loadDB();
  const idx = db.lawyers.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });
  if (!req.file)  return res.status(400).json({ error: 'Файл не загружен' });

  // Удаляем старое фото если оно было
  if (db.lawyers[idx].photo) {
    const old = path.join(__dirname, '../uploads', db.lawyers[idx].photo);
    if (fs.existsSync(old)) fs.unlinkSync(old);
  }

  // Сохраняем имя нового файла (не полный путь — только имя файла)
  db.lawyers[idx].photo = req.file.filename;
  saveDB(db);

  res.json({ success: true, photo: req.file.filename });
});

/**
 * DELETE /api/admin/lawyers/:id/photo — удаление фотографии юриста.
 * Устанавливает photo = null (заглушка по умолчанию).
 * Физический файл также удаляется с диска.
 */
app.delete('/api/admin/lawyers/:id/photo', auth, (req, res) => {
  // Юрист может удалить фото только у себя
  if (req.user.role === 'lawyer' && req.user.id !== req.params.id)
    return res.status(403).json({ error: 'Нет доступа' });

  const db  = loadDB();
  const idx = db.lawyers.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });

  // Удаляем файл с диска если он существует
  if (db.lawyers[idx].photo) {
    const fp = path.join(__dirname, '../uploads', db.lawyers[idx].photo);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  }

  // Сбрасываем поле photo в null — на фронте будет отображена SVG-заглушка
  db.lawyers[idx].photo = null;
  saveDB(db);

  res.json({ success: true });
});

/**
 * DELETE /api/admin/lawyers/:id — удаление юриста и его аккаунта.
 * Только для администратора.
 */
app.delete('/api/admin/lawyers/:id', auth, adminOnly, (req, res) => {
  const db  = loadDB();
  const idx = db.lawyers.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Не найдено' });
  db.lawyers.splice(idx, 1);
  saveDB(db);
  res.json({ success: true });
});

/* ══════════════════════════════════════════════════════════
   УСЛУГИ (справочник)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/services — список услуг.
 */
app.get('/api/admin/services', auth, (req, res) => {
  res.json({ services: loadDB().services });
});

/**
 * POST /api/admin/case-services — привязка услуги к делу.
 */
app.post('/api/admin/case-services', auth, (req, res) => {
  const { case_id, service_id, quantity } = req.body;
  if (!case_id || !service_id) {
    return res.status(400).json({ error: 'case_id и service_id обязательны' });
  }

  const db = loadDB();
  if (!db.cases.some(c => c.id === case_id)) {
    return res.status(404).json({ error: 'Дело не найдено' });
  }
  if (!db.services.some(s => s.id === service_id)) {
    return res.status(404).json({ error: 'Услуга не найдена' });
  }
  if (db.case_services.some(cs => cs.case_id === case_id && cs.service_id === service_id)) {
    return res.status(400).json({ error: 'Услуга уже добавлена' });
  }

  db.case_services.push({ case_id, service_id, quantity: Math.max(1, Number(quantity) || 1) });
  saveDB(db);
  res.status(201).json({ success: true });
});

/**
 * DELETE /api/admin/case-services — отвязка услуги от дела.
 */
app.delete('/api/admin/case-services', auth, (req, res) => {
  const { case_id, service_id } = req.body;
  const db = loadDB();
  db.case_services = db.case_services.filter(
    cs => !(cs.case_id === case_id && cs.service_id === service_id)
  );
  saveDB(db);
  res.json({ success: true });
});

/* ══════════════════════════════════════════════════════════
   НОРМАТИВНЫЕ АКТЫ (справочник)
══════════════════════════════════════════════════════════ */

/**
 * GET /api/admin/normative-acts — список нормативных актов справочника.
 */
app.get('/api/admin/normative-acts', auth, (req, res) => {
  res.json({ acts: loadDB().normative_acts });
});

/**
 * POST /api/admin/normative-acts — добавление акта в справочник.
 * Тело: { name, type, date_adopted, link }
 */
app.post('/api/admin/normative-acts', auth, (req, res) => {
  const { name, type, date_adopted, link } = req.body;
  if (!name) return res.status(400).json({ error: 'Укажите название' });

  const db = loadDB();
  const a  = {
    id:           `ACT-${uid()}`,
    name,
    type:         type || 'Федеральный закон',
    date_adopted: date_adopted || '',
    link:         link || ''
  };

  db.normative_acts.push(a);
  saveDB(db);
  res.status(201).json({ success: true, act: a });
});

/**
 * DELETE /api/admin/normative-acts/:id — удаление акта из справочника.
 */
app.delete('/api/admin/normative-acts/:id', auth, (req, res) => {
  const db = loadDB();
  db.normative_acts = db.normative_acts.filter(a => a.id !== req.params.id);
  saveDB(db);
  res.json({ success: true });
});

/**
 * POST /api/admin/case-acts — привязка нормативного акта к делу.
 * Тело: { case_id, act_id, note }
 * note — пояснение: конкретная статья или норма, применяемая в деле
 */
app.post('/api/admin/case-acts', auth, (req, res) => {
  const { case_id, act_id, note } = req.body;
  if (!case_id || !act_id)
    return res.status(400).json({ error: 'case_id и act_id обязательны' });

  const db = loadDB();

  // Проверяем дублирование
  if (db.case_acts.find(ca => ca.case_id === case_id && ca.act_id === act_id)) {
    return res.status(400).json({ error: 'Акт уже добавлен' });
  }

  db.case_acts.push({ case_id, act_id, note: note || '' });
  saveDB(db);
  res.status(201).json({ success: true });
});

/**
 * DELETE /api/admin/case-acts — отвязка нормативного акта от дела.
 * Тело: { case_id, act_id }
 */
app.delete('/api/admin/case-acts', auth, (req, res) => {
  const { case_id, act_id } = req.body;
  const db = loadDB();

  db.case_acts = db.case_acts.filter(
    ca => !(ca.case_id === case_id && ca.act_id === act_id)
  );

  saveDB(db);
  res.json({ success: true });
});

/* ══════════════════════════════════════════════════════════
   SPA FALLBACK — Single Page Application
══════════════════════════════════════════════════════════ */

/**
 * Маршрут-перехватчик для всех URL, начинающихся с /admin.
 * Возвращает admin/index.html, который сам управляет навигацией на клиенте.
 * Это позволяет обновлять страницу /admin/... без ошибки 404.
 */
app.get('/admin*', (req, res) =>
  res.sendFile(path.join(__dirname, '../admin/index.html'))
);

/* ══════════════════════════════════════════════════════════
   ЗАПУСК СЕРВЕРА
══════════════════════════════════════════════════════════ */

/**
 * app.listen() — запускает HTTP-сервер на указанном порту.
 * Callback вызывается когда сервер готов принимать запросы.
 */
// Запускаем сервер только при прямом запуске файла, чтобы тесты могли
// поднять временный экземпляр приложения с изолированным хранилищем.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(`Admin panel: http://localhost:${PORT}/admin`);
  });
}

module.exports = app;
