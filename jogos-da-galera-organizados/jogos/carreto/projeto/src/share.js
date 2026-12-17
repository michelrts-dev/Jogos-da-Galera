// Texto do resultado (formato do brief) e envio com as alternativas para iframe.
import { CATALOG } from './furniture/catalog.js';

// 🛻 Carreto #12: cheguei com 14 de 20 móveis (52 pts) / emojis do que chegou / o móvel mais valioso que caiu.
export function shareText({ t, number, kept, total, points, fallen, url }) {
  const worst = fallen.reduce((best, i) => (best === null || CATALOG[i].points > CATALOG[best].points ? i : best), null);
  const lines = [
    t.shareHead(number, kept.length, total, points),
    `${kept.map((i) => CATALOG[i].emoji).join('')} ${worst === null ? t.nothingFell : t.fellOnStreet(t.items[CATALOG[worst].id])}`,
  ];
  if (url) lines.push(url);
  return lines.join('\n');
}

// Consulta a política do iframe antes de tentar: a tentativa bloqueada vira erro no console do portal.
const allowed = (feature) => !document.featurePolicy || document.featurePolicy.allowsFeature(feature);

// Tenta compartilhar, depois copiar; 'manual' pede para a tela mostrar o texto para copiar à mão.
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
