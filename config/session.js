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
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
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

module.exports = { isProduction, createSessionMiddleware };
