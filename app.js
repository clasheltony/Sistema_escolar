require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const path = require('path');
const bcrypt = require('bcrypt');
const { sequelize, Teacher } = require('./models');
const { runMigrations } = require('./db/migrator');
const routes = require('./routes');
const flash = require('./middleware/flash');
const { csrfProtection } = require('./middleware/csrf');
const { notFound, errorHandler } = require('./middleware/errors');
const { isProduction, createSessionMiddleware } = require('./config/session');
const viewHelpers = require('./utils/viewHelpers');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
Object.assign(app.locals, viewHelpers);

// Atrás do proxy HTTPS do host (Render/Railway/Fly): necessário para o cookie
// "secure" e para o limite de tentativas enxergar o IP real do usuário.
if (isProduction) app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      // 'unsafe-inline' ainda é necessário pelos scripts e onclick inline das views.
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));

app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
const { middleware: sessionMiddleware, pool: sessionPool } = createSessionMiddleware();
app.use(sessionMiddleware);
app.use(flash);
app.use(csrfProtection);

app.use('/', routes);
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 3000;

// Prepara o banco (conexão + migrações pendentes) e sobe o servidor HTTP.
async function startServer(port = PORT) {
  await sequelize.authenticate();
  console.log('Conectado ao banco de dados');
  await runMigrations(sequelize);

  await warnAboutDefaultPasswords();

  return new Promise(resolve => {
    const server = app.listen(port, () => {
      console.log(`Servidor rodando na porta ${server.address().port}`);
      console.log(`Acesse: http://localhost:${server.address().port}`);
      resolve(server);
    });
  });
}

// `node app.js` sobe o servidor; `require('./app')` (testes) só monta o app.
if (require.main === module) {
  startServer().catch(err => {
    console.error('Erro ao iniciar o servidor:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer, sessionPool };

// As contas NAO sao mais criadas automaticamente (antes nasciam com a senha
// publica "admin123"). Crie contas com: node scripts/create_user.js
// Aqui apenas alertamos se alguma conta ainda usa essa senha conhecida.
async function warnAboutDefaultPasswords() {
  try {
    const teachers = await Teacher.findAll({ attributes: ['email', 'password'] });
    if (teachers.length === 0) {
      console.warn('[AVISO] Nenhuma conta cadastrada. Crie a primeira com:');
      console.warn('  node scripts/create_user.js "Nome" "email@escola.com" "senha-forte" secretaria');
    }
    for (const t of teachers) {
      if (await bcrypt.compare('admin123', t.password)) {
        console.warn(`[SEGURANCA] A conta ${t.email} ainda usa a senha padrao "admin123". Troque-a em Configuracoes.`);
      }
    }
  } catch (e) {
    console.error('Erro ao verificar senhas padrao:', e.message);
  }
}
