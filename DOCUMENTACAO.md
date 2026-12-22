# Sistema Gestão Escolar — Documentação

## 📋 Visão Geral

Sistema de gestão escolar **online**, com todos os dados centralizados no banco na nuvem (Supabase/PostgreSQL). Permite que múltiplos professores usem o sistema, com dados isolados por professor, e uma conta de **Secretaria** que consolida os dados de todos.

> ⚠️ **Requer conexão com a internet.** O sistema usa **exclusivamente** o banco de dados na nuvem. Não existe mais modo offline nem sincronização.

---

## 🚀 Como usar

### Requisitos
- [Node.js](https://nodejs.org) versão 20 ou superior
- Conexão com a internet (o banco fica na nuvem — Supabase)
- Arquivo `.env` com a `DATABASE_URL` configurada

### Iniciar o sistema
```bash
npm start
```
Acesse: `http://localhost:3000`

Ao iniciar, o servidor aplica automaticamente as **migrações** pendentes do banco (veja a seção "Migrações do banco").

O serviço central de bimestres usa `SCHOOL_YEAR` para escolher o ano dos períodos padrão de novos professores (por padrão, o ano atual). Revise as datas do calendário em `services/bimesters.js` quando a escola publicar um novo calendário; o sistema também valida datas ausentes, inválidas e sobrepostas antes de salvar.

### Ou clique duas vezes em `iniciar.bat`

---

## 👥 Contas

O sistema **não cria contas automaticamente** (antes criava contas com a senha pública `admin123`, o que era um risco de segurança). Ao iniciar, o servidor avisa no terminal se alguma conta ainda usa `admin123`. Se aparecer esse aviso, troque a senha em **Configurações**.

Para criar a primeira conta (por exemplo, a secretaria):
```bash
node scripts/create_user.js "Secretaria" "secretaria@suaescola.com" "uma-senha-forte" secretaria
```

Novas contas de professor podem ser criadas de duas formas:
- **Pelo próprio usuário** em `/register` (exige confirmação por e-mail antes de entrar)
- **Pelo administrador**: `node scripts/create_user.js "<nome>" "<email>" "<senha>" [professor|secretaria]` (já nasce confirmada)

A conta de **Secretaria** deve ser criada pelo administrador.

---

## 🏗️ Arquitetura

```
Navegador
    ↓
Express Server (app.js)
    ↓
PostgreSQL (Supabase) via DATABASE_URL   ← banco ÚNICO e central
```

### Banco de dados
- **PostgreSQL (Supabase)**: banco único do sistema, acessado via `DATABASE_URL`
- Toda leitura/escrita vai direto para a nuvem
- Não existe mais banco local nem sincronização
- Se a `DATABASE_URL` não estiver configurada, o app **não inicia** (erro claro no terminal)

### IDs
- Todos os IDs usam **UUID v4** em vez de inteiros auto-incrementados
- Isso permite que vários usuários criem registros sem conflito de IDs

---

## 📁 Estrutura de arquivos

```
sistema_escolar/
├── app.js                    # Servidor Express (ponto de entrada)
├── iniciar.bat               # Script para Windows (1 clique)
├── package.json
├── .env                      # Configurações (DATABASE_URL obrigatória)
├── DOCUMENTACAO.md           # Este arquivo
│
├── models/
│   ├── index.js              # Conexão Sequelize (PostgreSQL/Supabase)
│   ├── Teacher.js            # Professor (role: professor | secretaria)
│   ├── Serie.js              # Série
│   ├── Turma.js              # Turma (agrupamento)
│   ├── Class.js              # Turma/disciplina
│   ├── Student.js            # Aluno
│   ├── Attendance.js         # Chamada/Presença
│   ├── Grade.js              # Nota/Visto
│   └── Bimester.js           # Bimestre
│
├── config/
│   └── session.js            # Sessão no Postgres (cookie, segredo)
│
├── db/
│   ├── migrator.js           # Executor das migrações (Umzug)
│   └── supabase.js           # protectTables(): RLS + bloqueio da API pública
│
├── migrations/               # Migrações versionadas (rodam 1x por banco)
│
├── middleware/
│   ├── auth.js               # Autenticação + escopo por professor (anti-IDOR)
│   ├── csrf.js               # Token CSRF por sessão
│   ├── errors.js             # 404 + tratador central de erros (página/JSON)
│   ├── navigation.js         # Dados do menu lateral (turmas por série)
│   ├── rateLimit.js          # Limite de tentativas (login, cadastro, senha)
│   └── flash.js              # Mensagens temporárias (ex.: "senha alterada")
│
├── services/
│   ├── mailer.js             # Envio de e-mails (confirmação/redefinição de senha)
│   ├── gradeRules.js         # Regras de avaliação: atividades, nota mínima, recuperação
│   ├── reportMetrics.js      # Cálculo de médias e frequência
│   ├── classStats.js         # Indicadores do painel (frequência, alunos em risco)
│   └── bimesters.js          # Calendário de bimestres
│
├── utils/
│   ├── tokens.js             # Geração e hash (sha256) dos tokens
│   ├── dates.js              # "Hoje" no fuso da escola + validação de datas
│   ├── httpError.js          # throw new HttpError(404, 'mensagem')
│   └── viewHelpers.js        # jsonForScript, safeColor, todayISO (usados nas views)
│
├── controllers/
│   ├── AuthController.js     # Login, cadastro, confirmação de e-mail e senhas
│   ├── ClassController.js    # CRUD turmas + dashboard
│   ├── StudentController.js  # CRUD alunos + transferência
│   ├── ActivityController.js # Chamadas + Notas
│   ├── ReportController.js   # Relatórios consolidados
│   └── SettingsController.js # Configurações: bimestres + troca de senha
│
├── routes/
│   ├── index.js              # Centralizador de rotas
│   ├── auth.js               # Login/logout + cadastro + confirmação + senha
│   ├── classes.js            # Rotas de turmas
│   ├── students.js           # Rotas de alunos
│   ├── activities.js         # Rotas de chamadas/notas
│   ├── reports.js            # Rotas de relatórios
│   └── settings.js           # Rotas de configurações
│
├── scripts/
│   ├── create_user.js        # Cria usuários (professor | secretaria)
│   └── migrate.js            # Status/aplicação manual das migrações
│
├── tests/                    # node --test (unitários + integração)
│
└── views/
    ├── header.ejs            # Layout principal (navbar + mensagens)
    ├── footer.ejs            # Scripts JS (CSRF, confirmações, tema)
    ├── login.ejs             # Login (com "esqueci a senha" e "criar conta")
    ├── register.ejs          # Cadastro público
    ├── forgot_password.ejs   # Solicitar redefinição de senha
    ├── reset_password.ejs    # Definir nova senha
    ├── message.ejs           # Aviso (ex.: e-mail confirmado)
    ├── dashboard.ejs         # Dashboard de turmas
    ├── class_details.ejs     # Detalhes da turma
    ├── activities.ejs        # Chamadas e notas
    ├── report.ejs            # Relatório geral
    ├── recuperacao_report.ejs # Relatório de recuperação
    └── settings.ejs          # Configurações (bimestres + senha)
```

---

## 🔄 Conexão com o banco de dados

O sistema acessa **diretamente** o PostgreSQL (Supabase). Não há banco local nem sincronização.

- Configure a variável `DATABASE_URL` no arquivo `.env`:
  ```env
  DATABASE_URL=postgresql://USUARIO:SENHA@HOST:6543/postgres
  ```
- Sem essa variável o app **não inicia** (exibe um erro claro no terminal).
- Toda alteração (criar/editar/excluir) é gravada imediatamente no banco na nuvem.

### ⚠️ Use SEMPRE o Pooler (porta 6543), nunca a conexão direta

No painel do Supabase: **Connect → Transaction pooler** (porta `6543`).

| Método | Host / porta | Usar? |
|---|---|---|
| **Shared pooler (transaction)** | `aws-<n>-<região>.pooler.supabase.com:6543`, usuário `postgres.<ref>` | ✅ **Sim** |
| Conexão direta | `db.<ref>.supabase.co:5432`, usuário `postgres` | ❌ Não (só tem IPv6; falha no Render e em redes IPv4) |

- O usuário do pooler é `postgres.`**`<ref-do-projeto>`** (diferente do `postgres` puro).
- O host do pooler **não dá para adivinhar** (o `<n>` em `aws-<n>` é índice de cluster): copie do diálogo Connect.
- Se a senha tiver caracteres especiais (`@ : / # ? & espaço`), [percent-encode](https://en.wikipedia.org/wiki/Percent-encoding) (ex.: `@` → `%40`). O mais simples é usar só letras e números.
- A **mesma** `DATABASE_URL` precisa estar no servidor de produção (Render → Environment).

> ℹ️ O antigo modo **offline-first** e o serviço de sincronização (`syncService`, `SyncController`, rotas `/sync`, model `SyncQueue` e o indicador no navbar) foram **removidos**.

---

## 🔑 Senhas e e-mail

### Alterar a própria senha
Em **Configurações** existe o cartão **Alterar senha** (senha atual + nova senha + confirmação).
A nova senha precisa ter ao menos **6 caracteres**.

### Esqueci a senha (na tela de login)
1. Em `/login`, clique em **Esqueci minha senha**
2. Informe o e-mail → o sistema envia um link válido por **1 hora**
3. No link, defina a nova senha

> Por segurança, a mensagem é sempre genérica ("se este e-mail estiver cadastrado…") — não revela se a conta existe.

### Cadastro público com confirmação de e-mail
1. Em `/login`, clique em **Criar conta** e preencha os dados
2. A conta é criada como **não confirmada** e um link é enviado (válido por **24 horas**)
3. Só depois de clicar no link a pessoa consegue entrar
4. Se tentar se cadastrar de novo com o mesmo e-mail, um **novo link é reenviado**

> Contas criadas pela secretaria/admin (`scripts/create_user.js`) e contas antigas já nascem **confirmadas**.

### Configurar o envio de e-mail (Brevo — recomendado)

> ⚠️ **O Render (plano grátis) bloqueia SMTP** (portas 25/465/587). Por isso, em
> produção o envio por **SMTP/Gmail não funciona** — use uma **API HTTPS** (Brevo
> ou SendGrid), que usa a porta 443 (liberada).

1. Crie uma conta grátis no [Brevo](https://brevo.com) (~300 e-mails/dia)
2. Em **Senders**, verifique um remetente (ex.: seu e-mail)
3. Em **SMTP & API → API Keys**, gere a chave
4. No `.env` (e no Render → Environment):
   ```env
   BREVO_API_KEY=sua_api_key_do_brevo
   MAIL_FROM="Sistema Escolar <seuemailverificado@gmail.com>"
   ```

**Alternativas:**
- **SendGrid** (grátis ~100/dia): defina `SENDGRID_API_KEY`.
- **SMTP** (`SMTP_*`): funciona **localmente**; no Render grátis **não funciona**.
- **Nenhuma**: modo dev (imprime o e-mail e o link no console).

> 🔒 Os tokens ficam no banco apenas como **hash (sha256)** — nunca em texto puro.

---

## 👑 Papel da Secretaria

### O que a Secretaria pode fazer
- Ver **todas as turmas** de todos os professores no dashboard
- Criar/editar/excluir turmas para qualquer professor
- Ver relatórios consolidados de qualquer turma/professor
- Gerenciar bimestres de qualquer professor
- Filtrar relatórios por professor
- Acessar relatórios de recuperação de todas as turmas

### Como usar
1. Faça login com a conta de secretaria criada via `scripts/create_user.js`
2. O dashboard mostra "Todas as Turmas" com o nome do professor em cada card
3. Nos relatórios, há um filtro "Todos os professores"
4. Um badge **SECRETARIA** aparece no navbar indicando o papel

---

## 📊 Modelo de Dados

### Teacher (Professor)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| name | STRING | Nome do professor |
| email | STRING (unique) | Email de login |
| password | STRING | Senha criptografada (bcrypt) |
| role | STRING | 'professor' ou 'secretaria' |
| emailVerified | BOOLEAN | Se o e-mail já foi confirmado (padrão: true) |
| emailVerificationToken | STRING | Hash do token de confirmação (temporário) |
| emailVerificationExpires | DATE | Expiração do token de confirmação |
| resetPasswordToken | STRING | Hash do token de redefinição (temporário) |
| resetPasswordExpires | DATE | Expiração do token de redefinição |

### Class (Turma + Disciplina)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| name | STRING | Nome da turma (ex: 7º Ano A) |
| subject | STRING | Disciplina |
| baseTecnica | STRING | Base técnica (opcional) |
| turmaId | UUID (FK) | Turma (agrupamento) |
| teacherId | UUID (FK) | Professor responsável |

### Turma (Agrupamento)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| name | STRING | Nome da turma (ex: 1º C) |
| serieId | UUID (FK) | Série (opcional) |
| teacherId | UUID (FK) | Professor dono (isolamento por conta) |

### Serie (Série)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| name | STRING | Nome da série (ex: 1º C) |
| color | STRING | Cor da aba no dashboard |
| teacherId | UUID (FK) | Professor dono (isolamento por conta) |

> 🔒 **Isolamento:** cada professor vê e gerencia **apenas** as suas turmas, séries e
> turmas-com-disciplina. A **Secretaria** vê as de todos. Turmas/séries antigas
> (criadas antes do isolamento) são atribuídas automaticamente ao professor dono
> na primeira inicialização após a atualização.

### Student (Aluno)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| name | STRING | Nome do aluno |
| enrollment | STRING | Matrícula |
| active | BOOLEAN | Se está ativo na turma |
| classId | UUID (FK) | Turma |

### Attendance (Chamada)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| date | DATEONLY | Data da chamada |
| lessonNumber | INTEGER | Número da aula (1-9) |
| status | ENUM | 'Presente' ou 'Ausente' |
| lessonTopic | STRING | Conteúdo da aula |
| studentId | UUID (FK) | Aluno |
| classId | UUID (FK) | Turma |

### Grade (Nota/Visto)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| activityName | STRING | Nome da atividade |
| type | ENUM | 'Visto' ou 'Nota' |
| date | DATEONLY | Data |
| value | DECIMAL(5,2) | Valor da nota (para Nota) |
| status | BOOLEAN | True/False (para Visto) |
| studentId | UUID (FK) | Aluno |
| classId | UUID (FK) | Turma |

### Bimester (Bimestre)
| Campo | Tipo | Descrição |
|---|---|---|
| id | UUID (PK) | Identificador único |
| name | STRING | Nome (1º Bimestre, etc.) |
| startDate | DATEONLY | Data de início |
| endDate | DATEONLY | Data de término |
| teacherId | UUID (FK) | Professor |

---

## 🔧 Manutenção

### Backup
O banco é o Supabase (PostgreSQL). Use as ferramentas do painel do Supabase
(ou `pg_dump` com a `DATABASE_URL`) para gerar backups.

### Logs
O sistema usa `console.log` para registrar eventos importantes no terminal.

---

## 📦 Distribuição para outros computadores

> ⚠️ Cada computador precisa de **conexão com a internet** e de um arquivo `.env` com a `DATABASE_URL` (o banco fica na nuvem). O `npm install` pode ser feito uma única vez.

### Método 1: Com dependências (evita baixar pacotes na primeira execução)
1. No seu computador, execute `npm install` para baixar as dependências
2. Compacte a **pasta inteira** (incluindo `node_modules/`) em um .zip
3. Envie o .zip para os outros professores
4. Cada um extrai, cria o `.env` e clica em `iniciar.bat`

### Método 2: Sem dependências (o script baixa as dependências na primeira execução)
1. Compacte a pasta **sem o `node_modules/`** em um .zip
2. Cada professor extrai, cria o `.env` e clica em `iniciar.bat`
3. O script baixa as dependências automaticamente na primeira execução

### Contas
- **Cadastro público** disponível em `/register` (com confirmação por e-mail) e criação pelo administrador via `scripts/create_user.js`
- A conta de secretaria é criada pelo administrador via `scripts/create_user.js`
- Cada usuário pode **alterar a própria senha** em Configurações e recuperá-la por e-mail na tela de login
- Os dados de cada professor ficam isolados automaticamente pelo `teacherId`

---

## ⚙️ Configuração

### Variáveis de ambiente (.env)
```env
DATABASE_URL=postgresql://...              # OBRIGATÓRIA — banco na nuvem (Supabase)
SESSION_SECRET=chave_aleatoria_longa       # OBRIGATÓRIA em produção (o app não inicia sem ela)
NODE_ENV=production                        # Em produção: ativa cookie seguro e proxy confiável
PORT=3000                                  # Porta do servidor (opcional)
SCHOOL_TIMEZONE=America/Sao_Paulo          # Fuso usado para a "data de hoje" (opcional)

APP_URL=https://seu-app.onrender.com       # URL pública (links dos e-mails)
BREVO_API_KEY=sua_api_key                  # Envio de e-mail por API HTTPS (Brevo)
MAIL_FROM="Sistema Escolar <seuemailverificado@gmail.com>"
```

> Sem provedor de e-mail configurado, o sistema funciona em **modo dev** (imprime os e-mails no console). Defina `APP_URL` no Render para os links apontarem para o site.

### Segurança
- **Sessões** ficam na tabela `session` do Postgres (ninguém é deslogado em reinícios/deploys); expiram após 8h sem uso. O ID de sessão é renovado a cada login.
- **CSRF**: todo formulário POST leva um token da sessão (injetado automaticamente pelo `footer.ejs`); requisições sem ele são recusadas. Novos formulários POST funcionam sem nada extra, desde que a página inclua o `footer`.
- **Confirmações** de exclusão usam `data-confirm="mensagem"` no `<form>` — nunca monte JavaScript com dados digitados por usuários (`onclick="f('<%= nome %>')"`), pois isso permite XSS. Para valores dentro de `<script>`, use `<%- jsonForScript(valor) %>`.
- **Limite de tentativas**: login (10 falhas/15 min por IP), cadastro e "esqueci a senha" (5/hora).
- **Cabeçalhos HTTP** de segurança via `helmet` (inclui CSP).
- **RLS do Supabase**: ao iniciar, o app ativa o Row Level Security e revoga o acesso dos papéis `anon`/`authenticated` em todas as tabelas, bloqueando a API pública do Supabase.

### Tema escuro
Clique no ícone de sol/lua no navbar para alternar entre tema claro e escuro. A preferência fica salva no navegador.

---

## 🗂️ Painel, menu lateral e turmas arquivadas

- **Menu lateral**: fixo no computador e em gaveta (botão ☰) no celular. Lista as turmas ativas agrupadas por série, com busca, e destaca a página atual. Os dados vêm do middleware `middleware/navigation.js`.
- **Painel**: resumo no topo (turmas ativas, alunos ativos, turmas sem chamada hoje e alunos com frequência abaixo de 75%) e um card por turma com alunos ativos, frequência média no ano letivo, alunos abaixo de 75% e a situação da chamada do dia. Os indicadores são calculados em `services/classStats.js` com 3 consultas agregadas.
- **Arquivar turma**: no card (⋯ → Arquivar) ou na página da turma. A turma sai do painel, do menu e do relatório de recuperação, mas **nenhum dado é apagado**: ela continua acessível em **Arquivadas** (consulta, relatório, restaurar ou excluir definitivamente) e aparece no relatório geral no grupo "Arquivadas".

---

## 🗄️ Migrações do banco

O esquema do banco é versionado na pasta `migrations/` (biblioteca [Umzug](https://github.com/sequelize/umzug)). Cada arquivo roda **uma única vez** por banco; as já aplicadas ficam registradas na tabela `SequelizeMeta`. O servidor aplica as pendentes ao iniciar.

```bash
npm run migrate          # lista aplicadas e pendentes
npm run migrate:apply    # aplica as pendentes sem subir o servidor
```

**Para mudar o banco** (nova coluna, índice, ajuste de dados):
1. Altere o model em `models/` (se for o caso).
2. Crie um novo arquivo em `migrations/`, com prefixo de data para manter a ordem, ex.: `2027-01-15-01-coluna-telefone.js`, exportando `async up({ context: { sequelize, queryInterface, models } })`.
3. Se criar uma tabela nova, chame `protectTables(sequelize, ['NovaTabela'])` (de `db/supabase.js`) para bloquear a API pública do Supabase.
4. **Nunca edite uma migração que já foi publicada**: crie outra.

---

## 🧪 Testes

```bash
npm test
```

- **Unitários** (sempre rodam): cálculo de médias e bimestres, CSRF, helpers de segurança e compilação de todas as views.
- **Integração** (`tests/integration.test.js`): sobem o app de verdade contra um Postgres **local** e testam migrações, RLS, login/CSRF, isolamento entre professores, chamada, notas, relatórios e páginas de erro. Só rodam com a variável `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/escola_test npm test
```

> ⚠️ O banco de teste é **apagado** a cada execução. Por segurança, o teste se recusa a rodar se o host não for local.
