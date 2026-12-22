const { Op } = require('sequelize');
const { HttpError } = require('../utils/httpError');
const { Class, Student, Attendance, Grade, Bimester, Teacher } = require('../models');
const { classScope } = require('../middleware/auth');
const { calculateBimesterDataByStudent } = require('../services/reportMetrics');
const { needsRecuperacao, studentStatus } = require('../services/gradeRules');
const { buildDateFilter, dedupeBimesters, ensureBimestersForTeacher, getBimesterByNumber } = require('../services/bimesters');

async function calcBimesterDataBatch(studentIds, dateFilter = {}) {
  if (!studentIds.length) return new Map();

  const where = { studentId: { [Op.in]: studentIds }, ...dateFilter };
  const [attendances, grades] = await Promise.all([
    Attendance.findAll({ where }),
    Grade.findAll({ where })
  ]);

  return calculateBimesterDataByStudent(studentIds, attendances, grades);
}

exports.getReport = async (req, res) => {
  const isSecretaria = req.session.role === 'secretaria';

  // Ativas primeiro (a primeira é a padrão); arquivadas no fim da lista.
  const classes = (await Class.findAll({
    where: classScope(req),
    include: [{ model: Teacher, attributes: ['name'] }],
    order: [['name', 'ASC'], ['subject', 'ASC']]
  })).sort((a, b) => Boolean(a.archivedAt) - Boolean(b.archivedAt));

  const selectedTeacherId = req.query.teacherId || '';
  const teachers = isSecretaria ? await Teacher.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC']] }) : [];

  let filteredClasses = classes;
  if (isSecretaria && selectedTeacherId) {
    filteredClasses = classes.filter(c => c.teacherId === selectedTeacherId);
  }

  const requestedClassId = req.query.classId || '';
  if (requestedClassId && !filteredClasses.some(c => c.id === requestedClassId)) {
    throw new HttpError(404, 'Turma não encontrada');
  }
  const classId = requestedClassId || (filteredClasses.length > 0 ? filteredClasses[0].id : null);
  const reportClass = classId ? filteredClasses.find(c => c.id === classId) : null;
  const bimesterOwnerId = reportClass ? reportClass.teacherId : (isSecretaria ? selectedTeacherId : req.session.teacherId);
  let bimesters = bimesterOwnerId
    ? await ensureBimestersForTeacher(Bimester, bimesterOwnerId)
    : dedupeBimesters(await Bimester.findAll({ order: [['name', 'ASC']] }));
  const selectedBimesterId = req.query.bimesterId || '';
  const selectedSemester = req.query.semester || '';

  let reportData = [];
  let selectedClass = null;
  let dateFilter = {};
  let selectedBimester = null;

  if (selectedBimesterId) {
    selectedBimester = bimesters.find(b => b.id == selectedBimesterId);
    if (selectedBimester) dateFilter = buildDateFilter(selectedBimester.startDate, selectedBimester.endDate);
  }

  if (classId) {
    selectedClass = await Class.findByPk(classId, {
      include: isSecretaria ? [{ model: Teacher, attributes: ['name'] }] : []
    });
    const students = await Student.findAll({
      where: { classId },
      order: [['active', 'DESC'], ['name', 'ASC']]
    });

    if (selectedSemester) {
      const semIndex = parseInt(selectedSemester);
      let b1, b2;
      if (semIndex === 1) {
        b1 = getBimesterByNumber(bimesters, 1); b2 = getBimesterByNumber(bimesters, 2);
      } else if (semIndex === 2) {
        b1 = getBimesterByNumber(bimesters, 3); b2 = getBimesterByNumber(bimesters, 4);
      }

      if (b1 && b2) {
        const studentIds = students.map(student => student.id);
        const [b1Data, b2Data] = await Promise.all([
          calcBimesterDataBatch(studentIds, buildDateFilter(b1.startDate, b1.endDate)),
          calcBimesterDataBatch(studentIds, buildDateFilter(b2.startDate, b2.endDate))
        ]);
        for (const student of students) {
          const d1 = b1Data.get(student.id);
          const d2 = b2Data.get(student.id);
          const attendanceAvg = ((parseFloat(d1.attendanceRate) + parseFloat(d2.attendanceRate)) / 2).toFixed(2);
          const semesterAverage = Math.round((d1.mediaBimestral + d2.mediaBimestral) / 2);
          const status = studentStatus({
            average: semesterAverage,
            attendancePercent: attendanceAvg,
            totalClasses: d1.totalClasses + d2.totalClasses
          });
          reportData.push({ student, b1: d1, b2: d2, attendanceAvg, semesterAverage, status });
        }
      }
    } else {
      const dataByStudent = await calcBimesterDataBatch(students.map(student => student.id), dateFilter);
      for (const student of students) {
        const d = dataByStudent.get(student.id);
        const status = studentStatus({ average: d.mediaBimestral, attendancePercent: d.attendanceRate, totalClasses: d.totalClasses });
        reportData.push({ student, ...d, status });
      }
    }
  }

  res.render('report', {
    pageTitle: 'Relatório geral',
    teacherName: req.session.teacherName,
    role: req.session.role,
    classes: filteredClasses,
    teachers,
    selectedTeacherId,
    selectedClass,
    reportData,
    bimesters,
    selectedBimesterId,
    selectedSemester,
    isSecretaria
  });

};

exports.getRecuperacaoReport = async (req, res) => {
  const isSecretaria = req.session.role === 'secretaria';
  const teacherFilter = isSecretaria ? {} : { teacherId: req.session.teacherId };

  // Recuperação considera só as turmas ativas (arquivadas são de anos anteriores).
  const classes = await Class.findAll({
    where: { ...teacherFilter, archivedAt: null },
    include: [{ model: Teacher, attributes: ['name'] }],
    order: [['name', 'ASC'], ['subject', 'ASC']]
  });

  const selectedTeacherId = req.query.teacherId || '';
  const showAllBimesters = isSecretaria && !selectedTeacherId;
  const bimesterOwnerId = showAllBimesters ? null : (isSecretaria ? selectedTeacherId : req.session.teacherId);
  let bimesters = bimesterOwnerId
    ? await ensureBimestersForTeacher(Bimester, bimesterOwnerId)
    : dedupeBimesters(await Bimester.findAll({ order: [['name', 'ASC']] }));
  const teachers = isSecretaria ? await Teacher.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC']] }) : [];

  let filteredClasses = classes;
  if (isSecretaria && selectedTeacherId) {
    filteredClasses = classes.filter(c => c.teacherId === selectedTeacherId);
  }

  const selectedBimesterId = req.query.bimesterId || '';
  const selectedSemester = req.query.semester || '';

  let dateFilter = {};

  if (selectedSemester) {
    const semIndex = parseInt(selectedSemester);
    const firstNumber = semIndex === 1 ? 1 : semIndex === 2 ? 3 : null;
    if (firstNumber) {
      const first = getBimesterByNumber(bimesters, firstNumber);
      const last = getBimesterByNumber(bimesters, firstNumber + 1);
      if (first && last) dateFilter = buildDateFilter(first.startDate, last.endDate);
    }
  } else if (selectedBimesterId) {
    const selectedBimester = bimesters.find(b => b.id == selectedBimesterId);
    if (selectedBimester) dateFilter = buildDateFilter(selectedBimester.startDate, selectedBimester.endDate);
  }

  // Duas consultas no total (alunos e notas de todas as turmas), em vez de
  // duas por turma.
  const classIds = filteredClasses.map(cls => cls.id);
  const students = classIds.length
    ? await Student.findAll({
      where: { classId: { [Op.in]: classIds } },
      order: [['active', 'DESC'], ['name', 'ASC']]
    })
    : [];
  const grades = students.length
    ? await Grade.findAll({
      where: { studentId: { [Op.in]: students.map(s => s.id) }, type: 'Nota', ...dateFilter }
    })
    : [];

  const gradesByStudent = new Map();
  for (const grade of grades) {
    if (!gradesByStudent.has(grade.studentId)) gradesByStudent.set(grade.studentId, []);
    gradesByStudent.get(grade.studentId).push(grade);
  }

  const classesReport = [];
  for (const cls of filteredClasses) {
    const studentsInRecuperacao = students
      .filter(student => student.classId === cls.id && needsRecuperacao(gradesByStudent.get(student.id) || []))
      .map(student => ({ student }));
    if (studentsInRecuperacao.length > 0) {
      classesReport.push({ classInfo: cls, students: studentsInRecuperacao });
    }
  }

  res.render('recuperacao_report', {
    pageTitle: 'Recuperação',
    teacherName: req.session.teacherName,
    role: req.session.role,
    classes: filteredClasses,
    teachers,
    selectedTeacherId,
    bimesters,
    selectedBimesterId,
    selectedSemester,
    classesReport,
    isSecretaria
  });

};
