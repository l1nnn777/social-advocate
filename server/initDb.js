/**
 * ============================================================
 * initDb.js — Инициализация базы данных начальными данными
 * ============================================================
 * Запускается один раз командой: node server/initDb.js
 * Создаёт файл db/data.json с демонстрационными записями:
 *   — 2 юриста с аккаунтами для входа в систему
 *   — 3 клиента
 *   — 3 обращения в разных статусах
 *   — 2 дела с привязанными услугами и актами
 *   — справочник из 7 услуг со среднерыночными ценами
 *   — справочник из 5 нормативных актов
 *   — 1 администратор
 *
 * ВНИМАНИЕ: повторный запуск полностью перезапишет базу данных!
 * ============================================================
 */

// fs — для работы с файловой системой (запись файла)
const fs = require('fs');

// path — для построения пути к файлу базы данных
const path = require('path');

// bcryptjs — библиотека для хеширования паролей.
// Пароли никогда не хранятся в открытом виде — только хеш.
// При входе bcrypt сравнивает введённый пароль с хешем
const bcrypt = require('bcryptjs');

// Путь к файлу базы данных — тот же что в db.js
const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '../db/data.json');

/**
 * init() — асинхронная функция инициализации.
 * Async нужен потому что bcrypt.hash() — асинхронная операция:
 * хеширование пароля намеренно медленное для защиты от перебора
 */
async function init() {

  // ── Хеширование паролей ──────────────────────────────────
  // bcrypt.hash(пароль, saltRounds) — создаёт безопасный хеш.
  // saltRounds = 10 — количество раундов хеширования (стандартное
  // значение; чем больше, тем медленнее и безопаснее).
  // Одни и те же пароли дают разные хеши благодаря случайной «соли»
  const production = process.env.NODE_ENV === 'production';
  const adminPassword = process.env.INIT_ADMIN_PASSWORD || (production ? '' : 'admin123');
  if (production && (!adminPassword || Buffer.byteLength(adminPassword) < 16 || Buffer.byteLength(adminPassword) > 72)) {
    throw new Error('INIT_ADMIN_PASSWORD must be between 16 and 72 bytes');
  }
  if (production && fs.existsSync(DB_PATH)) throw new Error('Refusing to overwrite existing database');
  const randomPassword = () => require('crypto').randomBytes(32).toString('hex');
  const adminHash   = await bcrypt.hash(adminPassword, 10);
  const lawyer1Password = process.env.INIT_LAWYER1_PASSWORD || (production ? randomPassword() : 'lawyer123');
  const lawyer2Password = process.env.INIT_LAWYER2_PASSWORD || (production ? randomPassword() : 'lawyer456');
  const lawyer1Hash = await bcrypt.hash(lawyer1Password, 10);
  const lawyer2Hash = await bcrypt.hash(lawyer2Password, 10);

  // ── Объект с начальными данными ──────────────────────────
  // Полностью соответствует схеме ER-диаграммы
  const data = {

    /* ══════════════════════════════════════════════════════
       ЮРИСТЫ (lawyers)
       Хранят как профильные данные (bio, фото, практика),
       так и данные аккаунта (login, password_hash, role)
    ══════════════════════════════════════════════════════ */
    lawyers: [
      {
        id: 'LAW-001',                       // Уникальный идентификатор юриста
        fio: 'Кузнецов Дмитрий Алексеевич', // Полное имя
        specialization: 'Гражданское право, Трудовые споры', // Области практики

        // Контактная информация
        phone: '+7 (495) 100-20-30',
        email: 'kuznetsov@legalaid.ru',

        photo: null, // Путь к фото (null = заглушка, заполняется при загрузке)

        // Профильные данные — отображаются в карточке юриста
        bio: 'Опытный юрист в сфере гражданского и трудового права. Специализируется на защите прав работников при незаконном увольнении и трудовых спорах.',
        education: 'Московский государственный юридический университет им. О.Е. Кутафина (МГЮА), 2008 г. Специальность: Юриспруденция',
        experience_years: 16,              // Стаж в годах
        court_practice: 'Более 200 судебных дел в судах общей юрисдикции. Представительство в арбитражных судах. Участие в апелляционных инстанциях.',
        work_practice: 'Юридическая консультация «Право и Защита» (2008–2015), Адвокатское бюро «Кузнецов и партнёры» (2015–н.в.)',
        won_cases: 178,                    // Выигранных дел (для статистики)
        total_cases: 215,                  // Всего дел в карьере

        created_at: new Date().toISOString(), // Дата создания записи в ISO-формате

        // Данные аккаунта для входа в систему
        login: 'kuznetsov',                // Логин для входа в админ-панель
        password_hash: lawyer1Hash,        // Хеш пароля (не сам пароль!)
        role: 'lawyer',                    // Роль: 'lawyer' или 'admin'
        is_active: true                    // false = аккаунт заблокирован
      },
      {
        id: 'LAW-002',
        fio: 'Соколова Анна Петровна',
        specialization: 'Семейное право, Жилищные споры',
        phone: '+7 (495) 200-30-40',
        email: 'sokolova@legalaid.ru',
        photo: null,
        bio: 'Специалист по семейным делам и жилищным спорам. Помогает клиентам в вопросах раздела имущества, алиментных обязательств и защиты жилищных прав.',
        education: 'Санкт-Петербургский государственный университет, юридический факультет, 2012 г.',
        experience_years: 12,
        court_practice: 'Свыше 150 дел по семейным и жилищным спорам. Опыт работы с органами опеки и попечительства.',
        work_practice: 'Нотариальная контора (2012–2016), Юридический центр «СПб-Право» (2016–2020), Социальный Адвокат (2020–н.в.)',
        won_cases: 134,
        total_cases: 158,
        created_at: new Date().toISOString(),
        login: 'sokolova',
        password_hash: lawyer2Hash,
        role: 'lawyer',
        is_active: true
      }
    ],

    /* ══════════════════════════════════════════════════════
       КЛИЕНТЫ (clients)
       Создаются автоматически при первом обращении с сайта.
       864e5 = 86400000 мс = 1 сутки (для демо-дат в прошлом)
    ══════════════════════════════════════════════════════ */
    clients: [
      {
        id: 'CLI-001',
        fio: 'Иванова Мария Сергеевна',
        phone: '+79991234567',          // Телефон в формате без спецсимволов
        email: 'ivanova@example.com',
        address: 'г. Москва, ул. Ленина, д. 5, кв. 12',
        // Date.now() - 864e5 * 10 = текущий момент минус 10 суток
        created_at: new Date(Date.now() - 864e5 * 10).toISOString()
      },
      {
        id: 'CLI-002',
        fio: 'Петров Александр Николаевич',
        phone: '+79124567890',
        email: 'petrov@example.com',
        address: 'г. Санкт-Петербург, пр. Невский, д. 88',
        created_at: new Date(Date.now() - 864e5 * 7).toISOString() // 7 дней назад
      },
      {
        id: 'CLI-003',
        fio: 'Смирнова Ольга Владимировна',
        phone: '+79037890123',
        email: 'smirnova@example.com',
        address: 'г. Казань, ул. Баумана, д. 3',
        created_at: new Date(Date.now() - 864e5 * 20).toISOString() // 20 дней назад
      }
    ],

    /* ══════════════════════════════════════════════════════
       ОБРАЩЕНИЯ (requests)
       Входящие заявки от клиентов. Статусы:
         'new'         — новое, ещё не взято в работу
         'in_progress' — юрист работает над делом
         'closed'      — дело завершено, ответ дан
    ══════════════════════════════════════════════════════ */
    requests: [
      {
        id: 'REQ-001',
        number: 1,                         // Порядковый номер (отображается клиенту)
        client_id: 'CLI-001',              // Ссылка на клиента (внешний ключ)

        // Дублируем данные клиента для быстрого отображения без JOIN
        client_name: 'Иванова Мария Сергеевна',
        client_phone: '+79991234567',
        client_email: 'ivanova@example.com',
        client_address: 'г. Москва, ул. Ленина, д. 5, кв. 12',

        tema: 'Семейное право',            // Категория проблемы
        description: 'Вопрос о разделе имущества при разводе. Муж отказывается добровольно делить квартиру и автомобиль.',
        status: 'new',                     // Статус: новое обращение
        created_at: new Date(Date.now() - 864e5 * 2).toISOString(),  // Создано 2 дня назад
        updated_at: new Date(Date.now() - 864e5 * 2).toISOString(),  // Обновлено тогда же
        response: null,                    // null = ответ ещё не дан
        lawyer_id: null                    // null = юрист ещё не назначен
      },
      {
        id: 'REQ-002',
        number: 2,
        client_id: 'CLI-002',
        client_name: 'Петров Александр Николаевич',
        client_phone: '+79124567890',
        client_email: 'petrov@example.com',
        client_address: 'г. Санкт-Петербург, пр. Невский, д. 88',
        tema: 'Трудовые споры',
        description: 'Незаконное увольнение. Работодатель уволил без предупреждения и не выплатил расчёт.',
        status: 'in_progress',             // Статус: в работе
        created_at: new Date(Date.now() - 864e5 * 5).toISOString(),
        updated_at: new Date(Date.now() - 864e5).toISOString(),      // Обновлено вчера
        response: 'Дело принято в работу. Согласно ст. 81 ТК РФ подготовим досудебную претензию.',
        lawyer_id: 'LAW-001'               // Назначен Кузнецов Д.А.
      },
      {
        id: 'REQ-003',
        number: 3,
        client_id: 'CLI-003',
        client_name: 'Смирнова Ольга Владимировна',
        client_phone: '+79037890123',
        client_email: 'smirnova@example.com',
        client_address: 'г. Казань, ул. Баумана, д. 3',
        tema: 'Страховые споры',
        description: 'Отказ страховой компании в выплате по ДТП. Прошло 3 месяца, деньги не перечислили.',
        status: 'closed',                  // Статус: завершено
        created_at: new Date(Date.now() - 864e5 * 15).toISOString(),
        updated_at: new Date(Date.now() - 864e5 * 3).toISOString(),
        response: 'Дело закрыто. Страховая компания выплатила компенсацию после досудебной претензии.',
        lawyer_id: 'LAW-002'               // Вела Соколова А.П.
      }
    ],

    /* ══════════════════════════════════════════════════════
       ДЕЛА (cases)
       Дело создаётся юристом на основе обращения и содержит
       полную информацию о ходе работы: документы, услуги, акты.
       Статусы: 'active' — в работе, 'closed' — завершено
    ══════════════════════════════════════════════════════ */
    cases: [
      {
        id: 'CASE-001',
        request_id: 'REQ-002',            // Ссылка на исходное обращение
        lawyer_id: 'LAW-001',             // Ответственный юрист
        date_start: new Date(Date.now() - 864e5 * 4).toISOString(), // Дата открытия дела
        status: 'active',
        result: null,                     // null = дело ещё не закрыто
        created_at: new Date(Date.now() - 864e5 * 4).toISOString(),
        updated_at: new Date(Date.now() - 864e5).toISOString()
      },
      {
        id: 'CASE-002',
        request_id: 'REQ-003',
        lawyer_id: 'LAW-002',
        date_start: new Date(Date.now() - 864e5 * 14).toISOString(),
        status: 'closed',
        result: 'Страховая выплата получена. Досудебная претензия удовлетворена.',
        created_at: new Date(Date.now() - 864e5 * 14).toISOString(),
        updated_at: new Date(Date.now() - 864e5 * 3).toISOString()
      }
    ],

    /* ══════════════════════════════════════════════════════
       ДОКУМЕНТЫ (documents)
       Файлы, прикреплённые к делу (трудовые договоры, претензии и т.д.)
       filename — имя на диске в папке /uploads/
       originalname — оригинальное имя файла от пользователя
    ══════════════════════════════════════════════════════ */
    documents: [
      {
        id: 'DOC-001',
        case_id: 'CASE-001',             // К какому делу относится
        name: 'Трудовой договор',        // Человекочитаемое название
        type: 'Договор',                 // Тип документа (из списка)
        date_created: new Date(Date.now() - 864e5 * 3).toISOString(),
        filename: null,                  // null = файл ещё не загружен (только запись)
        originalname: null,
        mimetype: null,                  // MIME-тип: 'application/pdf', 'image/jpeg' и т.д.
        size: null                       // Размер в байтах
      }
    ],

    /* ══════════════════════════════════════════════════════
       УСЛУГИ (services)
       Справочник юридических услуг с рыночными ценами.
       Цены служат для расчёта предварительной стоимости —
       фактически помощь оказывается бесплатно.
       price  — средняя рыночная стоимость в рублях
       unit   — единица измерения (за документ, за заседание и т.д.)
    ══════════════════════════════════════════════════════ */
    services: [
      { id: 'SRV-001', name: 'Первичная консультация',          description: 'Устная юридическая консультация по вопросу',               price: 3500,  unit: 'за консультацию' },
      { id: 'SRV-002', name: 'Составление искового заявления',  description: 'Подготовка искового заявления в суд общей юрисдикции',     price: 8000,  unit: 'за документ' },
      { id: 'SRV-003', name: 'Досудебная претензия',            description: 'Составление и отправка претензии в адрес ответчика',       price: 5000,  unit: 'за документ' },
      { id: 'SRV-004', name: 'Представительство в суде',        description: 'Участие юриста в одном судебном заседании',                price: 15000, unit: 'за заседание' },
      { id: 'SRV-005', name: 'Апелляционная жалоба',            description: 'Подготовка жалобы на решение суда первой инстанции',       price: 10000, unit: 'за документ' },
      { id: 'SRV-006', name: 'Юридическое заключение',          description: 'Письменное правовое заключение по ситуации клиента',       price: 6000,  unit: 'за заключение' },
      { id: 'SRV-007', name: 'Переговоры с оппонентом',         description: 'Ведение переговоров от имени клиента',                     price: 7500,  unit: 'за час' }
    ],

    /* ══════════════════════════════════════════════════════
       НОРМАТИВНЫЕ АКТЫ (normative_acts)
       Справочник законов и кодексов, применяемых в делах.
       link — ссылка на полный текст на consultant.ru
    ══════════════════════════════════════════════════════ */
    normative_acts: [
      { id: 'ACT-001', name: 'Трудовой кодекс РФ',                          type: 'Кодекс',            date_adopted: '2001-12-30', link: 'https://www.consultant.ru/document/cons_doc_LAW_34683/' },
      { id: 'ACT-002', name: 'Гражданский кодекс РФ (ч. 1)',                type: 'Кодекс',            date_adopted: '1994-11-30', link: 'https://www.consultant.ru/document/cons_doc_LAW_5142/' },
      { id: 'ACT-003', name: 'ФЗ № 324 «О бесплатной юридической помощи»',  type: 'Федеральный закон', date_adopted: '2011-11-21', link: 'https://www.consultant.ru/document/cons_doc_LAW_121887/' },
      { id: 'ACT-004', name: 'Семейный кодекс РФ',                          type: 'Кодекс',            date_adopted: '1995-12-29', link: 'https://www.consultant.ru/document/cons_doc_LAW_8982/' },
      { id: 'ACT-005', name: 'ФЗ № 40 «Об ОСАГО»',                         type: 'Федеральный закон', date_adopted: '2002-04-25', link: 'https://www.consultant.ru/document/cons_doc_LAW_36528/' }
    ],

    /* ══════════════════════════════════════════════════════
       СВЯЗУЮЩИЕ ТАБЛИЦЫ (M:N)

       case_services — какие услуги оказываются в рамках дела.
       quantity — количество (например, 3 судебных заседания)

       case_acts — какие нормативные акты применяются в деле.
       note — пояснение: конкретная статья или норма
    ══════════════════════════════════════════════════════ */
    case_services: [
      { case_id: 'CASE-001', service_id: 'SRV-001', quantity: 1 }, // Консультация по делу 1
      { case_id: 'CASE-001', service_id: 'SRV-003', quantity: 1 }, // Претензия по делу 1
      { case_id: 'CASE-002', service_id: 'SRV-001', quantity: 2 }, // Две консультации по делу 2
      { case_id: 'CASE-002', service_id: 'SRV-003', quantity: 1 }  // Претензия по делу 2
    ],

    case_acts: [
      { case_id: 'CASE-001', act_id: 'ACT-001', note: 'Ст. 81 ТК РФ — основания расторжения трудового договора' },
      { case_id: 'CASE-002', act_id: 'ACT-005', note: 'Ст. 12 ФЗ об ОСАГО — сроки страховых выплат' }
    ],

    /* ══════════════════════════════════════════════════════
       АДМИНИСТРАТОРЫ (admins)
       Отдельная таблица от юристов — администратор имеет
       полный доступ: создание юристов, удаление записей и т.д.
    ══════════════════════════════════════════════════════ */
    admins: [
      {
        id: 'ADM-001',
        login: 'admin',
        password_hash: adminHash,         // Захешированный пароль 'admin123'
        name: 'Главный администратор',
        role: 'admin'
      }
    ]
  };

  // ── Запись данных в файл ─────────────────────────────────
  // Создаём папку db/ если её нет
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

  // Записываем сформированный объект как JSON с отступами
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));

  // Выводим в консоль учётные данные для первого входа
  console.log('Database initialized');
  if (!production) {
    console.log('Admin:   admin / admin123');
    console.log('Lawyer1: kuznetsov / lawyer123');
    console.log('Lawyer2: sokolova / lawyer456');
  }
}

// Запускаем функцию инициализации.
// .catch(console.error) — если async-функция выбросит ошибку,
// выводим её в консоль вместо необработанного исключения
init().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
