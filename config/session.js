const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');

// Considera "produção" quando NODE_ENV=production ou quando roda num host
// conhecido (que sempre fica atrás de um proxy HTTPS).
const isProduction = process.env.NODE_ENV === 'production'
  || Boolean(process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.FLY_APP_NAME);

function resolveSecret() {
  const secret = process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim();
  if (secret) return secret;
  if (isProduction) {
    console.error('\n[ERRO FATAL] SESSION_SECRET não está configurada.');
    console.error('Em produção ela é obrigatória. Defina uma chave aleatória longa nas variáveis de ambiente.');
    console.error('Para gerar uma: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"\n');
    process.exit(1);
  }
  console.warn('[AVISO] SESSION_SECRET não definida: usando chave de desenvolvimento (não use assim em produção).');
  return 'dev-only-session-secret-nao-usar-em-producao';
}

// As sessões ficam numa tabela "session" no próprio Postgres. Assim ninguém é
// deslogado quando o servidor reinicia ou faz deploy (o armazenamento padrão
// em memória perde tudo e não serve para produção).
function createSessionMiddleware() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 3
  });
  pool.on('error', err => console.error('Erro no pool de sessões:', err.message));

  const store = new PgSession({
    pool,
    tableName: 'session',
    createTableIfMissing: true,
    pruneSessionInterval: 60 * 60 // remove sessões expiradas a cada hora
  });

  return {
    pool,
    middleware: session({
      store,
      name: 'escola.sid',
      secret: resolveSecret(),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: 'auto', // HTTPS em produção (via proxy), HTTP liberado em localhost
        maxAge: 8 * 60 * 60 * 1000 // 8h de inatividade
      }
    })
  };
}

// Bloqueia o acesso às tabelas pela API pública do Supabase (PostgREST).
// O app conecta como dono das tabelas, que ignora o RLS, então nada muda para ele.
async function hardenSupabaseTables(sequelize) {
  // Cria a tabela de sessões já aqui (mesma estrutura do connect-pg-simple),
  // para que ela também receba o RLS logo abaixo.
  await sequelize.query(`CREATE TABLE IF NOT EXISTS "session" (
    "sid" varchar NOT NULL PRIMARY KEY,
    "sess" json NOT NULL,
    "expire" timestamp(6) NOT NULL
  );`);
  await sequelize.query(`CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");`);

  const tables = ['Teachers', 'Series', 'Turmas', 'Classes', 'Students', 'Attendances', 'Grades', 'Bimesters', 'session'];
  for (const table of tables) {
    try {
      await sequelize.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
      await sequelize.query(`REVOKE ALL ON "${table}" FROM anon, authenticated;`);
    } catch (e) {
      // Fora do Supabase os papéis anon/authenticated não existem: ignorar.
      if (!/does not exist/i.test(e.message)) console.error(`RLS em ${table}:`, e.message);
    }
  }
}

module.exports = { isProduction, createSessionMiddleware, hardenSupabaseTables };
