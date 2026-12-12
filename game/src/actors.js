// actors.js — the pass's inhabitants. Every dangerous enemy telegraphs
// its next move (an intent the panel spells out and the map marks), so
// an ordinary encounter is a choice: step aside and let it overshoot,
// brace and take the hit standing, shove it onto ice, scree or fire,
// or spend a stone to turn its head. Terrain is a weapon for both sides.

import { REGIONS, SOLID, regionOf, regionOrigin, RW, RH, W, H } from './world.js';

export const KINDS = {
  wolf:       { glyph: 'w', name: 'wolf',        hp: 3,  dmg: 2, color: '#c8b28a' },
  goat:       { glyph: 'g', name: 'ridge goat',  hp: 4,  dmg: 2, color: '#d8d3c3' },
  wraith:     { glyph: 'W', name: 'wraith',      hp: 3,  dmg: 1, color: '#9fd8e8' },
  marmot:     { glyph: 'm', name: 'marmot',      hp: 1,  dmg: 0, color: '#b08968' },
  panther:    { glyph: 'p', name: 'snow panther', hp: 4, dmg: 3, color: '#e8e8f0' },
  bellkeeper: { glyph: 'B', name: 'bell-keeper', hp: 5,  dmg: 1, color: '#e0a458' },
  beast:      { glyph: 'D', name: 'the beast',   hp: 14, dmg: 3, color: '#e06c5a' },
};

const SPAWNS = { // per region biome: [kind, count] pairs, seeded jitter
  1: [['marmot', 1]],
  2: [['wolf', 2], ['marmot', 1]],
  3: [['goat', 1], ['wolf', 1]],
  4: [['goat', 2], ['marmot', 1]],
  5: [['wraith', 2]],
  6: [['bellkeeper', 1], ['wraith', 1]],
  7: [['panther', 1], ['goat', 1]],
  8: [['wolf', 2], ['panther', 1]],
  9: [['goat', 1]],
};

export function spawnEnemies(world) {
  const rng = world.rng;
  const enemies = [];
  for (let n = 1; n <= 9; n++) {
    for (const [kind, count] of SPAWNS[n]) {
      for (let i = 0; i < count; i++) {
        const p = freeTile(world, n, enemies);
        if (p) enemies.push(makeEnemy(kind, p.x, p.y));
      }
    }
  }
  if (world.quest.kind === 'beast' && world.beastHome) {
    const b = makeEnemy('beast', world.beastHome.x, world.beastHome.y);
    b.name = world.quest.name;
    enemies.push(b);
  }
  return enemies;
}

export function makeEnemy(kind, x, y) {
  const k = KINDS[kind];
  return {
    kind, glyph: k.glyph, name: k.name, color: k.color,
    x, y, hp: k.hp, maxHp: k.hp, dmg: k.dmg,
    intent: null, stunned: 0, awake: false, phase: 0, roared: false,
  };
}

function freeTile(world, region, enemies) {
  const { x: ox, y: oy } = regionOrigin(region);
  for (let tries = 0; tries < 120; tries++) {
    const x = ox + world.rng.int(1, RW - 2);
    const y = oy + world.rng.int(1, RH - 2);
    const t = world.grid[y][x];
    if (SOLID.has(t) || t === 'C' || t === '~' || t === '*') continue;
    if (enemies.some((e) => e.x === x && e.y === y)) continue;
    if (x === world.spawn.x && y === world.spawn.y) continue;
    return { x, y };
  }
  return null;
}

export function spawnStormWolves(world, enemies, player) {
  const added = [];
  for (const region of [2, 4]) {
    const p = freeTile(world, region, enemies);
    if (p && Math.abs(p.x - player.x) + Math.abs(p.y - player.y) > 6) {
      const w = makeEnemy('wolf', p.x, p.y);
      w.awake = true;
      enemies.push(w);
      added.push(w);
    }
  }
  return added;
}

// --- shared movement -------------------------------------------------
// One step with terrain consequences. Ice slides until solid ground
// (crampons prevent it for the player), scree slips one extra tile,
// fire burns, a crevasse is a fall. Returns where the actor ended and
// what happened, so callers can log and apply damage.
export function resolveStep(world, x, y, dx, dy, opts = {}) {
  const events = [];
  let cx = x + dx, cy = y + dy;
  if (!steppable(world, cx, cy, opts)) return { x, y, moved: false, events };
  let guard = 0;
  while (guard++ < 24) {
    const t = world.grid[cy][cx];
    if (t === '*') { events.push('burn'); break; }
    if (t === 'C') { events.push('fall'); break; }
    if (t === '~' && !opts.crampons) {
      const nx = cx + dx, ny = cy + dy;
      if (!steppable(world, nx, ny, opts)) { events.push('slide-stop'); break; }
      cx = nx; cy = ny;
      events.push('slide');
      continue;
    }
    if (t === '^' && opts.slip !== false) {
      const nx = cx + dx, ny = cy + dy;
      if (steppable(world, nx, ny, opts) && world.grid[ny][nx] !== '^') {
        cx = nx; cy = ny;
        events.push('slip');
      }
      break;
    }
    break;
  }
  return { x: cx, y: cy, moved: cx !== x || cy !== y, events };
}

export function steppable(world, x, y, opts = {}) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const t = world.grid[y][x];
  if (SOLID.has(t)) return false;
  if (t === 'C' && !opts.rope && !opts.fallOk) return false;
  return true;
}

function losClear(world, x0, y0, x1, y1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 1; i < steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    const t = world.grid[y][x];
    if (t === '#' || t === 'T') return false;
  }
  return true;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const DIR_NAME = { '1,0': 'east', '-1,0': 'west', '0,1': 'south', '0,-1': 'north',
  '1,1': 'south-east', '1,-1': 'north-east', '-1,1': 'south-west', '-1,-1': 'north-west' };

// Decide what this enemy will do on its next turn. The intent is shown
// to the player before they act — that is the tactical choice.
export function computeIntent(e, ctx) {
  const { world, player } = ctx;
  const dx = player.x - e.x, dy = player.y - e.y;
  const dist = Math.max(Math.abs(dx), Math.abs(dy));
  const sameRegion = regionOf(e.x, e.y) === regionOf(player.x, player.y);
  e.awake = e.awake || (sameRegion && dist <= 9 && losClear(world, e.x, e.y, player.x, player.y));
  if (!e.awake || e.stunned > 0) { e.intent = null; return; }

  const aligned = (dx === 0 || dy === 0) && dist >= 2;
  const dir = [Math.sign(dx), Math.sign(dy)];

  switch (e.kind) {
    case 'wolf':
      if (aligned && dist <= 4 && losClear(world, e.x, e.y, player.x, player.y)) {
        e.intent = { kind: 'lunge', dx: dir[0], dy: dir[1],
          text: `wolf will LUNGE ${DIR_NAME[dir]} — step aside, brace, or shove it off line` };
      } else e.intent = { kind: 'hunt', text: 'wolf circles closer' };
      break;
    case 'goat':
      if (aligned && dist <= 5 && losClear(world, e.x, e.y, player.x, player.y)) {
        e.intent = { kind: 'charge', dx: dir[0], dy: dir[1],
          text: `ridge goat will CHARGE ${DIR_NAME[dir]} — sidestep and it meets the rock` };
      } else e.intent = { kind: 'hunt', text: 'ridge goat stamps and watches' };
      break;
    case 'panther':
      if (dist <= 3 && dist >= 2) {
        e.intent = { kind: 'pounce', dx: dir[0], dy: dir[1],
          text: 'snow panther will POUNCE — brace, or break its line' };
      } else e.intent = { kind: 'hunt', text: 'snow panther stalks low' };
      break;
    case 'beast':
      e.phase++;
      if (ctx.hasBell && e.phase % 3 === 0) {
        e.intent = { kind: 'hesitate', text: `${e.name} flinches from the silver bell` };
      } else if (dist <= 2) {
        e.intent = { kind: 'slam', text: `${e.name} will SLAM the ground around you — move or brace` };
      } else if (aligned && dist <= 5) {
        e.intent = { kind: 'lunge', dx: dir[0], dy: dir[1],
          text: `${e.name} will LUNGE ${DIR_NAME[dir]}` };
      } else e.intent = { kind: 'hunt', text: `${e.name} comes on` };
      break;
    case 'bellkeeper':
      e.phase++;
      if (e.phase % 3 === 0) {
        e.intent = { kind: 'ring', text: 'bell-keeper will RING — a wraith answers each toll' };
      } else e.intent = { kind: 'hunt', text: 'bell-keeper shuffles nearer' };
      break;
    case 'wraith':
      e.intent = ctx.hasBell && dist <= 3
        ? { kind: 'flee', text: 'wraith recoils from the bell' }
        : { kind: 'hunt', text: 'wraith drifts through the stone' };
      break;
    case 'marmot':
      e.intent = { kind: 'flee', text: 'marmot bolts for the rocks (it carries a ration)' };
      break;
    default:
      e.intent = { kind: 'hunt', text: `${e.name} approaches` };
  }
}

// Execute the telegraphed intent. ctx supplies damage/log hooks.
export function executeEnemy(e, ctx) {
  const { world, player } = ctx;
  if (e.hp <= 0) return;
  if (e.stunned > 0) { e.stunned--; ctx.log(`${e.name} is stunned.`); return; }
  if (!e.awake || !e.intent) return;
  const it = e.intent;

  const hitPlayer = (dmg, why) => ctx.damagePlayer(dmg, why, e);
  const occupied = (x, y) => ctx.enemies.some((o) => o !== e && o.hp > 0 && o.x === x && o.y === y);

  const slideInto = (dx, dy, maxSteps) => {
    // Rush in a straight line; returns 'player' | 'wall' | 'done'.
    for (let s = 0; s < maxSteps; s++) {
      const nx = e.x + dx, ny = e.y + dy;
      if (nx === player.x && ny === player.y) return 'player';
      if (!steppable(world, nx, ny, { fallOk: true }) || occupied(nx, ny)) return 'wall';
      const r = resolveStep(world, e.x, e.y, dx, dy, { fallOk: true });
      e.x = r.x; e.y = r.y;
      if (r.events.includes('burn')) { ctx.hurtEnemy(e, 4, 'the fire'); return 'done'; }
      if (r.events.includes('fall')) { ctx.hurtEnemy(e, 6, 'the crevasse'); return 'done'; }
      if (e.x === player.x && e.y === player.y) return 'player';
    }
    return 'done';
  };

  switch (it.kind) {
    case 'lunge': {
      const end = slideInto(it.dx, it.dy, 3);
      if (end === 'player') hitPlayer(e.dmg, `${e.name}'s lunge`);
      else if (end === 'wall') { e.stunned = 1; ctx.log(`${e.name} lunges into rock and reels!`); }
      else ctx.log(`${e.name} lunges past where you stood.`);
      break;
    }
    case 'charge': {
      const end = slideInto(it.dx, it.dy, 6);
      if (end === 'player') {
        hitPlayer(e.dmg, 'the goat\'s charge');
        ctx.knockPlayer(it.dx, it.dy);
      } else if (end === 'wall') {
        e.stunned = 1;
        ctx.hurtEnemy(e, 2, 'its own charge');
        ctx.log('The goat crashes headlong into rock!');
      } else ctx.log('The goat charges past, hooves sparking.');
      break;
    }
    case 'pounce': {
      const end = slideInto(it.dx, it.dy, 2);
      if (end === 'player') hitPlayer(e.dmg, 'the panther\'s pounce');
      else ctx.log('The panther lands where you were, claws raking snow.');
      break;
    }
    case 'slam': {
      const dist = Math.max(Math.abs(player.x - e.x), Math.abs(player.y - e.y));
      ctx.log(`${e.name} slams the mountainside!`);
      if (dist <= 1) hitPlayer(e.dmg, 'the slam');
      else ctx.log('Snow shakes from the pines. You are clear of it.');
      break;
    }
    case 'ring': {
      ctx.log('The bell-keeper tolls the shrine bell…');
      ctx.summonWraith(e);
      break;
    }
    case 'hesitate':
      ctx.log(`${e.name} shakes its great head at the bell's note.`);
      break;
    case 'flee': {
      stepToward(e, ctx, -1);
      break;
    }
    case 'hunt': {
      if (Math.max(Math.abs(player.x - e.x), Math.abs(player.y - e.y)) <= 1) {
        hitPlayer(e.dmg, e.name);
        if (e.kind === 'wraith') ctx.drainStamina(2);
      } else if (e.kind === 'wraith') {
        // Wraiths seep through stone, but only every other turn.
        e.phase++;
        if (e.phase % 2 === 0) stepToward(e, ctx, 1, true);
      } else {
        stepToward(e, ctx, 1);
      }
      break;
    }
  }
}

function stepToward(e, ctx, sign, throughWalls = false) {
  const { world, player } = ctx;
  const options = DIRS
    .map(([dx, dy]) => {
      const x = e.x + dx, y = e.y + dy;
      const d = Math.max(Math.abs(player.x - x), Math.abs(player.y - y));
      return { dx, dy, x, y, d };
    })
    .sort((a, b) => sign * (a.d - b.d));
  for (const o of options) {
    if (o.x === player.x && o.y === player.y) continue;
    if (ctx.enemies.some((p) => p !== e && p.hp > 0 && p.x === o.x && p.y === o.y)) continue;
    if (throughWalls) {
      if (o.x < 0 || o.y < 0 || o.x >= W || o.y >= H) continue;
      e.x = o.x; e.y = o.y;
      return;
    }
    const t = world.grid[o.y]?.[o.x];
    if (t === '*' || t === 'C') continue; // beasts mind fire and falls
    const r = resolveStep(world, e.x, e.y, o.dx, o.dy, {});
    if (r.moved && !(r.x === player.x && r.y === player.y)) {
      e.x = r.x; e.y = r.y;
      if (r.events.includes('burn')) ctx.hurtEnemy(e, 4, 'the fire');
      if (r.events.includes('fall')) ctx.hurtEnemy(e, 6, 'the crevasse');
      return;
    }
  }
}
