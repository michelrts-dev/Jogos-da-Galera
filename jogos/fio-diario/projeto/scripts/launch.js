// Trava a data de lançamento (o puzzle #1) e deixa os zips prontos para enviar.
// Uso, no dia de postar: npm run launch            (usa a data de hoje)
//                         npm run launch -- 2027-02-10
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
const date = process.argv[2] ?? today;

const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
if (!real) {
  console.error(`data inválida: ${date} (use AAAA-MM-DD)`);
  process.exit(1);
}
// Data futura quebra o jogo: até ela chegar, o puzzle do dia fica parado no #1.
if (date > today) {
  console.error(`${date} ainda não chegou. Rode este comando no dia de postar (sem data, ele usa hoje).`);
  process.exit(1);
}

const config = new URL('../src/config.js', import.meta.url);
const before = readFileSync(config, 'utf8');
if (!/LAUNCH_DATE = '[^']*'/.test(before)) {
  console.error('não achei LAUNCH_DATE em src/config.js');
  process.exit(1);
}
writeFileSync(config, before.replace(/LAUNCH_DATE = '[^']*'/, `LAUNCH_DATE = '${date}'`));
console.log(`LAUNCH_DATE = ${date}: o puzzle #1 é desse dia. Gerando os puzzles (uns 3 minutos)...`);
for (const cmd of ['npm run build:puzzles', 'npm test', 'npm run package']) execSync(cmd, { stdio: 'inherit' });
console.log(`\nPronto: zips em dist/ com o puzzle #1 em ${date}.`);
