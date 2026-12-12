// render.js — draws the pass as coloured ASCII on canvas and keeps the
// side panel honest: seed, region, quest, the true clue, gear carried,
// enemy intents, and a 3x3 minimap so the nine regions read at a glance.

import { W, H, REGIONS, GEAR, regionOf } from './world.js';

const TILE = 16;
const GLYPH = {
  '#': ['#', '#5a6472'], 'T': ['T', '#4d7c4f'], '.': ['.', '#3d4450'],
  ',': [',', '#5d7a4a'], ':': [':', '#aebfd4'], '~': ['~', '#7fc4d8'],
  '^': ['^', '#a08b6d'], 'o': ['o', '#8a8f98'], '*': ['*', '#e07b39'],
  'C': ['C', '#0a0e14'], '%': ['%', '#dfe9f5'], '=': ['=', '#c9b458'],
  'S': ['S', '#e0a458'],
};
const BIOME_BG = {
  pines: '#131a14', ice: '#12202a', scree: '#1c1813', cave: '#0c0d12',
  shrine: '#1a1712', glacier: '#12202a', ridge: '#181a20', summit: '#1b1e26',
};

export function drawMap(canvas, state) {
  const ctx = canvas.getContext('2d');
  const { world, player, enemies } = state;
  ctx.fillStyle = world.storm ? '#0b0f16' : '#10141b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `bold ${TILE - 2}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const playerRegion = regionOf(player.x, player.y);
  const dark = REGIONS[playerRegion].biome === 'cave';
  const sight = dark ? (player.gear.has('lantern') ? 9 : 2) : 99;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const region = regionOf(x, y);
      const dist = Math.max(Math.abs(x - player.x), Math.abs(y - player.y));
      const seen = state.visited.has(region);
      if (dark && region === playerRegion && dist > sight) continue;
      const px = x * TILE, py = y * TILE;
      ctx.fillStyle = BIOME_BG[REGIONS[region].biome];
      ctx.fillRect(px, py, TILE, TILE);
      const [glyph, color] = GLYPH[world.grid[y][x]] || ['?', '#fff'];
      if (!seen && region !== playerRegion) {
        // Unvisited regions read as faint silhouettes on the map —
        // the nine-region shape stays legible, their contents hidden.
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = color;
        ctx.fillText(glyph, px + TILE / 2, py + TILE / 2 + 1);
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.fillStyle = color;
      if (world.storm && world.grid[y][x] === '.') ctx.fillStyle = '#5d6a7a';
      ctx.fillText(glyph, px + TILE / 2, py + TILE / 2 + 1);
    }
  }

  const put = (x, y, glyph, color, glow) => {
    if (!state.visited.has(regionOf(x, y)) && regionOf(x, y) !== playerRegion) return;
    if (dark && regionOf(x, y) === playerRegion &&
        Math.max(Math.abs(x - player.x), Math.abs(y - player.y)) > sight) return;
    if (glow) {
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x * TILE + TILE / 2, y * TILE + TILE / 2, TILE * 0.62, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.fillText(glyph, x * TILE + TILE / 2, y * TILE + TILE / 2 + 1);
  };

  // Trailhead gate, hermit, gear, relic.
  put(world.exit.x, world.exit.y, '>', '#8fc97f', 'rgba(143,201,127,0.18)');
  put(world.hermit.x, world.hermit.y, 'h', '#b8cfe8');
  for (const g of world.gear) {
    if (!g.taken) put(g.x, g.y, GEAR[g.id].glyph, '#ffd97a', 'rgba(255,217,122,0.16)');
  }
  if (world.relic && !state.hasRelic) {
    put(world.relic.x, world.relic.y, '&', '#ffe9a8', 'rgba(255,233,168,0.25)');
  }

  // Enemies, with a red intent marker when they are about to strike.
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const danger = e.intent && ['lunge', 'charge', 'pounce', 'slam'].includes(e.intent.kind);
    put(e.x, e.y, e.glyph, e.color, danger ? 'rgba(224,108,90,0.30)' : null);
    if (danger) put(e.x, e.y - 1, '!', '#e06c5a');
  }

  put(player.x, player.y, '@', '#ffffff', 'rgba(255,255,255,0.20)');
  if (player.braced) put(player.x, player.y - 1, '▽', '#8fc97f');
}

function bar(value, max, full, empty) {
  const n = Math.max(0, Math.min(max, value));
  return full.repeat(n) + empty.repeat(Math.max(0, max - n));
}

export function drawPanel(el, state) {
  const { world, player, enemies } = state;
  const region = regionOf(player.x, player.y);
  const intents = enemies
    .filter((e) => e.hp > 0 && e.awake && e.intent &&
      regionOf(e.x, e.y) === region)
    .map((e) => `<div class="intent">! ${e.intent.text}</div>`)
    .join('');
  const gear = Object.entries(GEAR).map(([id, g]) => {
    const has = player.gear.has(id);
    return `<div class="${has ? 'gear-on' : 'gear-off'}">${has ? '◆' : '◇'} ${g.name} — ${g.hint}</div>`;
  }).join('');
  const mini = [7, 8, 9, 4, 5, 6, 1, 2, 3]
    .map((n, i) => (n === region ? '@' : state.visited.has(n) ? String(n) : '·') +
      (i % 3 === 2 ? '\n' : ' '))
    .join('');
  const questMark = world.quest.done ? '✓ done — get home' : '○ unsettled';
  const curse = world.quest.kind === 'curse' && !world.quest.done
    ? '<div class="intent">The Hollow Curse drains you as you climb.</div>' : '';
  const cold = region >= 8 && !player.gear.has('cloak')
    ? '<div class="intent">The high cold is biting — a warm cloak would help.</div>' : '';
  const dark = REGIONS[region].biome === 'cave' && !player.gear.has('lantern')
    ? '<div class="intent">Pitch dark. A lantern would open this place up.</div>' : '';

  el.innerHTML = `
    <h2>THE PASS</h2>
    <div>Seed <b>${world.seed}</b> · turn ${state.turn}${world.storm ? ' · <span class="intent">STORM</span>' : ''}</div>
    <div>Region <b>${region}/9 — ${REGIONS[region].name}</b></div>
    <div id="minimap">${mini}</div>
    <h2>QUEST</h2>
    <div class="quest">${world.quest.text}</div>
    <div>${questMark}</div>
    ${curse}${cold}${dark}
    <h2>THE HERMIT'S TRUE CLUE</h2>
    <div class="clue">${state.heardClue ? world.clue : 'Find the hermit (h) in Wolfwood and ask.'}</div>
    <h2>ADVENTURER</h2>
    <div class="hpbar">HP ${bar(player.hp, player.maxHp, '█', '░')} ${player.hp}/${player.maxHp}</div>
    <div>Stamina ${player.stamina} · rations ${player.rations}${state.hasRelic ? ` · carrying the ${world.quest.name}` : ''}</div>
    <h2>GEAR</h2>
    ${gear}
    <h2>INTENTS — CHOOSE</h2>
    ${intents || '<div>Nothing here means you harm this turn.</div>'}
    <div>[1] shove · [2] brace · [3] stone · [4] eat</div>
    <h2>LOG</h2>
    <div id="log">${state.log.slice(0, 4).map((l) => `<div>${l}</div>`).join('')}</div>`;
}
