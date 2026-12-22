const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');
const { loadNavigation } = require('../middleware/navigation');

const authRoutes = require('./auth');
const classRoutes = require('./classes');
const studentRoutes = require('./students');
const activityRoutes = require('./activities');
const reportRoutes = require('./reports');
const settingsRoutes = require('./settings');

// Rotas públicas (login, cadastro, senha).
router.use('/', authRoutes);

// Daqui para baixo, tudo exige login e recebe os dados do menu lateral.
router.use(requireAuth, loadNavigation);

router.get('/', (req, res) => res.redirect('/dashboard'));
router.use('/', classRoutes);
router.use('/classes/:classId/students', studentRoutes);
router.use('/classes/:classId/activities', activityRoutes);
router.use('/', reportRoutes);
router.use('/settings', settingsRoutes);

module.exports = router;
