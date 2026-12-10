const { Op } = require('sequelize');
const { Class, Student, Attendance, Grade, Bimester, Teacher } = require('../models');
const { classScope } = require('../middleware/auth');
const { calculateBimesterDataByStudent } = require('../services/reportMetrics');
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
  try {
    const isSecretaria = req.session.role === 'secretaria';

    const classes = await Class.findAll({
      where: classScope(req),
      include: [{ model: Teacher, attributes: ['name'] }]
    });

    const selectedTeacherId = req.query.teacherId || '';
    const teachers = isSecretaria ? await Teacher.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC']] }) : [];

    let filteredClasses = classes;
    if (isSecretaria && selectedTeacherId) {
      filteredClasses = classes.filter(c => c.teacherId === selectedTeacherId);
    }

    const requestedClassId = req.query.classId || '';
    if (requestedClassId && !filteredClasses.some(c => c.id === requestedClassId)) {
      return res.status(404).send('Turma não encontrada');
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
            reportData.push({ student, b1: d1, b2: d2, attendanceAvg, semesterAverage });
          }
        }
      } else {
        const dataByStudent = await calcBimesterDataBatch(students.map(student => student.id), dateFilter);
        for (const student of students) {
          const d = dataByStudent.get(student.id);
          reportData.push({ student, ...d });
        }
      }
    }

    res.render('report', {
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

  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao gerar relatório');
  }
};

exports.getRecuperacaoReport = async (req, res) => {
  try {
    const isSecretaria = req.session.role === 'secretaria';
    const teacherFilter = isSecretaria ? {} : { teacherId: req.session.teacherId };

    const classes = await Class.findAll({
      where: teacherFilter,
      include: [{ model: Teacher, attributes: ['name'] }]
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

    let classesReport = [];

    for (const cls of filteredClasses) {
      const students = await Student.findAll({
        where: { classId: cls.id },
        order: [['active', 'DESC'], ['name', 'ASC']]
      });

      if (students.length === 0) continue;

      const studentIds = students.map(s => s.id);

      const allGrades = await Grade.findAll({
        where: { studentId: { [Op.in]: studentIds }, ...dateFilter }
      });

      const gradesByStudent = {};
      allGrades.forEach(g => {
        if (!gradesByStudent[g.studentId]) gradesByStudent[g.studentId] = [];
        gradesByStudent[g.studentId].push(g);
      });

      let studentsInRecuperacao = [];

      for (const student of students) {
        const grades = gradesByStudent[student.id] || [];

        let sumAVI = 0, countAVI = 0;
        let sumRecuperacao = 0, countRecuperacao = 0;

        grades.forEach(g => {
          if (g.type === 'Nota') {
            if (g.activityName === 'Prova (AVI)') {
              sumAVI += parseFloat(g.value); countAVI++;
            } else if (g.activityName === 'Recuperação') {
              sumRecuperacao += parseFloat(g.value); countRecuperacao++;
            }
          }
        });

        const notaAVI = Math.round(countAVI > 0 ? (sumAVI / countAVI) : 0);

        if ((countAVI > 0 && notaAVI < 6.0) || countRecuperacao > 0) {
          studentsInRecuperacao.push({ student });
        }
      }

      if (studentsInRecuperacao.length > 0) {
        classesReport.push({ classInfo: cls, students: studentsInRecuperacao });
      }
    }

    res.render('recuperacao_report', {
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

  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao gerar relatório de recuperação');
  }
};
