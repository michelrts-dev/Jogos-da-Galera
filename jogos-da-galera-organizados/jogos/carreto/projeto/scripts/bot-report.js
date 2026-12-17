// Relatório do robô: gera as rodadas dos próximos dias e imprime a pontuação dele em cada uma.
// Uso: npm run report              (próximos 30 dias, a partir de hoje)
//      npm run build:daily         (365 dias a partir de LAUNCH_DATE, gravados em src/data/daily.js)
import { writeFileSync } from 'node:fs';
import { LAUNCH_DATE } from '../src/config.js';
import { dayNumber, DAY_MS } from '../src/daily.js';
import { makeDailyOrder, encodeOrder } from '../src/sim/bot.js';
import { CATALOG } from '../src/furniture/catalog.js';

const write = process.argv.includes('--write');
const days = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? (write ? 365 : 30));
const first = write ? 1 : Math.max(1, dayNumber());
const t0 = Date.now();
const rows = [];
console.log('#     data        robô   tentativas  móveis');
for (let n = first; n < first + days; n++) {
  const { order, pct, attempt } = makeDailyOrder(n);
  rows.push([encodeOrder(order), Math.round(pct * 100)]);
  const date = new Date(Date.parse(LAUNCH_DATE) + (n - 1) * DAY_MS).toISOString().slice(0, 10);
  console.log(`#${n}`.padEnd(6) + date.padEnd(12) + `${Math.round(pct * 100)}%`.padEnd(7) + String(attempt).padEnd(12) + order.map((i) => CATALOG[i].emoji).join(''));
}
const pcts = rows.map(([, p]) => p);
console.log(`\n${days} dias em ${((Date.now() - t0) / 1000).toFixed(0)} s; robô entre ${Math.min(...pcts)}% e ${Math.max(...pcts)}%, média ${Math.round(pcts.reduce((a, b) => a + b) / pcts.length)}%`);

if (write) {
  const text = `// Gerado por scripts/bot-report.js --write a partir de LAUNCH_DATE = ${LAUNCH_DATE}. Não edite à mão.
// Cada dia: [ordem dos 20 móveis (um dígito hexadecimal por móvel do catálogo), pontuação do robô em %].
export const DAILY = ${JSON.stringify(rows)};
`;
  writeFileSync(new URL('../src/data/daily.js', import.meta.url), text);
  console.log(`gravado src/data/daily.js (${(Buffer.byteLength(text) / 1024).toFixed(1)} KB)`);
}
