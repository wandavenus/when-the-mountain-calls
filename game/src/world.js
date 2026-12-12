// world.js — builds the seeded mountain pass: nine connected regions in
// a 3x3 grid (numbered like a numpad, 1 trailhead bottom-left to 9 the
// summit top-right), one quest for the seed, a true clue, gear placed
// where it gates the danger ahead, and the storm that changes the pass
// for the walk home.

import { Rng } from './rng.js';

export const RW = 18; // region width in tiles
export const RH = 12; // region height in tiles
export const W = RW * 3;
export const H = RH * 3;

export const REGIONS = {
  1: { name: 'Trailhead Pines', biome: 'pines' },
  2: { name: 'Wolfwood', biome: 'pines' },
  3: { name: 'Frozen Tarn', biome: 'ice' },
  4: { name: 'Scree Fields', biome: 'scree' },
  5: { name: 'Lantern Cave', biome: 'cave' },
  6: { name: 'Shrine of Bells', biome: 'shrine' },
  7: { name: 'Glacier Tongue', biome: 'glacier' },
  8: { name: 'Storm Ridge', biome: 'ridge' },
  9: { name: 'The Summit', biome: 'summit' },
};

export function regionOf(x, y) {
  const rx = Math.min(2, Math.floor(x / RW));
  const ry = Math.min(2, Math.floor(y / RH));
  return (2 - ry) * 3 + rx + 1;
}

export function regionOrigin(n) {
  const rx = (n - 1) % 3;
  const ry = 2 - Math.floor((n - 1) / 3);
  return { x: rx * RW, y: ry * RH };
}

// Tiles that block movement outright. Crevasses are handled by gear
// (a rope crosses them), ice and scree by sliding.
export const SOLID = new Set(['#', 'T', 'o', '%']);

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < W && y < H;
}

const RELICS = ['Sunken Bell', 'First Compass', 'Ember Crown', 'Pilgrim\'s Astrolabe', 'Heart of the Pass'];
const BEASTS = ['Old One-Eye', 'the White Hunger', 'Mother of Avalanches', 'the Bell-Eater'];

function scatter(rng, grid, n, put) {
  const { x: ox, y: oy } = regionOrigin(n);
  for (let y = oy + 1; y < oy + RH - 1; y++) {
    for (let x = ox + 1; x < ox + RW - 1; x++) {
      const t = put(x, y);
      if (t) grid[y][x] = t;
    }
  }
}

function fillBiome(rng, grid, n) {
  const biome = REGIONS[n].biome;
  scatter(rng, grid, n, () => {
    const r = rng.next();
    switch (biome) {
      case 'pines': return r < 0.16 ? 'T' : r < 0.24 ? ',' : r < 0.27 ? 'o' : '.';
      case 'ice': return r < 0.62 ? '~' : r < 0.68 ? ':' : r < 0.71 ? 'o' : '.';
      case 'scree': return r < 0.34 ? '^' : r < 0.44 ? 'o' : r < 0.5 ? ':' : '.';
      case 'cave': return r < 0.2 ? '#' : r < 0.26 ? 'o' : '.';
      case 'shrine': return r < 0.08 ? 'T' : r < 0.14 ? ',' : '.';
      case 'glacier': return r < 0.55 ? '~' : r < 0.62 ? ':' : r < 0.65 ? 'C' : '.';
      case 'ridge': return r < 0.18 ? '^' : r < 0.3 ? ':' : r < 0.34 ? 'o' : '.';
      case 'summit': return r < 0.4 ? ':' : r < 0.46 ? 'o' : '.';
      default: return '.';
    }
  });
}

// Carve gate openings in the rock borders between neighbouring regions.
// Returns the gate tiles so the storm can later drift some of them shut.
function carveGates(rng, grid) {
  const gates = [];
  for (let n = 1; n <= 9; n++) {
    const { x: ox, y: oy } = regionOrigin(n);
    const rx = (n - 1) % 3;
    const ry = 2 - Math.floor((n - 1) / 3);
    if (rx < 2) { // gate east into n+1
      const gy = oy + rng.int(3, RH - 4);
      grid[gy][ox + RW - 1] = '=';
      grid[gy][ox + RW] = '=';
      gates.push({ x: ox + RW - 1, y: gy, between: [n, n + 1] });
    }
    if (ry > 0) { // gate north into n+3
      const gx = ox + rng.int(3, RW - 4);
      grid[oy][gx] = '=';
      grid[oy - 1][gx] = '=';
      gates.push({ x: gx, y: oy, between: [n, n + 3] });
    }
  }
  return gates;
}

function reachable(grid, sx, sy) {
  const seen = new Set([sy * W + sx]);
  const stack = [[sx, sy]];
  while (stack.length) {
    const [x, y] = stack.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny) || seen.has(ny * W + nx)) continue;
      if (SOLID.has(grid[ny][nx])) continue;
      seen.add(ny * W + nx);
      stack.push([nx, ny]);
    }
  }
  return seen;
}

// If a tile the run depends on is walled off, carve an L corridor to it.
function ensureReachable(grid, from, targets) {
  for (const t of targets) {
    let seen = reachable(grid, from.x, from.y);
    if (seen.has(t.y * W + t.x)) continue;
    let { x, y } = t;
    while (x !== from.x) { grid[y][x] = '.'; x += Math.sign(from.x - x); }
    while (y !== from.y) { grid[y][x] = '.'; y += Math.sign(from.y - y); }
    grid[t.y][t.x] = grid[t.y][t.x] === '#' ? '.' : grid[t.y][t.x];
    seen = reachable(grid, from.x, from.y);
    if (!seen.has(t.y * W + t.x)) grid[t.y][t.x] = '.';
  }
}

function openTileIn(rng, grid, n, avoid) {
  const { x: ox, y: oy } = regionOrigin(n);
  for (let tries = 0; tries < 200; tries++) {
    const x = ox + rng.int(1, RW - 2);
    const y = oy + rng.int(1, RH - 2);
    if (SOLID.has(grid[y][x]) || grid[y][x] === 'C' || grid[y][x] === '~') continue;
    if (avoid.some((a) => a.x === x && a.y === y)) continue;
    return { x, y };
  }
  return { x: ox + 2, y: oy + 2 };
}

export const GEAR = {
  crampons: { glyph: 'c', name: 'crampons', hint: 'ice holds you' },
  lantern: { glyph: 'L', name: 'storm lantern', hint: 'the cave is lit' },
  cloak: { glyph: 'k', name: 'warm cloak', hint: 'cold cannot bite' },
  rope: { glyph: 'r', name: 'climbing rope', hint: 'cross crevasses' },
  bell: { glyph: 'b', name: 'silver bell', hint: 'wraiths keep off' },
};

export function buildWorld(seedText) {
  const rng = new Rng(seedText);
  const grid = Array.from({ length: H }, () => Array(W).fill('.'));

  for (let n = 1; n <= 9; n++) fillBiome(rng, grid, n);
  // Rock borders around every region; gates are carved through them.
  for (let n = 1; n <= 9; n++) {
    const { x: ox, y: oy } = regionOrigin(n);
    for (let x = ox; x < ox + RW; x++) { grid[oy][x] = '#'; grid[oy + RH - 1][x] = '#'; }
    for (let y = oy; y < oy + RH; y++) { grid[y][ox] = '#'; grid[y][ox + RW - 1] = '#'; }
  }
  const gates = carveGates(rng, grid);

  const spawn = { x: 2, y: H - 3 };
  const exit = { x: 1, y: H - 3 }; // the trailhead gate home
  grid[spawn.y][spawn.x] = '.';
  grid[exit.y][exit.x] = '=';
  grid[exit.y][exit.x - 1] = '#';

  // Campfires: rest stops that also burn anything shoved into them.
  const fires = [];
  for (const n of [1, 4, 6]) {
    const p = openTileIn(rng, grid, n, [spawn]);
    grid[p.y][p.x] = '*';
    fires.push(p);
  }

  // The hermit always keeps to the Wolfwood, and his clue is always true:
  // it is written from where the quest actually landed.
  const hermit = openTileIn(rng, grid, 2, [spawn]);
  const shrine = (() => {
    const { x: ox, y: oy } = regionOrigin(6);
    return { x: ox + Math.floor(RW / 2), y: oy + Math.floor(RH / 2) };
  })();
  grid[shrine.y][shrine.x] = 'S';

  const questKind = rng.pick(['relic', 'curse', 'beast']);
  const quest = { kind: questKind, done: false };
  let relic = null;
  let beastHome = null;
  if (questKind === 'relic') {
    quest.name = rng.pick(RELICS);
    quest.region = rng.pick([8, 9]);
    relic = openTileIn(rng, grid, quest.region, []);
    quest.text = `Recover the ${quest.name} from ${REGIONS[quest.region].name}, then come back down.`;
  } else if (questKind === 'beast') {
    quest.name = rng.pick(BEASTS);
    quest.region = rng.pick([8, 9]);
    beastHome = openTileIn(rng, grid, quest.region, []);
    quest.text = `Drive out ${quest.name} from ${REGIONS[quest.region].name}, then come back down.`;
  } else {
    quest.name = 'the Hollow Curse';
    quest.region = 6;
    quest.text = 'The Hollow Curse rides you. Break it at the Shrine of Bells, then come back down.';
  }

  // Gear sits one region before the danger it answers.
  const gearSpots = [
    ['crampons', rng.pick([2, 4])],
    ['lantern', 4],
    ['cloak', rng.pick([4, 6])],
    ['rope', rng.pick([3, 6])],
    ['bell', 6],
  ];
  const placed = [spawn, hermit, shrine];
  const gear = gearSpots.map(([id, region]) => {
    const p = openTileIn(rng, grid, region, placed);
    placed.push(p);
    return { id, x: p.x, y: p.y, region, taken: false };
  });

  const clue = makeClue(rng, quest, gear);
  ensureReachable(grid, spawn, [
    hermit, shrine, exit,
    ...(relic ? [relic] : []),
    ...(beastHome ? [beastHome] : []),
    ...gear, ...gates,
  ]);
  grid[shrine.y][shrine.x] = 'S';

  return {
    seed: String(seedText), grid, gates, spawn, exit, fires,
    hermit, shrine, quest, relic, beastHome, gear, clue,
    storm: false, rng,
  };
}

function makeClue(rng, quest, gear) {
  const where = REGIONS[quest.region].name;
  const gearLine = {
    crampons: 'Crampons bite where boots skate.',
    lantern: 'No one crosses the cave blind twice.',
    cloak: 'The high cold kills the uncloaked first.',
    rope: 'A rope turns a crevasse into a road.',
    bell: 'Wraiths hate the sound of silver.',
  };
  const useful = quest.kind === 'curse' ? 'bell' : rng.pick(['crampons', 'cloak', 'rope']);
  const spot = gear.find((g) => g.id === useful);
  const lead = {
    relic: `“The ${quest.name} sleeps in ${where}. Take it, and the pass will object.”`,
    beast: `“${quest.name} lairs in ${where}. It lunges where it looks — step aside, or brace.”`,
    curse: `“Your curse breaks at ${where}. Ring the shrine and stand your ground.”`,
  }[quest.kind];
  return `${lead} ${gearLine[useful]} (the ${GEAR[useful].name} lies in ${REGIONS[spot.region].name}.)`;
}

// The pass changes behind you: once the quest is settled a storm rolls
// in, drifts shut two gates (never the only way home), cracks the tarn
// ice, and the wolves grow bold. Returns log lines describing it.
export function applyStorm(world, playerPos) {
  const { grid, rng } = world;
  world.storm = true;
  const lines = ['THE PASS HAS CHANGED — a storm takes the mountain.'];
  const shuffled = rng.shuffle([...world.gates]);
  let blocked = 0;
  for (const g of shuffled) {
    if (blocked >= 2) break;
    if (g.between.includes(1)) continue; // never seal the trailhead
    grid[g.y][g.x] = '%';
    const seen = reachable(grid, playerPos.x, playerPos.y);
    if (!seen.has(world.exit.y * W + world.exit.x)) {
      grid[g.y][g.x] = '='; // that was the only way home; leave it
      continue;
    }
    blocked++;
    lines.push(`A snowdrift seals the pass between ${REGIONS[g.between[0]].name} and ${REGIONS[g.between[1]].name}.`);
  }
  // The tarn ice cracks.
  const { x: ox, y: oy } = regionOrigin(3);
  let cracks = 0;
  for (let y = oy + 1; y < oy + RH - 1 && cracks < 7; y++) {
    for (let x = ox + 1; x < ox + RW - 1 && cracks < 7; x++) {
      if (grid[y][x] === '~' && rng.chance(0.09) &&
          !(x === playerPos.x && y === playerPos.y)) {
        grid[y][x] = 'C';
        cracks++;
      }
    }
  }
  if (cracks) lines.push('The Frozen Tarn cracks under the storm — mind the black water.');
  lines.push('Get back to the trailhead gate, west in Trailhead Pines.');
  return lines;
}
