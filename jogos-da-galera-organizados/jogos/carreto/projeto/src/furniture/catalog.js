// Os 15 móveis como dados. Medidas em unidades (1 unidade = 50 px), y para cima, origem no centro do móvel.
// Cada móvel é feito só de partes convexas: caixa (box), círculo (circle) ou polígono convexo (poly, anti-horário).
// points: 1 a 5 pelo tamanho e pela dificuldade de empilhar. emoji: usado no texto de compartilhar.
const box = (w, h, x = 0, y = 0) => ({ type: 'box', w, h, x, y });
const circle = (r, x = 0, y = 0) => ({ type: 'circle', r, x, y });
const poly = (...points) => ({ type: 'poly', points });

export const CATALOG = [
  { id: 'sofa', emoji: '🛋️', points: 4, density: 0.6, friction: 0.8, color: '#c0504d',
    parts: [box(2.0, 0.45, 0, -0.15), box(0.3, 0.45, -0.85, 0.3), box(0.2, 0.2, 0.9, 0.175)] },
  { id: 'fridge', emoji: '🧊', points: 5, density: 1.2, friction: 0.5, color: '#e8eef2', parts: [box(0.8, 1.8)] },
  { id: 'mattress', emoji: '🛏️', points: 3, density: 0.3, friction: 0.9, color: '#9fc5e8', parts: [box(2.0, 0.3)] },
  { id: 'chair', emoji: '🪑', points: 1, density: 0.6, friction: 0.6, color: '#a0522d',
    parts: [box(0.5, 0.08, 0, 0), box(0.06, 0.45, -0.22, -0.26), box(0.06, 0.45, 0.22, -0.26), box(0.06, 0.5, -0.22, 0.29)] },
  { id: 'table', emoji: '🍽️', points: 2, density: 0.6, friction: 0.6, color: '#8b5a2b',
    parts: [box(1.4, 0.08, 0, 0.31), box(0.08, 0.62, -0.6, -0.04), box(0.08, 0.62, 0.6, -0.04)] },
  { id: 'tv', emoji: '📺', points: 3, density: 0.8, friction: 0.5, color: '#2b2b2b', parts: [box(1.1, 0.65, 0, 0.04), box(0.4, 0.08, 0, -0.33)] },
  { id: 'fan', emoji: '🌀', points: 2, density: 0.5, friction: 0.6, color: '#5dade2',
    parts: [box(0.4, 0.06, 0, -0.5), box(0.06, 0.8, 0, -0.07), circle(0.25, 0, 0.3)] },
  { id: 'washer', emoji: '🫧', points: 4, density: 1.4, friction: 0.6, color: '#f4f6f7', parts: [box(0.7, 0.85)] },
  { id: 'bike', emoji: '🚲', points: 3, density: 0.4, friction: 0.7, color: '#27ae60',
    parts: [circle(0.3, -0.5, -0.1), circle(0.3, 0.5, -0.1), box(1.0, 0.08, 0, 0.2)] },
  { id: 'plant', emoji: '🪴', points: 2, density: 0.7, friction: 0.7, color: '#2e8b57',
    parts: [poly([-0.2, -0.3], [0.2, -0.3], [0.25, 0.15], [-0.25, 0.15]), circle(0.28, 0, 0.35)] },
  { id: 'wardrobe', emoji: '🚪', points: 5, density: 0.8, friction: 0.6, color: '#b9770e', parts: [box(1.2, 2.0)] },
  { id: 'box', emoji: '📦', points: 1, density: 0.3, friction: 0.8, color: '#d4a373', parts: [box(0.6, 0.5)] },
  { id: 'gas', emoji: '🧯', points: 2, density: 1.0, friction: 0.5, color: '#e74c3c', parts: [box(0.35, 0.45, 0, -0.05), circle(0.17, 0, 0.2)] },
  { id: 'cage', emoji: '🐦', points: 3, density: 0.3, friction: 0.6, color: '#f1c40f', parts: [box(0.5, 0.45, 0, -0.1), circle(0.25, 0, 0.12)] },
  { id: 'tub', emoji: '🪣', points: 3, density: 1.0, friction: 0.6, color: '#7fb3d5', parts: [box(0.5, 0.7)] },
];

// Caixa que envolve todas as partes, já girada `quarterTurns` x 90° (anti-horário): usada para saber largura e altura.
export function bounds(item, quarterTurns = 0) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const q = ((quarterTurns % 4) + 4) % 4;
  const turn = (x, y) => [[x, y], [-y, x], [-x, -y], [y, -x]][q];
  for (const p of item.parts) {
    const pts = p.type === 'box'
      ? [[p.x - p.w / 2, p.y - p.h / 2], [p.x + p.w / 2, p.y - p.h / 2], [p.x + p.w / 2, p.y + p.h / 2], [p.x - p.w / 2, p.y + p.h / 2]]
      : p.type === 'circle'
        ? [[p.x - p.r, p.y - p.r], [p.x + p.r, p.y + p.r], [p.x - p.r, p.y + p.r], [p.x + p.r, p.y - p.r]]
        : p.points;
    for (const [px, py] of pts) {
      const [x, y] = turn(px, py);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}
