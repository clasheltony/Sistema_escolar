const { todayISO } = require('./dates');

// Serializa um valor para ser inserido com segurança dentro de um <script>.
// JSON.stringify sozinho não basta: um nome como "</script><script>..." fecharia
// a tag e executaria código. Escapamos <, >, & e os separadores de linha U+2028/9.
function jsonForScript(value) {
  return JSON.stringify(value === undefined ? null : value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

// Aceita apenas cores no formato #rrggbb (evita injeção de CSS em atributos style).
const COLOR_RE = /^#[0-9a-f]{6}$/i;
function safeColor(value) {
  return typeof value === 'string' && COLOR_RE.test(value) ? value : null;
}

module.exports = { jsonForScript, safeColor, todayISO, COLOR_RE };
