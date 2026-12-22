const { QueryTypes } = require('sequelize');
const { todayISO } = require('../utils/dates');

// Frequência mínima exigida (75% das aulas).
const MIN_ATTENDANCE_RATE = 0.75;

// Início do ano letivo usado nos indicadores do painel.
function schoolYearStart() {
  const year = Number(process.env.SCHOOL_YEAR) || Number(todayISO().slice(0, 4));
  return `${year}-01-01`;
}

// Indicadores por turma, em 3 consultas agregadas (independe do nº de turmas):
// alunos ativos, data da última chamada, frequência média no ano e quantos
// alunos estão abaixo da frequência mínima.
async function getClassStats(sequelize, classIds) {
  const stats = new Map(classIds.map(id => [id, {
    activeStudents: 0,
    lastAttendance: null,
    attendanceRate: null,
    studentsAtRisk: 0,
    attendanceToday: false
  }]));
  if (!classIds.length) return stats;

  const replacements = { classIds, start: schoolYearStart() };

  const [students, lastDates, perStudent] = await Promise.all([
    sequelize.query(
      `SELECT "classId", count(*)::int AS total
         FROM "Students" WHERE "classId" IN (:classIds) AND active = true
        GROUP BY "classId"`,
      { replacements, type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT "classId", max("date")::text AS last
         FROM "Attendances" WHERE "classId" IN (:classIds)
        GROUP BY "classId"`,
      { replacements, type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT a."classId", a."studentId",
              count(*)::int AS total,
              count(*) FILTER (WHERE a.status = 'Presente')::int AS present
         FROM "Attendances" a
         JOIN "Students" s ON s.id = a."studentId" AND s.active = true
        WHERE a."classId" IN (:classIds) AND a."date" >= :start
        GROUP BY a."classId", a."studentId"`,
      { replacements, type: QueryTypes.SELECT }
    )
  ]);

  const today = todayISO();
  for (const row of students) stats.get(row.classId).activeStudents = row.total;
  for (const row of lastDates) {
    const s = stats.get(row.classId);
    s.lastAttendance = row.last;
    s.attendanceToday = row.last === today;
  }

  const totals = new Map();
  for (const row of perStudent) {
    const t = totals.get(row.classId) || { total: 0, present: 0 };
    t.total += row.total;
    t.present += row.present;
    totals.set(row.classId, t);
    if (row.total > 0 && row.present / row.total < MIN_ATTENDANCE_RATE) {
      stats.get(row.classId).studentsAtRisk++;
    }
  }
  for (const [classId, t] of totals) {
    if (t.total > 0) stats.get(classId).attendanceRate = t.present / t.total;
  }

  return stats;
}

// Totais para o resumo no topo do painel.
function summarize(stats) {
  const values = [...stats.values()];
  return {
    classes: values.length,
    activeStudents: values.reduce((sum, s) => sum + s.activeStudents, 0),
    pendingToday: values.filter(s => s.activeStudents > 0 && !s.attendanceToday).length,
    studentsAtRisk: values.reduce((sum, s) => sum + s.studentsAtRisk, 0)
  };
}

module.exports = { MIN_ATTENDANCE_RATE, getClassStats, summarize, schoolYearStart };
