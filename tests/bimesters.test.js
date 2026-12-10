const test = require('node:test');
const assert = require('node:assert/strict');
const { Op } = require('sequelize');
const {
  DEFAULT_BIMESTERS,
  buildDateFilter,
  dedupeBimesters,
  getBimesterByNumber,
  validateBimesterSchedule
} = require('../services/bimesters');
const { calculateBimesterDataByStudent } = require('../services/reportMetrics');

test('the default school calendar is valid and has no overlapping periods', () => {
  assert.equal(validateBimesterSchedule(DEFAULT_BIMESTERS), null);
});

test('a schedule cannot be saved with a missing or invalid date', () => {
  const schedule = DEFAULT_BIMESTERS.map(item => ({ ...item }));
  schedule[3].endDate = '';
  assert.match(validateBimesterSchedule(schedule), /4º Bimestre/);
  schedule[3].endDate = '2026-02-30';
  assert.match(validateBimesterSchedule(schedule), /4º Bimestre/);
});

test('a bimester cannot end before it starts', () => {
  const schedule = DEFAULT_BIMESTERS.map(item => ({ ...item }));
  schedule[2].endDate = '2026-07-01';
  assert.match(validateBimesterSchedule(schedule), /posterior/);
});

test('periods that share a day are rejected as overlapping', () => {
  const schedule = DEFAULT_BIMESTERS.map(item => ({ ...item }));
  schedule[0].endDate = schedule[1].startDate;
  assert.match(validateBimesterSchedule(schedule), /sobrepostos/);
});

test('a partially configured period uses its available date bound', () => {
  const filter = buildDateFilter('2026-10-13', null);
  assert.deepEqual(filter.date[Op.gte], '2026-10-13');
  assert.equal(filter.date[Op.lte], undefined);
});

test('duplicate bimesters collapse to the copy with configured dates', () => {
  const entries = [
    { id: 'empty', name: '3º Bimestre', teacherId: 'teacher-1', startDate: null, endDate: null },
    { id: 'valid', name: '3º Bimestre', teacherId: 'teacher-1', startDate: '2026-07-24', endDate: '2026-10-05' },
    { id: 'other-teacher', name: '3º Bimestre', teacherId: 'teacher-2', startDate: null, endDate: null }
  ];
  const unique = dedupeBimesters(entries);
  assert.equal(unique.length, 2);
  assert.equal(getBimesterByNumber(unique, 3).id, 'valid');
});

test('batched report aggregation keeps each student data separate', () => {
  const results = calculateBimesterDataByStudent(
    ['s1', 's2'],
    [
      { studentId: 's1', status: 'Presente' },
      { studentId: 's1', status: 'Ausente' },
      { studentId: 's2', status: 'Presente' }
    ],
    [
      { studentId: 's1', type: 'Nota', activityName: 'Prova (AVI)', value: 8 },
      { studentId: 's2', type: 'Nota', activityName: 'Prova (AVI)', value: 4 }
    ]
  );
  assert.equal(results.get('s1').attendanceRate, '50.00');
  assert.equal(results.get('s2').attendanceRate, '100.00');
  assert.equal(results.get('s1').notaAVI, 8);
  assert.equal(results.get('s2').notaAVI, 4);
});
