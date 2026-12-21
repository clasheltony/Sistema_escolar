// Erro com status HTTP e mensagem segura para mostrar ao usuário.
// Nos controllers: `throw new HttpError(404, 'Turma não encontrada')`.
// O middleware de erros (middleware/errors.js) transforma em página/JSON.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.expose = true;
  }
}

module.exports = { HttpError };
