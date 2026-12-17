// Progresso no localStorage. Dentro de iframe ele pode falhar: o jogo segue sem salvar.
const KEY = 'carreto:v1';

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

