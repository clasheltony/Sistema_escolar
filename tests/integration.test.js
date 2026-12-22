// Testes de integração: sobem o app de verdade contra um Postgres LOCAL.
//
//   TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/escola_test npm test
//
// ATENÇÃO: o banco indicado é APAGADO (schema public recriado) a cada execução.
// Por segurança, só aceita hosts locais. Sem a variável, os testes são pulados.
const test = require('node:test');
const assert = require('node:assert/strict');

const TEST_URL = process.env.TEST_DATABASE_URL;
if (!TEST_URL) {
  test('integração (defina TEST_DATABASE_URL para rodar)', { skip: true }, () => {});
  return;
}
const host = new URL(TEST_URL).hostname;
if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
  throw new Error(`TEST_DATABASE_URL precisa apontar para um banco local (recebido: ${host}). O banco é apagado nos testes.`);
}

process.env.DATABASE_URL = TEST_URL;
process.env.DATABASE_SSL = 'false';
process.env.SESSION_SECRET = 'segredo-de-teste';

const { Client: PgClient } = require('pg');
const bcrypt = require('bcrypt');

// Cliente HTTP mínimo com cookies e token CSRF.
class Browser {
  constructor(base) {
    this.base = base;
    this.cookies = new Map();
    this.token = null;
  }

  _store(res) {
    for (const cookie of res.headers.getSetCookie()) {
      const pair = cookie.split(';')[0];
      const i = pair.indexOf('=');
      this.cookies.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }

  _cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async get(path, headers = {}) {
    const res = await fetch(this.base + path, { redirect: 'manual', headers: { cookie: this._cookieHeader(), ...headers } });
    this._store(res);
    res.body_ = await res.text();
    const match = res.body_.match(/name="csrf-token" content="([^"]*)"/);
    if (match && match[1]) this.token = match[1];
    return res;
  }

  async post(path, data = {}, { withToken = true } = {}) {
    if (withToken && !this.token) await this.get('/login');
    const body = new URLSearchParams({ ...(withToken ? { _csrf: this.token } : {}), ...data });
    const res = await fetch(this.base + path, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: this._cookieHeader(), 'content-type': 'application/x-www-form-urlencoded' },
      body
    });
    this._store(res);
    res.body_ = await res.text();
    return res;
  }

  async login(email, password) {
    await this.get('/login');
    const res = await this.post('/login', { email, password });
    this.token = null; // a sessão é regenerada no login: o token muda
    await this.get('/dashboard');
    return res;
  }
}

let server, base, models, sequelize, sessionPool, migrator;
const ids = {};

test.before(async () => {
  // Banco limpo + papéis do Supabase, para testar o RLS.
  const pg = new PgClient({ connectionString: TEST_URL });
  await pg.connect();
  await pg.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await pg.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  END $$;`);
  await pg.end();

  models = require('../models');
  sequelize = models.sequelize;
  const { createMigrator } = require('../db/migrator');
  migrator = createMigrator(sequelize);

  // 1) Só o esquema inicial, simulando o banco de produção antes desta versão.
  const [first] = await migrator.pending();
  await migrator.up({ to: first.name });

  const { Teacher, Class, Student, Attendance } = models;
  const hash = await bcrypt.hash('senha-a-123', 4);
  const teacherA = await Teacher.create({ name: 'Prof A', email: 'a@escola.test', password: hash });
  const teacherB = await Teacher.create({ name: 'Prof B', email: 'b@escola.test', password: await bcrypt.hash('senha-b-123', 4) });
  const classA = await Class.create({ name: '7A', subject: 'Matemática', teacherId: teacherA.id });
  const classB = await Class.create({ name: '8B', subject: 'História', teacherId: teacherB.id });
  const studentA = await Student.create({ name: 'Ana Aluna', classId: classA.id });
  const studentB = await Student.create({ name: 'Beto Aluno', classId: classB.id });
  Object.assign(ids, { teacherA: teacherA.id, classA: classA.id, classB: classB.id, studentA: studentA.id, studentB: studentB.id });

  // Chamada duplicada (como as 40 encontradas em produção) e tabela legada exposta.
  const dup = { date: '2026-02-26', lessonNumber: 1, status: 'Presente', studentId: studentA.id, classId: classA.id };
  await Attendance.create(dup);
  await Attendance.create(dup);
  await sequelize.query('CREATE TABLE "Teacher" (id int, password text); GRANT ALL ON "Teacher" TO anon;');

  // 2) Sobe o app: aplica as migrações restantes.
  const app = require('../app');
  sessionPool = app.sessionPool;
  server = await app.startServer(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (sequelize) await sequelize.close();
  if (sessionPool) await sessionPool.end();
});

// ---------------------------------------------------------------- migrações

test('migrações: removem a chamada duplicada e criam o índice único', async () => {
  const count = await models.Attendance.count({ where: { studentId: ids.studentA, date: '2026-02-26' } });
  assert.equal(count, 1);
  const [rows] = await sequelize.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'Attendances'`);
  assert.ok(rows.some(r => r.indexname === 'attendances_student_date_lesson_unique'));
});

test('migrações: ativam RLS e revogam a API pública, inclusive em tabelas legadas', async () => {
  for (const table of ['Teacher', 'Teachers', 'Students', 'session']) {
    const [[row]] = await sequelize.query(
      `SELECT relrowsecurity AS rls, has_table_privilege('anon', :t, 'SELECT') AS anon_select
         FROM pg_class WHERE oid = to_regclass(:t)`,
      { replacements: { t: `public."${table}"` } }
    );
    assert.equal(row.rls, true, `${table} sem RLS`);
    assert.equal(row.anon_select, false, `${table} ainda legível por anon`);
  }
});

test('migrações: são idempotentes (nada pendente, reexecutar não falha)', async () => {
  assert.equal((await migrator.pending()).length, 0);
  await migrator.up();
});

// ---------------------------------------------------------------- autenticação

test('login: senha errada → 401; POST sem token CSRF → 403; senha certa → painel', async () => {
  const browser = new Browser(base);
  await browser.get('/login');
  assert.equal((await browser.post('/login', { email: 'a@escola.test', password: 'errada' })).status, 401);
  assert.equal((await browser.post('/login', { email: 'a@escola.test', password: 'senha-a-123' }, { withToken: false })).status, 403);

  const res = await browser.login('a@escola.test', 'senha-a-123');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/dashboard');
  const dashboard = await browser.get('/dashboard');
  assert.equal(dashboard.status, 200);
  assert.match(dashboard.body_, /7A/);
  assert.doesNotMatch(dashboard.body_, /8B/, 'professor A não deve ver a turma do B');
});

test('rotas protegidas redirecionam para o login sem sessão', async () => {
  const res = await new Browser(base).get('/dashboard');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/login');
});

// ---------------------------------------------------------------- permissões

test('professor B não acessa nem altera a turma do professor A', async () => {
  const b = new Browser(base);
  await b.login('b@escola.test', 'senha-b-123');
  const classA = ids.classA;

  for (const path of [`/classes/${classA}`, `/classes/${classA}/activities`, `/report?classId=${classA}`,
    `/classes/${classA}/activities/attendance/data?date=2026-03-10`]) {
    assert.equal((await b.get(path)).status, 404, `GET ${path}`);
  }

  const studentsBefore = await models.Student.count({ where: { classId: classA } });
  const writes = [
    [`/classes/${classA}/students`, { name: 'Intruso' }],
    [`/classes/${classA}/students/${ids.studentA}/delete`, {}],
    [`/classes/${classA}/activities/attendance`, { date: '2026-03-10', lessonCount: '1', [`att_1_${ids.studentA}`]: 'Ausente' }],
    [`/classes/${classA}/activities/grade`, { activityName: 'Prova (AVI)', type: 'Nota', date: '2026-03-10', [`grade_${ids.studentA}`]: '0' }],
    [`/classes/${classA}/edit`, { turmaName: 'Hackeada' }],
    [`/classes/${classA}/delete`, {}]
  ];
  for (const [path, data] of writes) {
    assert.equal((await b.post(path, data)).status, 404, `POST ${path}`);
  }

  assert.equal(await models.Student.count({ where: { classId: classA } }), studentsBefore);
  assert.ok(await models.Class.findByPk(classA), 'a turma do A continua existindo');
  assert.equal(await models.Attendance.count({ where: { classId: classA, date: '2026-03-10' } }), 0);
  assert.equal(await models.Grade.count({ where: { classId: classA } }), 0);
});

test('chamada: ignora alunos de outra turma enviados no formulário', async () => {
  const a = new Browser(base);
  await a.login('a@escola.test', 'senha-a-123');
  const res = await a.post(`/classes/${ids.classA}/activities/attendance`, {
    date: '2026-03-10',
    lessonCount: '1',
    [`att_1_${ids.studentA}`]: 'Ausente',
    [`att_1_${ids.studentB}`]: 'Presente'
  });
  assert.equal(res.status, 302);
  const rows = await models.Attendance.findAll({ where: { date: '2026-03-10' } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].studentId, ids.studentA);
  assert.equal(rows[0].status, 'Ausente');
});

// ---------------------------------------------------------------- notas

test('notas: aceita vírgula, recusa valor fora de 0–10 sem apagar o anterior, edição individual', async () => {
  const a = new Browser(base);
  await a.login('a@escola.test', 'senha-a-123');
  const grade = value => ({ activityName: 'Prova (AVI)', type: 'Nota', date: '2026-03-12', [`grade_${ids.studentA}`]: value });
  const url = `/classes/${ids.classA}/activities/grade`;

  await a.post(url, grade('4,5'));
  let saved = await models.Grade.findOne({ where: { studentId: ids.studentA, date: '2026-03-12' } });
  assert.equal(Number(saved.value), 4.5);

  await a.post(url, grade('11'));
  saved = await models.Grade.findOne({ where: { studentId: ids.studentA, date: '2026-03-12' } });
  assert.equal(Number(saved.value), 4.5, 'nota inválida não pode apagar a anterior');

  const report = await a.get('/reports/recuperacao');
  assert.equal(report.status, 200);
  assert.match(report.body_, /Ana Aluna/, 'AVI 4,5 → aluno em recuperação');

  await a.post(`/classes/${ids.classA}/activities/grade/${saved.id}/edit`, { value: '7,25' });
  await saved.reload();
  assert.equal(Number(saved.value), 7.25);

  const reportAfter = await a.get('/reports/recuperacao');
  assert.doesNotMatch(reportAfter.body_, /Ana Aluna/, 'AVI 7,25 → saiu da recuperação');
});

// ---------------------------------------------------------------- erros

test('erros: rota inexistente → página 404; requisição JSON inválida → JSON 400', async () => {
  const a = new Browser(base);
  await a.login('a@escola.test', 'senha-a-123');
  const page = await a.get('/nao-existe');
  assert.equal(page.status, 404);
  assert.match(page.body_, /Página não encontrada/);

  const json = await a.get(`/classes/${ids.classA}/activities/attendance/data?date=ontem`, { accept: 'application/json' });
  assert.equal(json.status, 400);
  assert.deepEqual(JSON.parse(json.body_), { error: 'Informe uma data válida.' });
});

test('todas as páginas principais carregam para o dono da turma', async () => {
  const a = new Browser(base);
  await a.login('a@escola.test', 'senha-a-123');
  for (const path of ['/dashboard', `/classes/${ids.classA}`, `/classes/${ids.classA}/activities`,
    `/report?classId=${ids.classA}`, '/report?semester=1', '/reports/recuperacao?semester=2', '/settings']) {
    const res = await a.get(path);
    assert.equal(res.status, 200, `GET ${path}`);
  }
  const report = await a.get(`/report?classId=${ids.classA}`);
  assert.match(report.body_, /Ana Aluna/);
});

// ---------------------------------------------------------------- arquivar

test('arquivar: some do painel e do menu, aparece em Arquivadas e pode ser restaurada', async () => {
  const a = new Browser(base);
  await a.login('a@escola.test', 'senha-a-123');

  let dashboard = await a.get('/dashboard');
  assert.match(dashboard.body_, /href="\/classes\/[^"]+" class="stretched-link[^"]*">7A</);
  assert.match(dashboard.body_, /alunos/);

  const archive = await a.post(`/classes/${ids.classA}/archive`);
  assert.equal(archive.status, 302);
  assert.ok((await models.Class.findByPk(ids.classA)).archivedAt);

  dashboard = await a.get('/dashboard');
  assert.doesNotMatch(dashboard.body_, /class="stretched-link[^"]*">7A</, 'arquivada não aparece no painel');
  assert.doesNotMatch(dashboard.body_, /sidebar-class[^"]*" href="\/classes\//, 'nem no menu lateral');

  const archived = await a.get('/arquivadas');
  assert.equal(archived.status, 200);
  assert.match(archived.body_, /7A/);

  // A turma arquivada continua acessível (consulta e relatório).
  assert.equal((await a.get(`/classes/${ids.classA}`)).status, 200);
  assert.match((await a.get(`/report?classId=${ids.classA}`)).body_, /optgroup label="Arquivadas"/);

  await a.post(`/classes/${ids.classA}/unarchive`);
  assert.equal((await models.Class.findByPk(ids.classA)).archivedAt, null);
  assert.match((await a.get('/dashboard')).body_, /class="stretched-link[^"]*">7A</);
});

test('arquivar: professor B não arquiva a turma do A', async () => {
  const b = new Browser(base);
  await b.login('b@escola.test', 'senha-b-123');
  assert.equal((await b.post(`/classes/${ids.classA}/archive`)).status, 404);
  assert.equal((await models.Class.findByPk(ids.classA)).archivedAt, null);
});
