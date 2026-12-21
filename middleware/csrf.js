const crypto = require('crypto');

// Proteção contra CSRF (Cross-Site Request Forgery) com token por sessão.
//
// Cada sessão recebe um token aleatório, exposto às views em `csrfToken`.
// O header.ejs publica o token numa <meta> e o footer.ejs o injeta como campo
// oculto `_csrf` em todo formulário POST; requisições fetch podem enviá-lo no
// cabeçalho `X-CSRF-Token`. Requisições que alteram dados sem o token correto
// são recusadas com 403.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function tokensMatch(expected, received) {
  if (typeof expected !== 'string' || typeof received !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (SAFE_METHODS.has(req.method)) return next();

  const received = (req.body && req.body._csrf) || req.get('x-csrf-token');
  if (tokensMatch(req.session.csrfToken, received)) return next();

  console.warn(`CSRF: token ausente ou inválido em ${req.method} ${req.originalUrl}`);
  return res.status(403).render('message', {
    ok: false,
    title: 'Sessão expirada',
    message: 'Por segurança, esta ação não pôde ser concluída. Recarregue a página e tente novamente.',
    link: req.session.teacherId ? '/dashboard' : '/login',
    linkText: 'Voltar'
  });
}

module.exports = { csrfProtection, tokensMatch };
