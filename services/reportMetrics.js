function calculateBimesterData(attendances, grades) {
  const totalClasses = attendances.length;
  const presentClasses = attendances.filter(item => item.status === 'Presente').length;
  const attendanceRate = totalClasses > 0 ? ((presentClasses / totalClasses) * 100).toFixed(2) : 0;

  let totalVistos = 0;
  let earnedVistos = 0;
  const sums = { avi: 0, pratica: 0, participacao: 0, recuperacao: 0 };
  const counts = { avi: 0, pratica: 0, participacao: 0, recuperacao: 0 };

  for (const grade of grades) {
    if (grade.type === 'Visto') {
      totalVistos++;
      if (grade.status) earnedVistos++;
      continue;
    }
    if (grade.type !== 'Nota') continue;

    let category;
    if (grade.activityName === 'Prova (AVI)') category = 'avi';
    else if (grade.activityName === 'Atividade Prática') category = 'pratica';
    else if (grade.activityName === 'Participação em Aula') category = 'participacao';
    else if (grade.activityName === 'Recuperação') category = 'recuperacao';
    if (!category) continue;

    const value = Number.parseFloat(grade.value);
    if (!Number.isFinite(value)) continue;
    sums[category] += value;
    counts[category]++;
  }

  const notaAVI = Math.round(counts.avi ? sums.avi / counts.avi : 0);
  const notaPratica = Math.round(counts.pratica ? sums.pratica / counts.pratica : 0);
  const notaParticipacao = counts.participacao ? sums.participacao / counts.participacao : 0;
  const notaRecuperacao = counts.recuperacao ? Math.round(sums.recuperacao / counts.recuperacao) : null;
  const notaAVIFinal = notaRecuperacao !== null && notaRecuperacao > notaAVI ? notaRecuperacao : notaAVI;

  const notaFrequencia = (Number.parseFloat(attendanceRate) / 100) * 10;
  const notaVistos = totalVistos ? (earnedVistos / totalVistos) * 10 : 0;
  const avaliacaoContinua = Math.round((notaVistos * 4 + notaParticipacao * 4 + notaFrequencia * 2) / 10);
  const mediaBimestral = Math.round((notaAVIFinal + notaPratica + avaliacaoContinua) / 3);

  return {
    attendanceRate,
    vistoStatus: `${earnedVistos}/${totalVistos}`,
    notaAVI,
    notaPratica,
    avaliacaoContinua,
    notaRecuperacao,
    notaAVIFinal,
    mediaBimestral
  };
}

function calculateBimesterDataByStudent(studentIds, attendances, grades) {
  const byStudent = new Map(studentIds.map(id => [id, { attendances: [], grades: [] }]));
  for (const attendance of attendances) byStudent.get(attendance.studentId)?.attendances.push(attendance);
  for (const grade of grades) byStudent.get(grade.studentId)?.grades.push(grade);
  return new Map([...byStudent].map(([studentId, data]) => [
    studentId,
    calculateBimesterData(data.attendances, data.grades)
  ]));
}

module.exports = { calculateBimesterData, calculateBimesterDataByStudent };
