// Gerencia as migrações do banco sem subir o servidor.
//   node scripts/migrate.js          -> mostra aplicadas e pendentes
//   node scripts/migrate.js --apply  -> aplica as pendentes
// (O servidor também aplica as pendentes automaticamente ao iniciar.)
const { sequelize } = require('../models');
const { createMigrator } = require('../db/migrator');

(async () => {
  const migrator = createMigrator(sequelize);
  if (process.argv.includes('--apply')) {
    await migrator.up();
    console.log('Migrações aplicadas.');
  } else {
    const executed = await migrator.executed();
    const pending = await migrator.pending();
    console.log('Aplicadas:', executed.length ? '' : '(nenhuma)');
    executed.forEach(m => console.log('  ✓', m.name));
    console.log('Pendentes:', pending.length ? '' : '(nenhuma)');
    pending.forEach(m => console.log('  •', m.name));
  }
  await sequelize.close();
})().catch(async err => {
  console.error('Erro nas migrações:', err.message);
  await sequelize.close();
  process.exit(1);
});
