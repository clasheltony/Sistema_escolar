const { Student, Attendance, Grade, sequelize } = require('../models');
const { isValidDateOnly } = require('../utils/dates');

const MAX_LESSONS = 9;
const GRADE_TYPES = ['Nota', 'Visto'];

// Converte "7,5" / "7.5" em número; devolve null se vazio e NaN se inválido.
function parseGradeValue(raw) {
  if (raw === undefined || raw === null) return null;
  const normalized = String(raw).trim().replace(',', '.');
  if (normalized === '') return null;
  return Number(normalized);
}

function isValidGrade(value) {
  return Number.isFinite(value) && value >= 0 && value <= 10;
}

exports.getActivities = async (req, res) => {
  try {
    const { classId } = req.params;
    const classInfo = req.classInfo; // carregada e autorizada por requireClassAccess

    const students = await Student.findAll({ 
      where: { classId },
      order: [['active', 'DESC'], ['name', 'ASC']]
    });

    const attendances = await Attendance.findAll({ where: { classId } });
    const attendanceDates = [...new Set(attendances.map(a => {
      return typeof a.date === 'string' ? a.date : a.date.toISOString().split('T')[0];
    }))].sort((a, b) => new Date(b) - new Date(a));
    
    const history = {};
    const lessonsPerDate = {};
    const topicsPerDate = {};
    
    attendances.forEach(a => {
      const dateKey = typeof a.date === 'string' ? a.date : a.date.toISOString().split('T')[0];
      
      if (!history[dateKey]) history[dateKey] = {};
      if (!history[dateKey][a.studentId]) history[dateKey][a.studentId] = {};
      history[dateKey][a.studentId][a.lessonNumber] = a.status;
      
      if (!lessonsPerDate[dateKey] || a.lessonNumber > lessonsPerDate[dateKey]) {
        lessonsPerDate[dateKey] = a.lessonNumber;
      }

      if (a.lessonTopic && !topicsPerDate[dateKey]) {
        topicsPerDate[dateKey] = a.lessonTopic;
      }
    });

    const uniqueGrades = await Grade.findAll({
      attributes: ['activityName', 'type', 'date'],
      where: { classId },
      group: ['activityName', 'type', 'date'],
      order: [['date', 'DESC']]
    });

    const allGrades = await Grade.findAll({
      where: { classId },
      order: [['date', 'DESC'], ['activityName', 'ASC'], ['studentId', 'ASC']]
    });

    res.render('activities', { 
      classInfo, 
      students, 
      teacherName: req.session.teacherName,
      attendanceDates,
      history,
      lessonsPerDate,
      topicsPerDate,
      uniqueGrades: uniqueGrades || [],
      allGrades: allGrades || []
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao carregar atividades');
  }
};

exports.postAttendance = async (req, res) => {
  const classId = req.params.classId;
  const { date, lessonCount, lessonTopic, source } = req.body;
  const backUrl = source === 'class_details' ? `/classes/${classId}` : `/classes/${classId}/activities`;
  const reject = text => {
    req.session.flash = { type: 'danger', text };
    return res.redirect(backUrl);
  };

  try {
    if (!isValidDateOnly(date)) return reject('Informe uma data de aula válida.');
    const count = Number.parseInt(lessonCount, 10);
    if (!Number.isInteger(count) || count < 1 || count > MAX_LESSONS) {
      return reject(`A quantidade de aulas deve ser entre 1 e ${MAX_LESSONS}.`);
    }
    const topic = String(lessonTopic || '').trim().slice(0, 200) || null;

    // Só aceita alunos que realmente pertencem a esta turma.
    const students = await Student.findAll({ where: { classId }, attributes: ['id'] });
    const studentIds = new Set(students.map(student => student.id));

    const records = [];
    for (const [key, value] of Object.entries(req.body)) {
      const match = /^att_(\d+)_(.+)$/.exec(key);
      if (!match) continue;
      const lessonNumber = Number(match[1]);
      const studentId = match[2];
      if (lessonNumber < 1 || lessonNumber > count || !studentIds.has(studentId)) continue;
      records.push({
        date,
        lessonNumber,
        status: value === 'Ausente' ? 'Ausente' : 'Presente',
        lessonTopic: topic,
        studentId,
        classId
      });
    }

    // Tudo ou nada: se algo falhar no meio, a chamada anterior é preservada.
    await sequelize.transaction(async transaction => {
      await Attendance.destroy({ where: { classId, date }, transaction });
      if (records.length) await Attendance.bulkCreate(records, { transaction });
    });

    req.session.flash = { type: 'success', text: 'Chamada salva com sucesso.' };
    res.redirect(backUrl);
  } catch (err) {
    console.error('postAttendance error:', err);
    res.status(500).send('Erro ao salvar chamada');
  }
};

exports.getAttendanceData = async (req, res) => {
  try {
    const { classId } = req.params;
    const { date } = req.query;

    if (!date) return res.status(400).json({ error: 'Date is required' });

    const attendances = await Attendance.findAll({ where: { classId, date } });

    let lessonCount = 0;
    let lessonTopic = null;
    const data = {};

    attendances.forEach(a => {
      if (a.lessonNumber > lessonCount) lessonCount = a.lessonNumber;
      if (a.lessonTopic && !lessonTopic) lessonTopic = a.lessonTopic;
      if (!data[a.studentId]) data[a.studentId] = {};
      data[a.studentId][a.lessonNumber] = a.status;
    });

    res.json({ date, lessonCount, lessonTopic, data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao carregar dados da chamada' });
  }
};

exports.deleteAttendance = async (req, res) => {
  try {
    const { classId } = req.params;
    const { date } = req.body;

    await Attendance.destroy({ where: { classId, date } });
    res.redirect(`/classes/${classId}/activities`);
  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao excluir chamada');
  }
};

exports.postGrade = async (req, res) => {
  const classId = req.params.classId;
  const backUrl = `/classes/${classId}/activities`;
  const reject = text => {
    req.session.flash = { type: 'danger', text };
    return res.redirect(backUrl);
  };

  try {
    const activityName = String(req.body.activityName || '').trim();
    const { type, date } = req.body;

    if (!activityName || activityName.length > 255) return reject('Informe o nome da atividade.');
    if (!GRADE_TYPES.includes(type)) return reject('Tipo de lançamento inválido.');
    if (!isValidDateOnly(date)) return reject('Informe uma data válida.');

    const students = await Student.findAll({ where: { classId } });
    const records = [];

    for (const student of students) {
      if (student.active === false) continue;
      const raw = req.body[`grade_${student.id}`];

      if (type === 'Nota') {
        const value = parseGradeValue(raw);
        if (value === null) continue; // aluno sem nota lançada
        if (!isValidGrade(value)) {
          return reject(`Nota inválida para ${student.name}: use um valor entre 0 e 10.`);
        }
        records.push({ activityName, type, date, value, status: null, studentId: student.id, classId });
      } else {
        records.push({ activityName, type, date, value: null, status: raw === 'on', studentId: student.id, classId });
      }
    }

    // Tudo ou nada: substitui os lançamentos desta atividade numa transação.
    await sequelize.transaction(async transaction => {
      await Grade.destroy({ where: { classId, activityName, type, date }, transaction });
      if (records.length) await Grade.bulkCreate(records, { transaction });
    });

    req.session.flash = { type: 'success', text: `${type === 'Nota' ? 'Notas salvas' : 'Vistos salvos'} com sucesso.` };
    res.redirect(backUrl);
  } catch (err) {
    console.error('postGrade error:', err);
    res.status(500).send('Erro ao salvar notas/vistos');
  }
};

exports.deleteGrade = async (req, res) => {
  try {
    const { classId } = req.params;
    const { activityName, type, date } = req.body;

    await Grade.destroy({ where: { classId, activityName, type, date } });
    res.redirect(`/classes/${classId}/activities`);
  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao excluir atividade');
  }
};

exports.updateSingleGrade = async (req, res) => {
  try {
    const { classId, gradeId } = req.params;
    const { value, status } = req.body;
    const redirectToManager = () => res.redirect(`/classes/${classId}/activities#gerenciar`);

    const grade = await Grade.findOne({ where: { id: gradeId, classId } });
    if (!grade) return res.status(404).send('Registro não encontrado');

    if (grade.type === 'Nota') {
      const parsedValue = parseGradeValue(value);
      if (!isValidGrade(parsedValue)) {
        req.session.flash = { type: 'danger', text: 'Informe uma nota válida entre 0 e 10.' };
        return redirectToManager();
      }
      grade.value = parsedValue;
    } else if (grade.type === 'Visto') {
      grade.status = (status === 'on');
    }

    await grade.save();
    req.session.flash = { type: 'success', text: 'Nota atualizada com sucesso.' };
    redirectToManager();
  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao atualizar lançamento');
  }
};

exports.deleteSingleGrade = async (req, res) => {
  try {
    const { classId, gradeId } = req.params;
    const grade = await Grade.findOne({ where: { id: gradeId, classId } });
    if (grade) {
      await grade.destroy();
    }
    res.redirect(`/classes/${classId}/activities#gerenciar`);
  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao excluir lançamento');
  }
};
