const { protectTables } = require('../db/supabase');

// Tabela de sessões (mesma estrutura do connect-pg-simple) e RLS em todas as
// tabelas, inclusive as antigas no singular ("Teacher", "Student"...) que
// sobraram do modo de sincronização removido e ainda guardam dados.
module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.query(`CREATE TABLE IF NOT EXISTS "session" (
      "sid" varchar NOT NULL PRIMARY KEY,
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL
    )`);
    await sequelize.query(`CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire")`);

    await protectTables(sequelize, [
      'Teachers', 'Series', 'Turmas', 'Classes', 'Students', 'Attendances', 'Grades', 'Bimesters',
      'session', 'SequelizeMeta',
      // tabelas legadas
      'Teacher', 'Serie', 'Turma', 'Class', 'Student', 'Attendance', 'Grade', 'Bimester',
      'SyncQueue', 'SyncQueues'
    ]);
  }
};
