// Física do jogo sem tela (Planck.js): roda igual no Node (robô, testes) e no navegador.
// Unidades: 1 unidade = 1 metro no Planck = 50 px na tela. y para cima. Caçamba com o chão em y = 0.
import { World, Vec2, BoxShape, CircleShape, PolygonShape, EdgeShape, RopeJoint } from '../../vendor/planck.js';
import { CATALOG, bounds } from '../furniture/catalog.js';

export const DT = 1 / 60;
export const BED = { half: 3, wall: 1.2 }; // caçamba de 6 x 1,2
export const ROAD_Y = -1.2; // a rua fica 1,2 abaixo do chão da caçamba
export const SETTLE_MAX = 120; // o próximo móvel aparece quando o anterior para, ou depois de 2 s
export const DROP_GAP = 0.6; // o móvel cai desta altura acima do topo da pilha

// Trajeto de 12 s, velocidade fixa, 3 quebra-molas e uma curva que inclina a caçamba.
export const TRIP = {
  seconds: 12, speed: 3, accel: 0.5,
  // Calibrado no M0 para o robô fazer em média uns 55% dos pontos (faixa aceita: 15% a 70%).
  bumps: [3, 6, 9], bumpHeight: 0.65, bumpTime: 0.18,
  curve: { at: 7.2, angle: (6 * Math.PI) / 180, time: 0.8 },
};

export function createScene() {
  const world = new World({ gravity: Vec2(0, -10) });
  world.createBody().createFixture(new EdgeShape(Vec2(-60, ROAD_Y), Vec2(400, ROAD_Y)), { friction: 0.8 });
  const bed = world.createKinematicBody({ position: Vec2(0, 0) });
  bed.createFixture(new BoxShape(BED.half, 0.1, Vec2(0, -0.1), 0), { friction: 0.7 });
  bed.createFixture(new BoxShape(0.075, BED.wall / 2, Vec2(-BED.half - 0.075, BED.wall / 2), 0), { friction: 0.7 });
  bed.createFixture(new BoxShape(0.075, BED.wall / 2, Vec2(BED.half + 0.075, BED.wall / 2), 0), { friction: 0.7 });
  return { world, bed, items: [], t: 0 };
}

function addBody(scene, item, x, y, angle, vx = 0, vy = 0, w = 0) {
  const def = CATALOG[item];
  const body = scene.world.createDynamicBody({ position: Vec2(x, y), angle, linearVelocity: Vec2(vx, vy), angularVelocity: w });
  for (const p of def.parts) {
    const shape = p.type === 'box' ? new BoxShape(p.w / 2, p.h / 2, Vec2(p.x, p.y), 0)
      : p.type === 'circle' ? new CircleShape(Vec2(p.x, p.y), p.r)
        : new PolygonShape(p.points.map(([px, py]) => Vec2(px, py)));
    body.createFixture(shape, { density: def.density, friction: def.friction, restitution: 0.05 });
  }
  scene.items.push({ item, body });
  return body;
}

// Topo da pilha: o ponto mais alto de qualquer móvel (0 com a caçamba vazia).
export function pileTop(scene) {
  let top = 0;
  for (const { body } of scene.items) {
    for (let f = body.getFixtureList(); f; f = f.getNext()) top = Math.max(top, f.getAABB(0).upperBound.y);
  }
  return top;
}

// Solta o móvel `item` com o centro em `x`, girado `quarterTurns` x 90°, um pouco acima da pilha.
export function drop(scene, item, x, quarterTurns) {
  const b = bounds(CATALOG[item], quarterTurns);
  return addBody(scene, item, x, pileTop(scene) + DROP_GAP - b.y0, (quarterTurns * Math.PI) / 2);
}

export function step(scene) {
  scene.world.step(DT, 8, 3);
  scene.t += DT;
}

// Espera tudo parar (ou 2 s).
export const isCalm = (scene) => scene.items.every(({ body }) => body.getLinearVelocity().length() < 0.05 && Math.abs(body.getAngularVelocity()) < 0.05);
export function settle(scene) {
  for (let i = 0; i < SETTLE_MAX; i++) {
    step(scene);
    if (i >= 10 && isCalm(scene)) return;
  }
}

// Móvel fora da caçamba: abaixo do chão dela ou para fora das paredes (em coordenadas da caçamba).
export function onBed(scene, body) {
  const p = scene.bed.getLocalPoint(body.getPosition());
  return p.y > -0.3 && Math.abs(p.x) < BED.half + 0.3;
}

// Na carga, o que cai no chão é perdido e sai da cena.
export function removeLost(scene) {
  const lost = scene.items.filter(({ body }) => !onBed(scene, body));
  for (const { body } of lost) scene.world.destroyBody(body);
  scene.items = scene.items.filter((it) => !lost.includes(it));
  return lost.map((it) => it.item);
}

// Foto da cena (para o robô testar jogadas sem mexer na cena principal) e cena nova a partir dela.
export const snapshot = (scene) => scene.items.map(({ item, body }) => {
  const p = body.getPosition(), v = body.getLinearVelocity();
  return { item, x: p.x, y: p.y, angle: body.getAngle(), vx: v.x, vy: v.y, w: body.getAngularVelocity() };
});
export function sceneFrom(shot) {
  const scene = createScene();
  for (const s of shot) addBody(scene, s.item, s.x, s.y, s.angle, s.vx, s.vy, s.w);
  return scene;
}

// Velocidade da caçamba no instante t do trajeto: anda, sobe e desce nos quebra-molas, inclina na curva.
function tripVelocity(t) {
  const { speed, accel, bumps, bumpHeight, bumpTime, curve } = TRIP, half = bumpTime / 2;
  let vy = 0, w = 0;
  for (const at of bumps) {
    if (t >= at && t < at + half) vy = bumpHeight / half;
    else if (t >= at + half && t < at + bumpTime) vy = -bumpHeight / half;
  }
  const c = curve.time / 2;
  if (t >= curve.at && t < curve.at + c) w = curve.angle / c;
  else if (t >= curve.at + c && t < curve.at + curve.time) w = -curve.angle / c;
  return { vx: speed * Math.min(1, t / accel), vy, w };
}

// Corda (ajuda, uma vez por rodada): amarra os `n` móveis mais altos ao chão da caçamba, com duas cordas cada.
// O comprimento fica travado no momento de amarrar: o móvel balança, mas não sai voando.
const topOf = (body) => {
  let top = -Infinity;
  for (let f = body.getFixtureList(); f; f = f.getNext()) top = Math.max(top, f.getAABB(0).upperBound.y);
  return top;
};
export function tieTop(scene, n = 3) {
  const chosen = [...scene.items].sort((a, b) => topOf(b.body) - topOf(a.body)).slice(0, n);
  for (const { body } of chosen) {
    const p = scene.bed.getLocalPoint(body.getPosition());
    for (const side of [-1, 1]) {
      const anchor = Vec2(Math.max(-BED.half, Math.min(BED.half, p.x + side * 0.8)), 0);
      scene.world.createJoint(new RopeJoint({ maxLength: Vec2.distance(anchor, p) + 0.05, localAnchorA: anchor, localAnchorB: Vec2(0, 0), collideConnected: true }, scene.bed, body));
    }
  }
  return chosen.map((it) => it.item);
}

// Trajeto em partes, para a tela andar quadro a quadro: começar, um quadro de cada vez, parar.
export const TRIP_FRAMES = Math.round(TRIP.seconds / DT);
export function startTrip(scene) {
  for (const { body } of scene.items) { body.setSleepingAllowed(false); body.setAwake(true); }
}
export function tripFrame(scene, i) {
  const { vx, vy, w } = tripVelocity(i * DT);
  scene.bed.setLinearVelocity(Vec2(vx, vy));
  scene.bed.setAngularVelocity(w);
  step(scene);
  if (i === TRIP_FRAMES - 1) { scene.bed.setLinearVelocity(Vec2(0, 0)); scene.bed.setAngularVelocity(0); }
}
export function runTrip(scene) {
  startTrip(scene);
  for (let i = 0; i < TRIP_FRAMES; i++) tripFrame(scene, i);
}

// Uma rodada inteira: `plays` é a lista de jogadas [x, quarterTurns], uma por móvel da ordem.
// Menos jogadas que móveis = o jogador apertou "Partiu!" antes do fim.
export function playRound(order, plays, { rope = false } = {}) {
  const scene = createScene();
  const lost = [];
  plays.forEach(([x, q], i) => {
    drop(scene, order[i], x, q);
    settle(scene);
    lost.push(...removeLost(scene));
  });
  const loaded = scene.items.map((it) => it.item);
  if (rope) tieTop(scene);
  runTrip(scene);
  const kept = scene.items.filter(({ body }) => onBed(scene, body)).map((it) => it.item);
  const fell = scene.items.filter(({ body }) => !onBed(scene, body)).map((it) => it.item);
  return {
    kept, fell, lost, loaded,
    points: kept.reduce((sum, i) => sum + CATALOG[i].points, 0),
    possible: order.reduce((sum, i) => sum + CATALOG[i].points, 0),
  };
}
