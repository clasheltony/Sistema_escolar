const { Student, Attendance, Grade, Class, sequelize } = require('../models');
const { HttpError } = require('../utils/httpError');
const { classScope } = require('../middleware/auth');

exports.addStudent = async (req, res) => {
  const { classId } = req.params;
  const { name, enrollment } = req.body;
  await Student.create({ name, enrollment, classId });
  res.redirect(`/classes/${classId}`);
};

exports.deleteStudent = async (req, res) => {
  const { classId, studentId } = req.params;
  await Student.destroy({ where: { id: studentId, classId } });
  res.redirect(`/classes/${classId}`);
};

exports.updateStudent = async (req, res) => {
  const { classId, studentId } = req.params;
  const { name, enrollment, active } = req.body;
  const isActive = active === 'on' || active === true || active === 'true';
  await Student.update({ name, enrollment, active: isActive }, { where: { id: studentId, classId } });
  res.redirect(`/classes/${classId}`);
};

exports.transferStudent = async (req, res) => {
  const { classId, studentId } = req.params;
  const { targetClassId } = req.body;

  if (!targetClassId || targetClassId === classId) {
    return res.redirect(`/classes/${classId}`);
  }

  const targetClass = await Class.findOne({
    where: { id: targetClassId, ...classScope(req) }
  });
  if (!targetClass) {
    throw new HttpError(404, 'Turma de destino não encontrada');
  }

  const student = await Student.findOne({ where: { id: studentId, classId } });
  if (!student) {
    throw new HttpError(404, 'Aluno não encontrado');
  }

  await sequelize.transaction(async (t) => {
    await Student.update({ classId: targetClassId }, { where: { id: studentId }, transaction: t });
    await Attendance.update({ classId: targetClassId }, { where: { studentId }, transaction: t });
    await Grade.update({ classId: targetClassId }, { where: { studentId }, transaction: t });
  });

  res.redirect(`/classes/${classId}`);
};
