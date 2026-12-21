const { HttpError } = require('../utils/httpError');

const TITLES = {
  400: 'Requisição inválida',
  403: 'Acesso negado',
  404: 'Página não encontrada',
  409: 'Conflito ao salvar',
  500: 'Erro interno'
};

function wantsJson(req) {
  return req.xhr || (req.get('accept') || '').includes('application/json');
}

// 404 para qualquer rota que não exista.
function notFound(req, res, next) {
  next(new HttpError(404, 'A página que você procura não existe ou foi removida.'));
}

// Tratador central: todo erro lançado (ou rejeitado em função async — o
// Express 5 encaminha automaticamente) termina aqui.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  let message = err.expose ? err.message : 'Ocorreu um erro inesperado. Tente novamente em instantes.';

  // Duas gravações simultâneas do mesmo registro (ex.: clique duplo em "Salvar").
  if (err.name === 'SequelizeUniqueConstraintError') {
    status = 409;
    message = 'Esses dados acabaram de ser salvos por outra requisição. Recarregue a página e confira.';
  }

  if (status >= 500) {
    console.error(`[erro] ${req.method} ${req.originalUrl}:`, err);
  }

  if (res.headersSent) return next(err);
  res.status(status);

  if (wantsJson(req)) return res.json({ error: message });

  res.render('error', {
    status,
    title: TITLES[status] || 'Erro',
    message,
    teacherName: req.session && req.session.teacherName,
    role: req.session && req.session.role,
    backLink: req.session && req.session.teacherId ? '/dashboard' : '/login'
  });
}

module.exports = { notFound, errorHandler };
