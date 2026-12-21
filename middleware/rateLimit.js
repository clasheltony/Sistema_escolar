const { rateLimit } = require('express-rate-limit');

// Limita tentativas nos endpoints públicos de autenticação, para dificultar
// ataques de força bruta (adivinhar senhas) e o envio em massa de e-mails.
function authLimiter({ limit, windowMinutes, view, skipSuccessfulRequests = false }) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      const error = `Muitas tentativas. Aguarde ${windowMinutes} minutos e tente novamente.`;
      res.status(429).render(view, { error, success: null, token: req.params.token || null });
    }
  });
}

module.exports = {
  // No login contam só as tentativas que falharam (status 401): vários professores
  // da mesma escola costumam sair pelo mesmo IP.
  loginLimiter: authLimiter({ limit: 10, windowMinutes: 15, view: 'login', skipSuccessfulRequests: true }),
  registerLimiter: authLimiter({ limit: 5, windowMinutes: 60, view: 'register' }),
  forgotPasswordLimiter: authLimiter({ limit: 5, windowMinutes: 60, view: 'forgot_password' }),
  resetPasswordLimiter: authLimiter({ limit: 10, windowMinutes: 15, view: 'reset_password' })
};
