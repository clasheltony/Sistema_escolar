const bcrypt = require('bcrypt');
const { Op } = require('sequelize');
const { Bimester, Teacher } = require('../models');
const { dedupeBimesters, ensureBimestersForTeacher, validateBimesterSchedule } = require('../services/bimesters');

exports.getSettings = async (req, res) => {
  try {
    const isSecretaria = req.session.role === 'secretaria';
    const teachers = isSecretaria ? await Teacher.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC']] }) : [];

    const selectedTeacherId = req.query.teacherId || null;
    let bimesters;
    if (isSecretaria && !selectedTeacherId) {
      bimesters = [];
    } else if (isSecretaria) {
      bimesters = await ensureBimestersForTeacher(Bimester, selectedTeacherId);
    } else {
      bimesters = await ensureBimestersForTeacher(Bimester, req.session.teacherId);
    }

    bimesters = dedupeBimesters(bimesters);

    res.render('settings', { teacherName: req.session.teacherName, role: req.session.role, bimesters, teachers, selectedTeacherId, isSecretaria });
  } catch (err) {
    console.error(err);
    res.status(500).send('Erro ao carregar configurações');
  }
};

exports.updatePassword = async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body;

  try {
    const teacher = await Teacher.findByPk(req.session.teacherId);
    if (!teacher) {
      return res.redirect('/login');
    }

    const match = await bcrypt.compare(currentPassword || '', teacher.password);
    if (!match) {
      req.session.flash = { type: 'danger', text: 'Senha atual incorreta.' };
      return res.redirect('/settings');
    }
    if (!newPassword || newPassword.length < 6) {
      req.session.flash = { type: 'danger', text: 'A nova senha deve ter pelo menos 6 caracteres.' };
      return res.redirect('/settings');
    }
    if (newPassword !== confirmPassword) {
      req.session.flash = { type: 'danger', text: 'A confirmação não confere com a nova senha.' };
      return res.redirect('/settings');
    }

    teacher.password = await bcrypt.hash(newPassword, 10);
    await teacher.save();

    req.session.flash = { type: 'success', text: 'Senha alterada com sucesso.' };
    return res.redirect('/settings');
  } catch (err) {
    console.error('Erro ao alterar senha:', err);
    req.session.flash = { type: 'danger', text: 'Erro ao alterar a senha. Tente novamente.' };
    return res.redirect('/settings');
  }
};

exports.updateBimesters = async (req, res) => {
  try {
    const asArray = value => value === undefined ? [] : (Array.isArray(value) ? value : [value]);
    const bimesterIds = asArray(req.body.bimesterIds);
    const startDates = asArray(req.body.startDates);
    const endDates = asArray(req.body.endDates);
    const isSecretaria = req.session.role === 'secretaria';
    const ownerId = isSecretaria ? req.body.teacherId : req.session.teacherId;
    const query = isSecretaria && ownerId ? `?teacherId=${encodeURIComponent(ownerId)}` : '';

    const reject = message => {
      req.session.flash = { type: 'danger', text: message };
      return res.redirect(`/settings${query}`);
    };

    if (!ownerId || !bimesterIds.length || startDates.length !== bimesterIds.length || endDates.length !== bimesterIds.length) {
      return reject('Não foi possível validar os bimestres enviados. Recarregue a página e tente novamente.');
    }
    if (new Set(bimesterIds).size !== bimesterIds.length) {
      return reject('A lista contém bimestres repetidos. Recarregue a página antes de salvar.');
    }

    const configuredBimesters = dedupeBimesters(await Bimester.findAll({ where: { teacherId: ownerId } }));
    const configuredIds = new Set(configuredBimesters.map(bimester => bimester.id));
    if (configuredIds.size !== bimesterIds.length || bimesterIds.some(id => !configuredIds.has(id))) {
      return reject('A lista de bimestres está desatualizada. Recarregue a página antes de salvar.');
    }

    const bimesters = await Bimester.findAll({
      where: { id: { [Op.in]: bimesterIds }, teacherId: ownerId },
      order: [['name', 'ASC']]
    });
    if (bimesters.length !== bimesterIds.length) {
      return reject('Um ou mais bimestres não pertencem ao professor selecionado. Recarregue a página.');
    }

    const schedule = bimesters.map(bimester => {
      const index = bimesterIds.indexOf(bimester.id);
      return { name: bimester.name, startDate: startDates[index], endDate: endDates[index] };
    });
    const validationError = validateBimesterSchedule(schedule);
    if (validationError) return reject(validationError);

    await Bimester.sequelize.transaction(async transaction => {
      for (const bimester of bimesters) {
        const index = bimesterIds.indexOf(bimester.id);
        await bimester.update({ startDate: startDates[index], endDate: endDates[index] }, { transaction });
      }
    });

    req.session.flash = { type: 'success', text: 'Datas dos bimestres salvas com sucesso.' };
    res.redirect(`/settings${query}`);
  } catch (err) {
    console.error(err);
    req.session.flash = { type: 'danger', text: 'Erro ao salvar as datas dos bimestres.' };
    const teacherId = req.session.role === 'secretaria' && req.body.teacherId
      ? `?teacherId=${encodeURIComponent(req.body.teacherId)}` : '';
    res.redirect(`/settings${teacherId}`);
  }
};
