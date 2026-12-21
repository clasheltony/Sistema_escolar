const { Class, Student, Teacher, Turma, Serie, Attendance, Grade } = require('../models');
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
  const teachers = isSecretaria
    ? await Teacher.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC']] })
    : [];
  const series = await Serie.findAll({ where: scope, order: [['name', 'ASC']] });
  const turmas = await Turma.findAll({
    where: scope,
    include: [{ model: Serie, attributes: ['id', 'name', 'color'] }],
    order: [['name', 'ASC']]
  });
  const classes = await Class.findAll({
    where: scope,
    include: [
      { model: Teacher, attributes: ['name'] },
      { model: Turma, attributes: ['id', 'name', 'serieId'] }
    ],
    order: [['name', 'ASC']]
  });

  res.render('dashboard', {
    teacherName: req.session.teacherName,
    role: req.session.role,
    classes,
    teachers,
    series,
    turmas,
    subjects: SUBJECTS,
    basesTecnicas: BASES_TECNICAS,
    isSecretaria
  });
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
  res.redirect('/dashboard');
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
    where: { id: { [Op.ne]: id }, ...classScope(req) },
    order: [['name', 'ASC']]
  });

  res.render('class_details', { classInfo, students, otherClasses, teacherName: req.session.teacherName, role: req.session.role });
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
