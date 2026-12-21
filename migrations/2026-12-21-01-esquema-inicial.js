// Esquema base. Em um banco novo, cria as tabelas a partir dos models.
// Em bancos existentes, garante as colunas que antes eram adicionadas no
// app.js a cada inicialização (ADD COLUMN IF NOT EXISTS não altera nada se a
// coluna já existir).
module.exports = {
  async up({ context: { sequelize } }) {
    await sequelize.sync();

    const columns = [
      `ALTER TABLE "Classes" ADD COLUMN IF NOT EXISTS "turmaId" UUID REFERENCES "Turmas"("id")`,
      `ALTER TABLE "Classes" ADD COLUMN IF NOT EXISTS "baseTecnica" VARCHAR(255)`,
      `ALTER TABLE "Turmas" ADD COLUMN IF NOT EXISTS "serieId" UUID REFERENCES "Series"("id")`,
      `ALTER TABLE "Series" ADD COLUMN IF NOT EXISTS "teacherId" UUID REFERENCES "Teachers"("id")`,
      `ALTER TABLE "Turmas" ADD COLUMN IF NOT EXISTS "teacherId" UUID REFERENCES "Teachers"("id")`,
      `ALTER TABLE "Teachers" ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT TRUE`,
      `ALTER TABLE "Teachers" ADD COLUMN IF NOT EXISTS "emailVerificationToken" VARCHAR(255)`,
      `ALTER TABLE "Teachers" ADD COLUMN IF NOT EXISTS "emailVerificationExpires" TIMESTAMP WITH TIME ZONE`,
      `ALTER TABLE "Teachers" ADD COLUMN IF NOT EXISTS "resetPasswordToken" VARCHAR(255)`,
      `ALTER TABLE "Teachers" ADD COLUMN IF NOT EXISTS "resetPasswordExpires" TIMESTAMP WITH TIME ZONE`
    ];
    for (const sql of columns) await sequelize.query(sql);
  }
};
