const { Op } = require('sequelize');
const { Class, Turma, Serie, Teacher } = require('../models');
const { classScope } = require('./auth');
const { safeColor } = require('../utils/viewHelpers');

// Agrupa turmas por série, na ordem: séries por nome, "Sem série" por último.
function groupBySerie(classes) {
  const groups = new Map();
  for (const c of classes) {
    const serie = c.Turma && c.Turma.Serie;
    const key = serie ? serie.id : 'sem-serie';
    if (!groups.has(key)) {
      groups.set(key, {
        id: key,
        name: serie ? serie.name : 'Sem série',
        color: serie ? safeColor(serie.color) : null,
        classes: []
      });
    }
    groups.get(key).classes.push(c);
  }
  return [...groups.values()].sort((a, b) =>
    (a.id === 'sem-serie') - (b.id === 'sem-serie') || a.name.localeCompare(b.name, 'pt-BR', { numeric: true })
  );
}

// Carrega os dados do menu lateral (turmas ativas agrupadas por série e o
// total de arquivadas) para as páginas autenticadas. Só em GET: POSTs
// sempre redirecionam e não renderizam o menu.
async function loadNavigation(req, res, next) {
  res.locals.currentPath = req.path;
  res.locals.teacherName = req.session.teacherName;
  res.locals.role = req.session.role;
  if (req.method !== 'GET') return next();

  const scope = classScope(req);
  const [classes, archivedCount] = await Promise.all([
    Class.findAll({
      where: { ...scope, archivedAt: null },
      attributes: ['id', 'name', 'subject', 'teacherId'],
      include: [
        { model: Turma, attributes: ['id', 'name'], include: [{ model: Serie, attributes: ['id', 'name', 'color'] }] },
        { model: Teacher, attributes: ['name'] }
      ],
      order: [['name', 'ASC'], ['subject', 'ASC']]
    }),
    Class.count({ where: { ...scope, archivedAt: { [Op.ne]: null } } })
  ]);

  res.locals.navGroups = groupBySerie(classes);
  res.locals.archivedCount = archivedCount;
  next();
}

module.exports = { loadNavigation, groupBySerie };
