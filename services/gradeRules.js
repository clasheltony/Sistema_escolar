// Regras de avaliação da escola, num único lugar.
//
// As notas do tipo "Nota" são classificadas pelo nome da atividade. Os nomes
// abaixo são os que aparecem no formulário de lançamento (activities.ejs) e
// que já estão gravados no banco: alterar um texto aqui exige migrar os dados.
const ACTIVITY = Object.freeze({
  AVI: 'Prova (AVI)',
  PRATICA: 'Atividade Prática',
  PARTICIPACAO: 'Participação em Aula',
  RECUPERACAO: 'Recuperação'
});

// Ordem em que aparecem no formulário de lançamento de notas.
const NOTA_ACTIVITIES = Object.freeze([ACTIVITY.AVI, ACTIVITY.PRATICA, ACTIVITY.PARTICIPACAO, ACTIVITY.RECUPERACAO]);

const CATEGORY_BY_ACTIVITY = Object.freeze({
  [ACTIVITY.AVI]: 'avi',
  [ACTIVITY.PRATICA]: 'pratica',
  [ACTIVITY.PARTICIPACAO]: 'participacao',
  [ACTIVITY.RECUPERACAO]: 'recuperacao'
});

// Nota mínima (após arredondamento) para não ficar em recuperação na AVI.
const PASSING_GRADE = 6;

function categoryOf(activityName) {
  return CATEGORY_BY_ACTIVITY[activityName] || null;
}

function average(values) {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

// Valores numéricos das notas de uma categoria ('avi', 'recuperacao', ...).
function notaValues(grades, category) {
  return grades
    .filter(g => g.type === 'Nota' && categoryOf(g.activityName) === category)
    .map(g => Number.parseFloat(g.value))
    .filter(Number.isFinite);
}

// O aluno está em recuperação no período se a média arredondada da AVI ficou
// abaixo da nota mínima, ou se já tem alguma nota de Recuperação lançada.
function needsRecuperacao(grades) {
  const avi = notaValues(grades, 'avi');
  const notaAVI = avi.length ? Math.round(average(avi)) : null;
  const hasRecuperacao = notaValues(grades, 'recuperacao').length > 0;
  return (notaAVI !== null && notaAVI < PASSING_GRADE) || hasRecuperacao;
}

module.exports = { ACTIVITY, NOTA_ACTIVITIES, PASSING_GRADE, categoryOf, needsRecuperacao };
