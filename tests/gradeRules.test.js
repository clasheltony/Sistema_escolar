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

const { studentStatus } = require('../services/gradeRules');

test('aprovação depende só da nota; frequência baixa marca infrequente sem reprovar', () => {
  assert.deepEqual(studentStatus({ average: 7, attendancePercent: 50, totalClasses: 20 }), { approved: true, infrequent: true });
  assert.deepEqual(studentStatus({ average: 5, attendancePercent: 100, totalClasses: 20 }), { approved: false, infrequent: false });
  assert.deepEqual(studentStatus({ average: 6, attendancePercent: '75.00', totalClasses: 20 }), { approved: true, infrequent: false });
  assert.equal(studentStatus({ average: 6, attendancePercent: '74.99', totalClasses: 20 }).infrequent, true);
});

test('sem aulas registradas no período o aluno não é marcado como infrequente', () => {
  assert.equal(studentStatus({ average: 8, attendancePercent: 0, totalClasses: 0 }).infrequent, false);
});
