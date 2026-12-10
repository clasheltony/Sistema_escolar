const { Op } = require('sequelize');

const SCHOOL_YEAR = Number(process.env.SCHOOL_YEAR) || new Date().getFullYear();
const DEFAULT_BIMESTERS = [
  { name: '1º Bimestre', start: '02-10', end: '04-23' },
  { name: '2º Bimestre', start: '04-24', end: '07-23' },
  { name: '3º Bimestre', start: '07-24', end: '10-05' },
  { name: '4º Bimestre', start: '10-06', end: '12-17' }
].map(({ name, start, end }) => ({
  name,
  startDate: `${SCHOOL_YEAR}-${start}`,
  endDate: `${SCHOOL_YEAR}-${end}`
}));

function bimesterNumber(name) {
  const match = String(name).match(/^(\d+)\s*(?:º|°|o)/i);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

function dedupeBimesters(bimesters) {
  const unique = new Map();
  for (const bimester of bimesters) {
    const key = `${bimester.teacherId}:${bimester.name}`;
    const current = unique.get(key);
    const completeness = item => Number(Boolean(item.startDate)) + Number(Boolean(item.endDate));
    if (!current || completeness(bimester) > completeness(current)) unique.set(key, bimester);
  }
  return [...unique.values()].sort((a, b) =>
    (a.teacherId || '').localeCompare(b.teacherId || '') ||
    bimesterNumber(a.name) - bimesterNumber(b.name) ||
    String(a.name).localeCompare(String(b.name))
  );
}

function getBimesterByNumber(bimesters, number) {
  return bimesters.find(bimester => bimesterNumber(bimester.name) === number);
}

function buildDateFilter(startDate, endDate) {
  const date = {};
  if (startDate && endDate) date[Op.between] = [startDate, endDate];
  else if (startDate) date[Op.gte] = startDate;
  else if (endDate) date[Op.lte] = endDate;
  return Reflect.ownKeys(date).length ? { date } : {};
}

function isValidDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateBimesterSchedule(bimesters) {
  if (!bimesters.length) return 'Nenhum bimestre foi enviado para salvar.';
  for (const bimester of bimesters) {
    if (!isValidDateOnly(bimester.startDate) || !isValidDateOnly(bimester.endDate)) {
      return `Preencha datas válidas de início e término para o ${bimester.name}.`;
    }
    if (bimester.startDate > bimester.endDate) {
      return `A data de término do ${bimester.name} precisa ser igual ou posterior à data de início.`;
    }
  }

  const ordered = [...bimesters].sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (let i = 1; i < ordered.length; i++) {
    if (ordered[i].startDate <= ordered[i - 1].endDate) {
      return `${ordered[i - 1].name} e ${ordered[i].name} têm períodos sobrepostos.`;
    }
  }
  return null;
}

async function ensureBimestersForTeacher(Bimester, teacherId) {
  if (!teacherId) return [];
  for (const defaults of DEFAULT_BIMESTERS) {
    await Bimester.findOrCreate({
      where: { teacherId, name: defaults.name },
      defaults: { ...defaults, teacherId }
    });
  }
  return dedupeBimesters(await Bimester.findAll({ where: { teacherId } }));
}

module.exports = {
  DEFAULT_BIMESTERS,
  buildDateFilter,
  dedupeBimesters,
  ensureBimestersForTeacher,
  getBimesterByNumber,
  validateBimesterSchedule
};
