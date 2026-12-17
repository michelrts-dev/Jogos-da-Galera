// Sem portal: nada a iniciar, eventos só no console, anúncio recompensado simulado por um diálogo.
import { t } from '../strings.js';
import { SIMULATE_ADS } from '../../platform.config.js';

// Sem portal não há anúncio de verdade; o jogo só fala em anúncio quando ele aparece.
export const hasAds = SIMULATE_ADS;

export async function init() {}
export function gameplayStart() {}
export function gameplayStop() {}

export function track(event, data = {}) {
  console.debug('[track]', event, data);
}

export function showRewarded(placement) {
  if (!SIMULATE_ADS) return Promise.resolve(true);
  return new Promise((resolve) => {
    const d = document.createElement('dialog'), form = document.createElement('form'), p = document.createElement('p');
    const button = (value, text) => Object.assign(document.createElement('button'), { value, textContent: text });
    form.method = 'dialog';
    p.textContent = t.fakeAd;
    form.append(p, button('yes', t.watch), button('no', t.cancel));
    d.className = 'fake-ad';
    d.dataset.placement = placement;
    d.append(form);
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    document.body.append(d);
    d.showModal();
  });
}

export async function showInterstitial(placement) {
  console.debug('[interstitial]', placement);
}
