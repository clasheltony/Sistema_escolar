const test = require('node:test');
const assert = require('node:assert/strict');
const { ACTIVITY, NOTA_ACTIVITIES, categoryOf, needsRecuperacao } = require('../services/gradeRules');

const nota = (activityName, value) => ({ type: 'Nota', activityName, value: String(value) });

test('cada atividade do formulário tem uma categoria de cálculo', () => {
  for (const name of NOTA_ACTIVITIES) assert.ok(categoryOf(name), name);
  assert.equal(categoryOf('Atividade inventada'), null);
});

test('recuperação: média da AVI arredondada abaixo de 6', () => {
  assert.equal(needsRecuperacao([nota(ACTIVITY.AVI, 5.4)]), true);
  assert.equal(needsRecuperacao([nota(ACTIVITY.AVI, 5.5)]), false, '5,5 arredonda para 6');
  assert.equal(needsRecuperacao([nota(ACTIVITY.AVI, 4), nota(ACTIVITY.AVI, 8)]), false);
});

test('recuperação: nota de Recuperação lançada mantém o aluno na lista', () => {
  assert.equal(needsRecuperacao([nota(ACTIVITY.AVI, 9), nota(ACTIVITY.RECUPERACAO, 7)]), true);
});

test('recuperação: sem AVI e sem Recuperação, o aluno não aparece', () => {
  assert.equal(needsRecuperacao([]), false);
  assert.equal(needsRecuperacao([nota(ACTIVITY.PRATICA, 2), { type: 'Visto', activityName: 'Tarefa', status: false }]), false);
});
