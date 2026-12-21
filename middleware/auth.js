const { Class } = require('../models');
const { HttpError } = require('../utils/httpError');

const isSecretaria = (req) => req.session.role === 'secretaria';

const requireAuth = (req, res, next) => {
  if (!req.session.teacherId) {
    return res.redirect('/login');
  }
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.session.teacherId) {
    return res.redirect('/login');
  }
  if (!roles.includes(req.session.role)) {
    throw new HttpError(403, 'Você não tem permissão para acessar esta página.');
  }
  next();
};

const classScope = (req) => (isSecretaria(req) ? {} : { teacherId: req.session.teacherId });

// Carrega a turma do parâmetro da rota, garantindo que o usuário tem acesso
// (professor: só as suas; secretaria: todas). Disponível em req.classInfo.
const requireClassAccess = (param = 'classId') => async (req, res, next) => {
  const classInfo = await Class.findOne({
    where: { id: req.params[param], ...classScope(req) }
  });
  if (!classInfo) throw new HttpError(404, 'Turma não encontrada.');
  req.classInfo = classInfo;
  next();
};

module.exports = { isSecretaria, requireAuth, requireRole, classScope, requireClassAccess };
