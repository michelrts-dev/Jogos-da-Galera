// Textos de compartilhar (no fim e no meio do caminho) e o envio com as alternativas para iframe.

export function shareText({ t, finished, level, total, worst, url }) {
  const lines = [finished ? t.shareWon(total) : t.shareProgress(level, total)];
  if (worst) lines.push(t.shareWorst(worst.level, worst.deaths));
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
