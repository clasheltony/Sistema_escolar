const path = require('path');
const { Umzug, SequelizeStorage } = require('umzug');

// Migrações versionadas do banco (pasta migrations/).
//
// Cada arquivo exporta `up({ context })` e roda UMA única vez por banco: o
// Umzug registra as já aplicadas na tabela "SequelizeMeta". Para mudar o
// esquema (nova coluna, índice, ajuste de dados), crie um novo arquivo em
// migrations/ com prefixo de data — nunca edite uma migração já publicada.
function createMigrator(sequelize) {
  const models = sequelize.models;
  return new Umzug({
    migrations: {
      // O glob exige barras normais, inclusive no Windows.
      glob: path.join(__dirname, '..', 'migrations', '*.js').replace(/\\/g, '/')
    },
    context: { sequelize, queryInterface: sequelize.getQueryInterface(), models },
    storage: new SequelizeStorage({ sequelize }),
    logger: {
      info: event => {
        if (event.event === 'migrated') console.log(`[migração] aplicada: ${event.name}`);
      },
      warn: msg => console.warn('[migração]', msg),
      error: msg => console.error('[migração]', msg),
      debug: () => {}
    }
  });
}

async function runMigrations(sequelize) {
  const migrator = createMigrator(sequelize);
  const pending = await migrator.pending();
  if (pending.length) console.log(`[migração] ${pending.length} pendente(s)`);
  await migrator.up();
}

module.exports = { createMigrator, runMigrations };
