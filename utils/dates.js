// Fuso horário da escola. O servidor (Render/Railway) roda em UTC, então
// `new Date().toISOString()` já devolve "amanhã" a partir das 21h em Brasília.
const SCHOOL_TIMEZONE = process.env.SCHOOL_TIMEZONE || 'America/Sao_Paulo';

// Data de hoje (YYYY-MM-DD) no fuso da escola.
function todayISO(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

// Valida uma data no formato YYYY-MM-DD (e que ela exista no calendário).
function isValidDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

module.exports = { SCHOOL_TIMEZONE, todayISO, isValidDateOnly };
