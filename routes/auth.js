const express = require('express');
const router = express.Router();
const authController = require('../controllers/AuthController');
const {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter
} = require('../middleware/rateLimit');

// Login / logout
router.get('/login', authController.getLogin);
router.post('/login', loginLimiter, authController.postLogin);
// Logout por POST (com token CSRF): um link/imagem de outro site não consegue deslogar o usuário.
router.post('/logout', authController.logout);
router.get('/logout', (req, res) => res.redirect(req.session.teacherId ? '/dashboard' : '/login'));

// Cadastro público com confirmação de e-mail
router.get('/register', authController.getRegister);
router.post('/register', registerLimiter, authController.postRegister);
router.get('/verify-email/:token', authController.verifyEmail);

// Esqueci a senha / redefinição por e-mail
router.get('/forgot-password', authController.getForgotPassword);
router.post('/forgot-password', forgotPasswordLimiter, authController.postForgotPassword);
router.get('/reset-password/:token', authController.getResetPassword);
router.post('/reset-password/:token', resetPasswordLimiter, authController.postResetPassword);

module.exports = router;
