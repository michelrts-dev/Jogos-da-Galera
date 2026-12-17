// Progresso no localStorage. Dentro de iframe ele pode falhar: o jogo segue sem salvar.
const KEY = 'fio:v1';

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && typeof s === 'object' ? s : {};
  } catch {
    return {};
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // sem armazenamento: segue sem salvar
  }
}

// Sequência de dias seguidos ao resolver o puzzle `number`.
export const streakAfterSolve = (streak, lastSolved, number) =>
  lastSolved === number ? streak : lastSolved === number - 1 ? streak + 1 : 1;

// Sequência que ainda vale hoje (perdeu um dia, zerou).
export const currentStreak = (streak, lastSolved, today) => (lastSolved >= today - 1 ? streak : 0);
