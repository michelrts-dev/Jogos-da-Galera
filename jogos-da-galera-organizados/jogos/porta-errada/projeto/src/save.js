// Progresso no localStorage. Dentro de iframe ele pode falhar: o jogo segue sem salvar.
const KEY = 'porta-errada:v1';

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

// Mortes por fase ({ "7": 31, ... }): total e pior fase.
export function deathStats(deaths = {}) {
  let total = 0, worst = null;
  for (const [id, n] of Object.entries(deaths)) {
    const count = Number(n) || 0;
    total += count;
    if (count > 0 && (!worst || count > worst.deaths)) worst = { level: Number(id), deaths: count };
  }
  return { total, worst };
}
