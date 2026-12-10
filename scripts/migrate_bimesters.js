require('dotenv').config();
const { QueryTypes, Sequelize } = require('sequelize');

const INDEX_NAME = 'bimesters_teacher_name_unique';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não está configurada.');
  const applyChanges = process.argv.includes('--apply');
  const db = new Sequelize(process.env.DATABASE_URL, {
    dialect: 'postgres',
    dialectOptions: { ssl: { rejectUnauthorized: false } },
    logging: false
  });

  try {
    const duplicates = await db.query(`
      WITH ranked AS (
        SELECT b.id, b."teacherId", b.name, b."startDate", b."endDate",
          ROW_NUMBER() OVER (
            PARTITION BY b."teacherId", b.name
            ORDER BY
              (CASE WHEN b."startDate" IS NOT NULL THEN 1 ELSE 0 END +
               CASE WHEN b."endDate" IS NOT NULL THEN 1 ELSE 0 END) DESC,
              b."updatedAt" DESC NULLS LAST,
              b."createdAt" ASC NULLS LAST,
              b.id ASC
          ) AS row_number
        FROM "Bimesters" b
      )
      SELECT id, name, "startDate", "endDate"
      FROM ranked WHERE row_number > 1
      ORDER BY name, id
    `, { type: QueryTypes.SELECT });

    const incomplete = await db.query(`
      SELECT t.name AS teacher, b.name AS bimester, b."startDate", b."endDate"
      FROM "Bimesters" b
      LEFT JOIN "Teachers" t ON t.id = b."teacherId"
      WHERE b."startDate" IS NULL OR b."endDate" IS NULL
      ORDER BY t.name, b.name
    `, { type: QueryTypes.SELECT });
    const overlaps = await db.query(`
      SELECT t.name AS teacher, first.name AS first_bimester, second.name AS second_bimester,
        first."startDate" AS first_start, first."endDate" AS first_end,
        second."startDate" AS second_start, second."endDate" AS second_end
      FROM "Bimesters" first
      JOIN "Bimesters" second
        ON second."teacherId" = first."teacherId"
        AND second.name <> first.name
        AND first."startDate" IS NOT NULL AND first."endDate" IS NOT NULL
        AND second."startDate" IS NOT NULL AND second."endDate" IS NOT NULL
        AND first."startDate" <= second."endDate"
        AND second."startDate" <= first."endDate"
      LEFT JOIN "Teachers" t ON t.id = first."teacherId"
      WHERE first.name < second.name
      ORDER BY t.name, first."startDate"
    `, { type: QueryTypes.SELECT });

    console.log(`Cópias duplicadas sem preservação de dados: ${duplicates.length}`);
    console.log(`Bimestres ainda sem uma das datas: ${incomplete.length}`);
    if (incomplete.length) console.log(JSON.stringify(incomplete, null, 2));
    console.log(`Sobreposições entre bimestres: ${overlaps.length}`);
    if (overlaps.length) console.log(JSON.stringify(overlaps, null, 2));

    if (!applyChanges) {
      console.log('Simulação concluída. Use --apply para remover cópias excedentes e criar o índice único.');
      return;
    }

    await db.transaction(async transaction => {
      await db.query(`
        WITH ranked AS (
          SELECT b.id,
            ROW_NUMBER() OVER (
              PARTITION BY b."teacherId", b.name
              ORDER BY
                (CASE WHEN b."startDate" IS NOT NULL THEN 1 ELSE 0 END +
                 CASE WHEN b."endDate" IS NOT NULL THEN 1 ELSE 0 END) DESC,
                b."updatedAt" DESC NULLS LAST,
                b."createdAt" ASC NULLS LAST,
                b.id ASC
            ) AS row_number
          FROM "Bimesters" b
        )
        DELETE FROM "Bimesters" b USING ranked r
        WHERE b.id = r.id AND r.row_number > 1
      `, { transaction });

      await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS "${INDEX_NAME}" ON "Bimesters" ("teacherId", name)`, { transaction });
    });

    console.log(`Migração aplicada: duplicatas excedentes removidas; índice ${INDEX_NAME} ativo.`);
  } finally {
    await db.close();
  }
}

main().catch(error => {
  const detail = error.message || error.original?.message || error.parent?.message || error.code || error.name || String(error);
  console.error(`Falha na migração de bimestres: ${detail}`);
  process.exitCode = 1;
});
