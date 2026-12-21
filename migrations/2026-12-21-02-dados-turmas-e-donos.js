// Migração de dados antigos (antes ficava no app.js e rodava a cada início):
// 1) cria Turmas a partir dos nomes das Classes, para bancos anteriores ao
//    conceito de Turma;
// 2) atribui dono (teacherId) às turmas/séries criadas antes do isolamento
//    por professor. Em bancos já migrados não altera nada.
module.exports = {
  async up({ context: { models } }) {
    const { Class, Turma, Serie, Teacher } = models;

    const classCount = await Class.count();
    if (classCount > 0) {
      const turmaCount = await Turma.count();
      if (turmaCount === 0) {
        const classes = await Class.findAll({ group: ['name'], attributes: ['name'] });
        for (const c of classes) {
          if (c.name) {
            const turma = await Turma.create({ name: c.name });
            await Class.update({ turmaId: turma.id }, { where: { name: c.name, turmaId: null } });
          }
        }
        console.log('[migração] Turmas migradas dos dados existentes');
      }
    }

    // Atribui dono (teacherId) as turmas/series que ainda nao tem, com base nas
    // turmas-com-disciplina (Classes). Ajuda a migrar dados criados antes do
    // isolamento. Idempotente: depois da primeira execucao nao sobra nada sem dono.
    const semDonoTurmas = await Turma.count({ where: { teacherId: null } });
    const semDonoSeries = await Serie.count({ where: { teacherId: null } });
    if (semDonoTurmas > 0 || semDonoSeries > 0) {
      const classes = await Class.findAll({ attributes: ['turmaId', 'teacherId'] });
      const contagemPorProfessor = {};
      const donosPorTurma = {};
      for (const c of classes) {
        if (!c.teacherId) continue;
        contagemPorProfessor[c.teacherId] = (contagemPorProfessor[c.teacherId] || 0) + 1;
        if (c.turmaId) {
          donosPorTurma[c.turmaId] = donosPorTurma[c.turmaId] || {};
          donosPorTurma[c.turmaId][c.teacherId] = (donosPorTurma[c.turmaId][c.teacherId] || 0) + 1;
        }
      }

      // Professor "principal" = o que possui mais turmas-com-disciplina.
      let principal = null;
      let maior = 0;
      for (const [id, n] of Object.entries(contagemPorProfessor)) {
        if (n > maior) { maior = n; principal = id; }
      }
      if (!principal) {
        const primeiro = await Teacher.findOne({ order: [['createdAt', 'ASC']] });
        principal = primeiro ? primeiro.id : null;
      }

      if (principal) {
        const escolherDono = (mapa) => {
          const ordenado = Object.entries(mapa).sort((a, b) => b[1] - a[1]);
          return ordenado.length ? ordenado[0][0] : principal;
        };

        for (const t of await Turma.findAll({ where: { teacherId: null } })) {
          const dono = donosPorTurma[t.id] ? escolherDono(donosPorTurma[t.id]) : principal;
          await t.update({ teacherId: dono });
        }

        for (const s of await Serie.findAll({ where: { teacherId: null } })) {
          const turmas = await Turma.findAll({ where: { serieId: s.id }, attributes: ['teacherId'] });
          const contagem = {};
          turmas.forEach(t => { if (t.teacherId) contagem[t.teacherId] = (contagem[t.teacherId] || 0) + 1; });
          const dono = Object.keys(contagem).length ? escolherDono(contagem) : principal;
          await s.update({ teacherId: dono });
        }
        console.log(`[migração] Turmas e séries antigas atribuídas aos professores (total: ${semDonoTurmas} turmas, ${semDonoSeries} séries)`);
      }
    }
  }
};
