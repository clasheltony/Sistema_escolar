// Bloqueia o acesso a tabelas pela API pública do Supabase (PostgREST), que
// usa os papéis "anon" e "authenticated". O app conecta como dono das tabelas,
// que ignora o RLS, então nada muda para ele.
//
// Toda tabela nova criada numa migração deve passar por aqui.
async function protectTables(sequelize, tables) {
  const [roles] = await sequelize.query(
    `SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`
  );
  const publicRoles = roles.map(r => r.rolname);

  for (const table of tables) {
    const [[{ exists }]] = await sequelize.query(
      `SELECT to_regclass(:name) IS NOT NULL AS exists`,
      { replacements: { name: `public."${table}"` } }
    );
    if (!exists) continue;
    await sequelize.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    if (publicRoles.length) {
      await sequelize.query(`REVOKE ALL ON "${table}" FROM ${publicRoles.join(', ')}`);
    }
  }
}

module.exports = { protectTables };
