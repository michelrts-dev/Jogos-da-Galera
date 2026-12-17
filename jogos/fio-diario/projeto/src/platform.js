// O jogo só fala com o portal por aqui.
import name from '../platform.config.js';

export const { hasAds, init, showRewarded, showInterstitial, gameplayStart, gameplayStop, track } = await import(`./platforms/${name}.js`);
