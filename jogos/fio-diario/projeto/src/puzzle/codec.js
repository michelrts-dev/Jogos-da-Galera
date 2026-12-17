// Formato compacto: tamanho (1 dígito) + cada ponta como 2 dígitos em base 36, par a par.
// Ex.: "5000400140..." = 5x5, par 0 nas células 0 e 4, par 1 em 1 e 40...
export function encode({ n, pairs }) {
  return n + pairs.flat().map((c) => c.toString(36).padStart(2, '0')).join('');
}

export function decode(s) {
  const n = Number(s[0]), cells = [];
  for (let i = 1; i < s.length; i += 2) cells.push(parseInt(s.slice(i, i + 2), 36));
  const pairs = [];
  for (let i = 0; i < cells.length; i += 2) pairs.push([cells[i], cells[i + 1]]);
  return { n, pairs };
}
