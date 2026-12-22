// Permite arquivar turmas (Classes) de anos anteriores.
module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.query(`ALTER TABLE "Classes" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP WITH TIME ZONE`);
    await sequelize.query(`CREATE INDEX IF NOT EXISTS "classes_teacher_archived" ON "Classes" ("teacherId", "archivedAt")`);
  }
};
