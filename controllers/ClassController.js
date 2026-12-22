const { Class, Student, Teacher, Turma, Serie, Attendance, Grade, sequelize } = require('../models');
const { getClassStats, summarize, MIN_ATTENDANCE_RATE } = require('../services/classStats');
const { groupBySerie } = require('../middleware/navigation');
const { HttpError } = require('../utils/httpError');
const { Op } = require('sequelize');
const { classScope } = require('../middleware/auth');
const { COLOR_RE } = require('../utils/viewHelpers');

// A série vinculada a uma turma precisa pertencer ao mesmo professor.
async function resolveSerieId(serieId, teacherId) {
  if (!serieId) return null;
  const serie = await Serie.findOne({ where: { id: serieId, teacherId } });
  return serie ? serie.id : undefined; // undefined = série inválida
}

function flashAndBack(req, res, text) {
  req.session.flash = { type: 'danger', text };
  return res.redirect('/dashboard');
}

const SUBJECTS = [
  'Português', 'Matemática', 'Química', 'Física', 'História',
  'Geografia', 'Biologia', 'Educação Física', 'Inglês', 'Espanhol',
  'Produção Textual'
];
const BASES_TECNICAS = ['Análises Clínicas', 'Informática'];

exports.getDashboard = async (req, res) => {
  const isSecretaria = req.session.role === 'secretaria';
  const scope = classScope(req);
  const [teachers, series, turmas, classes] = await Promise.all([
    isSecretaria ? Teacher.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC']] }) : [],
    Serie.findAll({ where: scope, order: [['name', 'ASC']] }),
    Turma.findAll({
      where: scope,
      include: [{ model: Serie, attributes: ['id', 'name', 'color'] }],
      order: [['name', 'ASC']]
    }),
    Class.findAll({
      where: { ...scope, archivedAt: null },
      include: [
        { model: Teacher, attributes: ['name'] },
        { model: Turma, attributes: ['id', 'name', 'serieId'], include: [{ model: Serie, attributes: ['id', 'name', 'color'] }] }
      ],
      order: [['name', 'ASC'], ['subject', 'ASC']]
    })
  ]);

  const stats = await getClassStats(sequelize, classes.map(c => c.id));

  res.render('dashboard', {
    pageTitle: 'Minhas turmas',
    groups: groupBySerie(classes),
    stats,
    summary: summarize(stats),
    minAttendanceRate: MIN_ATTENDANCE_RATE,
    classes,
    teachers,
    series,
    turmas,
    subjects: SUBJECTS,
    basesTecnicas: BASES_TECNICAS,
    isSecretaria
  });
};

// Lista as turmas arquivadas (com opção de restaurar ou excluir).
exports.getArchived = async (req, res) => {
  const classes = await Class.findAll({
    where: { ...classScope(req), archivedAt: { [Op.ne]: null } },
    include: [
      { model: Teacher, attributes: ['name'] },
      { model: Turma, attributes: ['id', 'name'], include: [{ model: Serie, attributes: ['id', 'name', 'color'] }] }
    ],
    order: [['archivedAt', 'DESC'], ['name', 'ASC']]
  });
  const studentCounts = await Student.count({
    where: { classId: classes.map(c => c.id) },
    group: ['classId']
  });
  const studentsByClass = new Map(studentCounts.map(row => [row.classId, Number(row.count)]));

  res.render('archived', {
    pageTitle: 'Turmas arquivadas',
    classes,
    studentsByClass,
    isSecretaria: req.session.role === 'secretaria'
  });
};

// Para onde voltar depois de arquivar/restaurar (só caminhos internos).
function safeReturnTo(value, fallback) {
  return typeof value === 'string' && /^\/(?!\/)/.test(value) ? value : fallback;
}

exports.archiveClass = async (req, res) => {
  await req.classInfo.update({ archivedAt: new Date() });
  const label = [req.classInfo.name, req.classInfo.subject].filter(Boolean).join(' – ');
  req.session.flash = { type: 'success', text: `${label} foi arquivada. Você pode restaurá-la em "Arquivadas".` };
  res.redirect(safeReturnTo(req.body.returnTo, '/dashboard'));
};

exports.unarchiveClass = async (req, res) => {
  await req.classInfo.update({ archivedAt: null });
  const label = [req.classInfo.name, req.classInfo.subject].filter(Boolean).join(' – ');
  req.session.flash = { type: 'success', text: `${label} foi restaurada e voltou para o painel.` };
  res.redirect(safeReturnTo(req.body.returnTo, '/arquivadas'));
};

exports.createClass = async (req, res) => {
  const { turmaName, subject, baseTecnica } = req.body;
  const teacherId = req.session.role === 'secretaria' ? (req.body.teacherId || null) : req.session.teacherId;
  // A turma pertence ao professor dono da turma-com-disciplina.
  const [turma] = await Turma.findOrCreate({
    where: { name: turmaName, teacherId },
    defaults: { name: turmaName, teacherId }
  });
  await Class.create({ name: turma.name, turmaId: turma.id, subject, baseTecnica: baseTecnica || null, teacherId });
  res.redirect('/dashboard');
};

exports.deleteClass = async (req, res) => {
  const { id } = req.params;
  await Grade.destroy({ where: { classId: id } });
  await Attendance.destroy({ where: { classId: id } });
  await Student.destroy({ where: { classId: id } });
  await Class.destroy({ where: { id } });
  const label = [req.classInfo.name, req.classInfo.subject].filter(Boolean).join(' – ');
  req.session.flash = { type: 'success', text: `${label} foi excluída.` };
  res.redirect(safeReturnTo(req.body.returnTo, '/dashboard'));
};

exports.updateClass = async (req, res) => {
  const { id } = req.params;
  const { turmaName, subject, baseTecnica } = req.body;
  const where = req.session.role === 'secretaria' ? { id } : { id, teacherId: req.session.teacherId };
  const updateData = { subject: subject || null, baseTecnica: baseTecnica || null };
  const classe = await Class.findOne({ where });
  if (!classe) throw new HttpError(404, 'Turma não encontrada');
  if (turmaName) {
    const [turma] = await Turma.findOrCreate({
      where: { name: turmaName, teacherId: classe.teacherId },
      defaults: { name: turmaName, teacherId: classe.teacherId }
    });
    updateData.name = turma.name;
    updateData.turmaId = turma.id;
  }
  await Class.update(updateData, { where });
  res.redirect('/dashboard');
};

exports.duplicateClass = async (req, res) => {
  const { id } = req.params;
  const { turmaId, subject, baseTecnica } = req.body;
  const teacherId = req.session.role === 'secretaria' ? (req.body.teacherId || null) : req.session.teacherId;
  const where = req.session.role === 'secretaria' ? { id } : { id, teacherId: req.session.teacherId };

  const originalClass = await Class.findOne({ where });
  if (!originalClass) throw new HttpError(404, 'Turma não encontrada');

  // A turma de destino precisa pertencer ao mesmo professor.
  const turma = await Turma.findOne({ where: { id: turmaId, teacherId } });
  if (!turma) throw new HttpError(400, 'Turma não encontrada');

  const newClass = await Class.create({
    name: turma.name,
    turmaId,
    subject,
    baseTecnica: baseTecnica || null,
    teacherId
  });

  const students = await Student.findAll({ where: { classId: id } });
  for (const student of students) {
    await Student.create({
      name: student.name,
      enrollment: student.enrollment,
      classId: newClass.id
    });
  }

  res.redirect('/dashboard');
};

exports.getClassDetails = async (req, res) => {
  const { id } = req.params;
  const classInfo = await Class.findByPk(id, {
    include: [
      { model: Teacher, attributes: ['name'] },
      { model: Turma, attributes: ['name'] }
    ]
  });
  if (!classInfo) throw new HttpError(404, 'Turma não encontrada');

  const students = await Student.findAll({
    where: { classId: id },
    order: [['active', 'DESC'], ['name', 'ASC']]
  });

  const otherClasses = await Class.findAll({
    where: { id: { [Op.ne]: id }, archivedAt: null, ...classScope(req) },
    order: [['name', 'ASC'], ['subject', 'ASC']]
  });

  const pageTitle = [classInfo.name, classInfo.subject].filter(Boolean).join(' – ');
  res.render('class_details', { pageTitle, classInfo, students, otherClasses });
};

exports.createTurma = async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return flashAndBack(req, res, 'Informe o nome da turma.');
  const serieId = await resolveSerieId(req.body.serieId, req.session.teacherId);
  if (serieId === undefined) return flashAndBack(req, res, 'Série inválida.');
  await Turma.create({ name, serieId, teacherId: req.session.teacherId });
  res.redirect('/dashboard');
};

exports.updateTurma = async (req, res) => {
  const { id } = req.params;
  const name = String(req.body.name || '').trim();
  if (!name) return flashAndBack(req, res, 'Informe o nome da turma.');
  const turma = await Turma.findOne({ where: { id, ...classScope(req) } });
  if (!turma) throw new HttpError(404, 'Turma não encontrada');
  const serieId = await resolveSerieId(req.body.serieId, turma.teacherId);
  if (serieId === undefined) return flashAndBack(req, res, 'Série inválida.');
  await turma.update({ name, serieId });
  res.redirect('/dashboard');
};

exports.deleteTurma = async (req, res) => {
  const { id } = req.params;
  const scope = classScope(req);
  const turma = await Turma.findOne({ where: { id, ...scope } });
  if (!turma) throw new HttpError(404, 'Turma não encontrada');
  await Class.update({ turmaId: null }, { where: { turmaId: id, ...scope } });
  await Turma.destroy({ where: { id, ...scope } });
  res.redirect('/dashboard');
};

exports.createSerie = async (req, res) => {
  const name = String(req.body.name || '').trim();
  if (!name) return flashAndBack(req, res, 'Informe o nome da série.');
  const color = COLOR_RE.test(req.body.color || '') ? req.body.color : null;
  await Serie.create({ name, color, teacherId: req.session.teacherId });
  res.redirect('/dashboard');
};

exports.deleteSerie = async (req, res) => {
  const { id } = req.params;
  const scope = classScope(req);
  const serie = await Serie.findOne({ where: { id, ...scope } });
  if (!serie) throw new HttpError(404, 'Série não encontrada');
  const turmaCount = await Turma.count({ where: { serieId: id, ...scope } });
  if (turmaCount > 0) {
    return flashAndBack(req, res, 'Não é possível excluir: existem turmas vinculadas a esta série.');
  }
  await Serie.destroy({ where: { id, ...scope } });
  res.redirect('/dashboard');
};
