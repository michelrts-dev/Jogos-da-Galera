// Uma cor por emoji; só existem 9 quadrados coloridos, e as cores 8 e 9 (só no 9x9) usam ⬜.
export const SQUARES = ['🟥', '🟦', '🟩', '🟨', '🟪', '🟧', '🟫', '⬛', '⬜', '⬜'];

export const fmt = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// Resultado sem revelar a solução: cores na ordem em que o jogador ligou, cortes, dicas e sequência.
export function shareText({ title, number, ms, cuts, hints, order, streak, streakLabel, url }) {
  const lines = [`${title} #${number} 🧵 ${fmt(ms)} ✂️${cuts}${hints ? ` 💡x${hints}` : ''}`, order.map((c) => SQUARES[c]).join('')];
  if (streak > 1) lines.push(`🔥 ${streakLabel(streak)}`);
  if (url) lines.push(url);
  return lines.join('\n');
}

// Consulta a política do iframe antes de tentar: a tentativa bloqueada vira erro no console do portal.
// Navegadores sem essa consulta (Safari, Firefox) simplesmente tentam.
const allowed = (feature) => !document.featurePolicy || document.featurePolicy.allowsFeature(feature);

// Tenta compartilhar, depois copiar. Dentro do iframe dos portais as duas podem ser bloqueadas:
// 'manual' pede para a tela mostrar o texto para o jogador copiar à mão.
export async function share(text) {
  try {
    if (navigator.share && allowed('web-share')) {
      await navigator.share({ text });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
  }
  if (!navigator.clipboard || !allowed('clipboard-write')) return 'manual';
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'manual';
  }
}
