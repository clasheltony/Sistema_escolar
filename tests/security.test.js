const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const { csrfProtection, tokensMatch } = require('../middleware/csrf');
const { jsonForScript, safeColor } = require('../utils/viewHelpers');
const { todayISO, isValidDateOnly } = require('../utils/dates');

function fakeReqRes({ method = 'POST', session = {}, body = {}, headers = {} } = {}) {
  const req = {
    method,
    session,
    body,
    originalUrl: '/x',
    get: name => headers[name.toLowerCase()]
  };
  const res = {
    locals: {},
    statusCode: 200,
    rendered: null,
    status(code) { this.statusCode = code; return this; },
    render(view, data) { this.rendered = { view, data }; return this; }
  };
  return { req, res };
}

test('CSRF: GET gera um token e é liberado', () => {
  const { req, res } = fakeReqRes({ method: 'GET' });
  let called = false;
  csrfProtection(req, res, () => { called = true; });
  assert.ok(called);
  assert.match(req.session.csrfToken, /^[0-9a-f]{64}$/);
  assert.equal(res.locals.csrfToken, req.session.csrfToken);
});

test('CSRF: POST sem token é recusado com 403', () => {
  const { req, res } = fakeReqRes({ session: { csrfToken: 'a'.repeat(64) } });
  let error;
  csrfProtection(req, res, err => { error = err; });
  assert.ok(error, 'deveria encaminhar um erro');
  assert.equal(error.status, 403);
});

test('CSRF: POST com token no corpo ou no cabeçalho é aceito', () => {
  const token = 'b'.repeat(64);
  for (const opts of [{ body: { _csrf: token } }, { headers: { 'x-csrf-token': token } }]) {
    const { req, res } = fakeReqRes({ session: { csrfToken: token }, ...opts });
    let error = 'não chamado';
    csrfProtection(req, res, err => { error = err; });
    assert.equal(error, undefined);
  }
});

test('CSRF: tokens diferentes ou de tipos inválidos não conferem', () => {
  assert.equal(tokensMatch('abc', 'abd'), false);
  assert.equal(tokensMatch('abc', 'ab'), false);
  assert.equal(tokensMatch('abc', ['abc']), false);
  assert.equal(tokensMatch(undefined, undefined), false);
});

test('jsonForScript não permite fechar a tag <script>', () => {
  const out = jsonForScript('</script><script>alert(1)</script>');
  assert.ok(!out.includes('<'));
  assert.ok(!out.includes('>'));
  assert.equal(JSON.parse(out), '</script><script>alert(1)</script>');
});

test('safeColor aceita só #rrggbb', () => {
  assert.equal(safeColor('#0d6efd'), '#0d6efd');
  assert.equal(safeColor('red;background:url(x)'), null);
  assert.equal(safeColor(undefined), null);
});

test('todayISO usa o fuso de Brasília, não UTC', () => {
  // 22/03/2026 às 01:30 UTC ainda é 21/03 às 22:30 em Brasília.
  assert.equal(todayISO(new Date('2026-03-22T01:30:00Z')), '2026-03-21');
  assert.equal(todayISO(new Date('2026-03-22T12:00:00Z')), '2026-03-22');
});

test('isValidDateOnly rejeita datas inexistentes', () => {
  assert.ok(isValidDateOnly('2026-02-28'));
  assert.equal(isValidDateOnly('2026-02-30'), false);
  assert.equal(isValidDateOnly('28/02/2026'), false);
});

test('todos os templates EJS compilam', () => {
  const dir = path.join(__dirname, '..', 'views');
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.ejs'))) {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.doesNotThrow(() => ejs.compile(source, { filename: path.join(dir, file) }), file);
  }
});

test('nenhuma view monta JavaScript inline com dados interpolados nem usa JSON.stringify cru', () => {
  const dir = path.join(__dirname, '..', 'views');
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.ejs'))) {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.ok(!/onsubmit="[^"]*<%/.test(source), `${file}: onsubmit com interpolação`);
    assert.ok(!/<%-\s*JSON\.stringify/.test(source), `${file}: use jsonForScript`);
  }
});
