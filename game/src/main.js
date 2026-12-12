// main.js — turn loop and the adventurer's verbs. Move, bump to fight,
// or spend stamina: shove a beast onto bad ground, brace against a
// telegraphed lunge, throw a stone to turn a head, eat to keep climbing.
// Settle the seed's quest and the storm changes the pass for the way home.

import { buildWorld, applyStorm, regionOf, REGIONS, GEAR, SOLID } from './world.js';
import {
  spawnEnemies, spawnStormWolves, makeEnemy, computeIntent,
  executeEnemy, resolveStep, steppable,
} from './actors.js';
import { drawMap, drawPanel } from './render.js';
import { bindKeys } from './input.js';

const canvas = document.getElementById('map');
const panel = document.getElementById('panel');
const banner = document.getElementById('banner');
const overlay = document.getElementById('overlay');
const overlayCard = document.getElementById('overlay-card');

const params = new URLSearchParams(location.search);
let state = null;

function newRun(seed) {
  const world = buildWorld(seed);
  const cursed = world.quest.kind === 'curse';
  state = {
    world,
    player: {
      x: world.spawn.x, y: world.spawn.y,
      hp: cursed ? 9 : 12, maxHp: cursed ? 9 : 12,
      stamina: 6, rations: 2, gear: new Set(), braced: false,
    },
    enemies: spawnEnemies(world),
    turn: 0,
    log: ['The mountain calls. Climb north-east, settle the quest, come back down.'],
    visited: new Set([1]),
    heardClue: false,
    hasRelic: false,
    ritual: 0,
    over: false,
    kills: 0,
  };
  refreshIntents();
  render();
}

function log(line) {
  state.log.unshift(line);
  state.log = state.log.slice(0, 8);
}

function showBanner(text) {
  banner.textContent = text;
  banner.style.display = 'block';
  clearTimeout(showBanner.timer);
  showBanner.timer = setTimeout(() => { banner.style.display = 'none'; }, 4200);
}

const ctx = {
  get world() { return state.world; },
  get player() { return state.player; },
  get enemies() { return state.enemies; },
  get hasBell() { return state.player.gear.has('bell'); },
  log,
  damagePlayer(dmg, why) {
    const p = state.player;
    let taken = dmg;
    if (p.braced) taken = Math.max(0, dmg - 2);
    p.hp -= taken;
    log(taken > 0
      ? `${why} hits you for ${taken}${p.braced ? ' (braced)' : ''}.`
      : `You brace and turn ${why} aside.`);
    if (p.hp <= 0) endRun(false, `Slain by ${why} in ${REGIONS[regionOf(p.x, p.y)].name}.`);
  },
  drainStamina(n) {
    state.player.stamina = Math.max(0, state.player.stamina - n);
    log('Cold fingers rake your strength away.');
  },
  knockPlayer(dx, dy) {
    const p = state.player;
    const r = resolveStep(state.world, p.x, p.y, dx, dy, gearOpts());
    p.x = r.x; p.y = r.y;
    terrainEvents(r, 'You');
  },
  hurtEnemy(e, dmg, why) { hurtEnemy(e, dmg, why); },
  summonWraith(from) {
    const alive = state.enemies.filter((e) => e.kind === 'wraith' && e.hp > 0).length;
    if (alive >= 4) { log('The toll echoes, but no more wraiths answer.'); return; }
    const w = makeEnemy('wraith', from.x + 1, from.y);
    w.awake = true;
    state.enemies.push(w);
    log('A wraith seeps from the shrine stones!');
  },
};

function gearOpts() {
  const g = state.player.gear;
  return { crampons: g.has('crampons'), rope: g.has('rope'), fallOk: true };
}

function hurtEnemy(e, dmg, why) {
  e.hp -= dmg;
  e.awake = true;
  if (e.hp <= 0) {
    state.kills++;
    log(`${e.name} dies (${why}).`);
    if (e.kind === 'marmot') {
      state.player.rations++;
      log('The marmot drops a ration. (+1 ration)');
    }
    if (e.kind === 'beast') settleQuest(`${e.name} is driven from the pass!`);
  } else {
    log(`${e.name} takes ${dmg} from ${why} (${e.hp} HP left).`);
  }
}

function settleQuest(line) {
  const { world, player } = state;
  if (world.quest.done) return;
  world.quest.done = true;
  log(line);
  for (const l of applyStorm(world, player)) log(l);
  const wolves = spawnStormWolves(world, state.enemies, player);
  if (wolves.length) log('Bold wolves hunt the lower pass now.');
  showBanner('⚠ THE PASS HAS CHANGED — GET HOME ⚠');
}

function terrainEvents(r, who) {
  const p = state.player;
  for (const ev of r.events) {
    if (ev === 'burn') { p.hp -= 3; log(`${who} burn in the campfire! (-3 HP)`); }
    if (ev === 'fall') {
      if (p.gear.has('rope')) log(`${who} cross the crevasse on the rope.`);
      else { p.hp -= 5; log(`${who} fall into a crevasse and claw out! (-5 HP)`); }
    }
    if (ev === 'slide') log(`${who} slide on the ice…`);
    if (ev === 'slip') log(`Loose scree slips underfoot.`);
  }
  if (p.hp <= 0) endRun(false, `The mountain itself claimed you in ${REGIONS[regionOf(p.x, p.y)].name}.`);
}

function enemyAt(x, y) {
  return state.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y);
}

function afterPlayerStep() {
  const { world, player } = state;
  state.visited.add(regionOf(player.x, player.y));
  for (const g of world.gear) {
    if (!g.taken && g.x === player.x && g.y === player.y) {
      g.taken = true;
      player.gear.add(g.id);
      log(`You take the ${GEAR[g.id].name} — ${GEAR[g.id].hint}.`);
      showBanner(`GEAR: ${GEAR[g.id].name.toUpperCase()}`);
    }
  }
  if (world.relic && !state.hasRelic &&
      world.relic.x === player.x && world.relic.y === player.y) {
    state.hasRelic = true;
    settleQuest(`You lift the ${world.quest.name}. It hums like a struck bell.`);
  }
  if (player.x === world.exit.x && player.y === world.exit.y) {
    if (world.quest.done) {
      endRun(true, `You come down from the pass with the quest settled.`);
    } else {
      log('The trailhead gate. Not yet — the quest is unsettled.');
    }
  }
}

function playerAction(action) {
  if (state.over) {
    if (action.type === 'restart') newRun(randomSeed());
    return;
  }
  const { world, player } = state;
  let spent = true;

  if (action.type === 'restart') { newRun(randomSeed()); return; }
  if (action.type === 'help') { showHelp(); return; }

  if (action.type === 'move') {
    const nx = player.x + action.dx, ny = player.y + action.dy;
    const foe = enemyAt(nx, ny);
    if (foe) {
      const dmg = foe.stunned > 0 ? 3 : 2;
      hurtEnemy(foe, dmg, foe.stunned > 0 ? 'your blow on a stunned foe' : 'your blow');
    } else if (nx === world.hermit.x && ny === world.hermit.y) {
      hearClue();
    } else if (!steppable(world, nx, ny, gearOpts())) {
      const t = world.grid[ny]?.[nx];
      log(t === 'C' ? 'A crevasse yawns — you need a climbing rope.'
        : t === '%' ? 'A snowdrift seals this way now.'
        : 'Rock and pine bar the way.');
      spent = false;
    } else {
      const r = resolveStep(world, player.x, player.y, action.dx, action.dy, gearOpts());
      player.x = r.x; player.y = r.y;
      terrainEvents(r, 'You');
      afterPlayerStep();
    }
  } else if (action.type === 'wait') {
    player.stamina = Math.min(6, player.stamina + 2);
    const nearFire = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .some(([dx, dy]) => world.grid[player.y + dy]?.[player.x + dx] === '*');
    if (nearFire && player.hp < player.maxHp) {
      player.hp++;
      log('You rest by the campfire. (+1 HP)');
    } else if (onShrine()) {
      channelRitual();
    } else log('You wait, breath steaming.');
  } else if (action.type === 'brace') {
    if (player.stamina < 1) { log('Too winded to brace.'); spent = false; }
    else {
      player.stamina -= 1;
      player.braced = true;
      log('You brace behind your pack, feet planted.');
    }
  } else if (action.type === 'shove') {
    spent = doShove();
  } else if (action.type === 'stone') {
    spent = doStone();
  } else if (action.type === 'eat') {
    if (player.rations <= 0) { log('No rations left.'); spent = false; }
    else {
      player.rations--;
      player.hp = Math.min(player.maxHp, player.hp + 5);
      player.stamina = 6;
      log('Salt pork and dried berries. (+5 HP, stamina full)');
    }
  } else if (action.type === 'interact') {
    if (Math.abs(player.x - world.hermit.x) + Math.abs(player.y - world.hermit.y) <= 1) hearClue();
    else if (onShrine()) channelRitual();
    else { log('Nothing here answers.'); spent = false; }
  }

  if (!spent || state.over) { render(); return; }
  state.turn++;
  enemyPhase();
  hazardPhase();
  player.braced = false;
  if (!state.over) refreshIntents();
  render();
}

function onShrine() {
  const s = state.world.shrine;
  return Math.abs(state.player.x - s.x) + Math.abs(state.player.y - s.y) <= 1;
}

function hearClue() {
  if (!state.heardClue) {
    state.heardClue = true;
    log(`The hermit squints: ${state.world.clue}`);
    showBanner('THE HERMIT SPEAKS — CLUE NOTED');
  } else log('The hermit nods at the peaks. “You heard me.”');
}

function channelRitual() {
  const { world, player } = state;
  if (world.quest.kind !== 'curse' || world.quest.done) {
    log('The shrine bells sway, silent.');
    return;
  }
  state.ritual++;
  log(`You ring the shrine bell (${state.ritual}/3). The curse shrieks…`);
  if (state.ritual >= 3) {
    player.maxHp = 12;
    player.hp = Math.min(12, player.hp + 3);
    settleQuest('The Hollow Curse breaks like thin ice!');
  }
}

function doShove() {
  const { world, player } = state;
  if (player.stamina < 2) { log('Too winded to shove.'); return false; }
  const adjacent = state.enemies.filter((e) => e.hp > 0 &&
    Math.max(Math.abs(e.x - player.x), Math.abs(e.y - player.y)) <= 1);
  if (!adjacent.length) { log('Nothing beside you to shove.'); return false; }
  adjacent.sort((a, b) =>
    (b.intent?.kind === 'lunge' || b.intent?.kind === 'charge' ? 1 : 0) -
    (a.intent?.kind === 'lunge' || a.intent?.kind === 'charge' ? 1 : 0));
  const e = adjacent[0];
  player.stamina -= 2;
  const dx = Math.sign(e.x - player.x), dy = Math.sign(e.y - player.y);
  const nx = e.x + dx, ny = e.y + dy;
  if (!steppable(world, nx, ny, { fallOk: true }) || enemyAt(nx, ny)) {
    hurtEnemy(e, 2, 'being slammed into rock');
    e.stunned = 1;
    log(`You slam ${e.name} against the rock — it reels!`);
    return true;
  }
  const r = resolveStep(world, e.x, e.y, dx, dy, { fallOk: true });
  e.x = r.x; e.y = r.y;
  e.intent = { kind: 'hunt', text: `${e.name} scrambles up` };
  log(`You shove ${e.name} ${r.events.includes('slide') ? 'skidding across the ice' : 'back'}!`);
  if (r.events.includes('burn')) hurtEnemy(e, 4, 'the campfire');
  if (r.events.includes('fall')) hurtEnemy(e, 6, 'the crevasse');
  return true;
}

function doStone() {
  const { player } = state;
  if (player.stamina < 1) { log('Too winded to throw.'); return false; }
  const targets = state.enemies.filter((e) => e.hp > 0 && e.awake &&
    Math.max(Math.abs(e.x - player.x), Math.abs(e.y - player.y)) <= 6);
  if (!targets.length) { log('No foe in stone range.'); return false; }
  targets.sort((a, b) =>
    (['lunge', 'charge', 'pounce'].includes(b.intent?.kind) ? 1 : 0) -
    (['lunge', 'charge', 'pounce'].includes(a.intent?.kind) ? 1 : 0));
  const e = targets[0];
  player.stamina -= 1;
  if (e.kind === 'marmot') hurtEnemy(e, 1, 'your stone');
  else {
    e.intent = { kind: 'hunt', text: `${e.name} turns toward the clatter` };
    log(`Your stone clatters off rock — ${e.name} loses its line on you.`);
  }
  return true;
}

function enemyPhase() {
  for (const e of state.enemies) {
    if (state.over) return;
    executeEnemy(e, ctx);
  }
  state.enemies = state.enemies.filter((e) => e.hp > 0 || e.kind === 'beast');
}

function hazardPhase() {
  const { world, player } = state;
  const region = regionOf(player.x, player.y);
  if (world.quest.kind === 'curse' && !world.quest.done && state.turn % 8 === 0) {
    player.hp--;
    log('The Hollow Curse gnaws at you. (-1 HP)');
  }
  if (region >= 8 && !player.gear.has('cloak') && state.turn % 6 === 0) {
    player.hp--;
    log('The high cold bites through your clothes. (-1 HP)');
  }
  if (region === 8) {
    if (state.turn % 5 === 4) log('Wind rising on the ridge… brace or hold the rock.');
    if (state.turn % 5 === 0 && !player.braced) {
      const dx = world.rng.chance(0.5) ? 1 : -1;
      const r = resolveStep(world, player.x, player.y, dx, 0, gearOpts());
      player.x = r.x; player.y = r.y;
      log(`A gust shoves you ${dx > 0 ? 'east' : 'west'}!`);
      terrainEvents(r, 'You');
      afterPlayerStep();
    }
  }
  if (player.hp <= 0 && !state.over) {
    endRun(false, `The mountain outlasted you in ${REGIONS[region].name}.`);
  }
}

function refreshIntents() {
  for (const e of state.enemies) if (e.hp > 0) computeIntent(e, ctx);
}

function endRun(won, line) {
  if (state.over) return;
  state.over = true;
  const { world, player } = state;
  const title = won ? '★ THE PASS LETS YOU GO ★' : '† THE MOUNTAIN KEEPS YOU †';
  overlayCard.innerHTML = `<h2>${title}</h2>` +
    `${line}\n\n` +
    `Seed ${world.seed} · quest: ${world.quest.text}\n` +
    `${world.quest.done ? 'Quest settled' : 'Quest unsettled'} · ` +
    `${state.turn} turns · ${state.visited.size}/9 regions seen · ${state.kills} foes felled\n` +
    `Gear carried: ${[...player.gear].map((g) => GEAR[g].name).join(', ') || 'none'}\n\n` +
    `Press R for a new run.\n` +
    `ASCII art & code: original work, no external assets.`;
  overlay.style.display = 'flex';
  render();
}

function showHelp() {
  overlayCard.innerHTML = `<h2>HOW TO CLIMB</h2>` +
    `Nine regions, one @, one quest per seed.\n` +
    `Ask the hermit (h) in Wolfwood — his clue is always true.\n` +
    `Gear gates danger: crampons for ice, a lantern for the cave,\n` +
    `a cloak for the high cold, a rope for crevasses, a bell for wraiths.\n\n` +
    `Enemies telegraph their next move (! and the INTENTS panel).\n` +
    `Step aside, brace [2], shove [1] them onto ice, scree or fire,\n` +
    `or throw a stone [3] to break their line. Eat [4] to heal.\n\n` +
    `Settle the quest and the storm changes the pass.\n` +
    `Get back to the trailhead gate (>) to win. Death ends the run.\n\n` +
    `Move: arrows / WASD / hjkl · wait: . · interact: E · new run: R`;
  overlay.style.display = 'flex';
  const close = () => {
    overlay.style.display = 'none';
    window.removeEventListener('keydown', close);
  };
  window.addEventListener('keydown', close);
}

function render() {
  drawMap(canvas, state);
  drawPanel(panel, state);
}

function randomSeed() {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

// --- screenshot scenes -------------------------------------------------
// ?shot=cover|fight|return|end stages a real run state for the entry's
// screenshots (the starter kit's convention); play is untouched.
function stageShot(kind) {
  const { world, player } = state;
  if (kind === 'cover') {
    player.x = world.hermit.x - 2;
    player.y = world.hermit.y;
    state.visited = new Set([1, 2]);
    hearClue();
    const crampons = world.gear.find((g) => g.id === 'crampons');
    if (crampons) { crampons.taken = true; player.gear.add('crampons'); }
    log('You found the crampons in Wolfwood.');
    showBanner('NINE REGIONS · ONE QUEST · ONE WAY HOME');
  } else if (kind === 'fight') {
    // On the Frozen Tarn: a wolf lines up its lunge, a goat its charge,
    // campfire at your back — sidestep, brace, shove, or stone?
    const { x: ox, y: oy } = { x: 36, y: 24 };
    player.x = ox + 8; player.y = oy + 6;
    player.gear.add('crampons');
    world.gear.forEach((g) => { if (g.id === 'crampons') g.taken = true; });
    state.visited = new Set([1, 2, 3]);
    state.heardClue = true;
    world.grid[player.y + 1][player.x - 1] = '*';
    const wolf = makeEnemy('wolf', player.x - 3, player.y);
    const goat = makeEnemy('goat', player.x, player.y - 4);
    wolf.awake = goat.awake = true;
    state.enemies = state.enemies.filter((e) => regionOf(e.x, e.y) !== 3);
    state.enemies.push(wolf, goat);
    log('The wolf drops its head — it will lunge. The goat paws the ice.');
    log('Sidestep and they overshoot. Brace and stand. Shove one into the fire.');
    showBanner('READ THE INTENT — CHOOSE');
  } else if (kind === 'return') {
    state.heardClue = true;
    state.visited = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    player.gear = new Set(['crampons', 'lantern', 'cloak', 'rope']);
    world.gear.forEach((g) => { g.taken = player.gear.has(g.id); });
    if (world.quest.kind === 'relic') state.hasRelic = true;
    player.x = 10; player.y = 17; // Scree Fields, heading home
    settleQuest('The quest is settled — now the long walk down.');
  } else if (kind === 'end') {
    state.heardClue = true;
    state.visited = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    player.gear = new Set(['crampons', 'lantern', 'cloak', 'rope', 'bell']);
    world.quest.done = true;
    world.storm = true;
    state.turn = 214;
    state.kills = 7;
    if (world.quest.kind === 'relic') state.hasRelic = true;
    player.x = world.exit.x; player.y = world.exit.y;
    endRun(true, `You come down through the storm with the quest settled, ` +
      `the pass changed behind you and the trailhead lanterns lit.`);
    return;
  }
  refreshIntents();
  render();
}

function seedForShot(kind, base) {
  // Pick a seed whose quest reads clearly in the shot.
  if (kind === 'cover' || kind === 'return' || kind === 'end') {
    for (let i = 0; i < 60; i++) {
      const seed = `${base}-${i}`;
      if (buildWorld(seed).quest.kind === 'relic') return seed;
    }
  }
  return base;
}

const shot = params.get('shot');
const baseSeed = params.get('seed') || randomSeed();
newRun(shot ? seedForShot(shot, baseSeed) : baseSeed);
if (shot) stageShot(shot);
bindKeys(playerAction);
