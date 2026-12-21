// 1) Remove chamadas duplicadas: mesmo aluno, data e aula registrados mais de
//    uma vez (em 12/2026 eram 40 pares idênticos, gerados pelo código antigo
//    que salvava sem transação). Mantém o registro mais antigo de cada grupo.
// 2) Cria índices para as consultas mais frequentes e índices únicos que
//    impedem novas duplicidades.
module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.transaction(async transaction => {
      const [, result] = await sequelize.query(`
        DELETE FROM "Attendances" a
        USING (
          SELECT id, row_number() OVER (
            PARTITION BY "studentId", "date", "lessonNumber"
            ORDER BY "createdAt", id
          ) AS n
          FROM "Attendances"
        ) d
        WHERE a.id = d.id AND d.n > 1
      `, { transaction });
      const removed = result && typeof result.rowCount === 'number' ? result.rowCount : 0;
      if (removed) console.log(`[migração] ${removed} chamada(s) duplicada(s) removida(s)`);

      const indexes = [
        // Unicidade: um registro por aluno/data/aula e por aluno/atividade.
        `CREATE UNIQUE INDEX IF NOT EXISTS "attendances_student_date_lesson_unique"
           ON "Attendances" ("studentId", "date", "lessonNumber")`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "grades_student_activity_unique"
           ON "Grades" ("studentId", "classId", "activityName", "type", "date")`,
        // Consultas por turma e por período (chamada, notas e relatórios).
        `CREATE INDEX IF NOT EXISTS "attendances_class_date" ON "Attendances" ("classId", "date")`,
        `CREATE INDEX IF NOT EXISTS "grades_class_date" ON "Grades" ("classId", "date")`,
        `CREATE INDEX IF NOT EXISTS "grades_student_date" ON "Grades" ("studentId", "date")`,
        `CREATE INDEX IF NOT EXISTS "students_class" ON "Students" ("classId")`,
        // Escopo por professor.
        `CREATE INDEX IF NOT EXISTS "classes_teacher" ON "Classes" ("teacherId")`,
        `CREATE INDEX IF NOT EXISTS "classes_turma" ON "Classes" ("turmaId")`,
        `CREATE INDEX IF NOT EXISTS "turmas_teacher" ON "Turmas" ("teacherId")`,
        `CREATE INDEX IF NOT EXISTS "series_teacher" ON "Series" ("teacherId")`
      ];
      for (const sql of indexes) await sequelize.query(sql, { transaction });
    });
  }
};
