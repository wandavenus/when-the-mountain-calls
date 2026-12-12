// input.js — keyboard turns. Arrows, WASD and vi-keys all climb;
// number keys spend stamina on the tactical verbs.

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
};

export function bindKeys(handler) {
  window.addEventListener('keydown', (ev) => {
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (MOVES[key]) {
      ev.preventDefault();
      handler({ type: 'move', dx: MOVES[key][0], dy: MOVES[key][1] });
    } else if (key === '.' || key === ' ') {
      ev.preventDefault();
      handler({ type: 'wait' });
    } else if (key === '1') handler({ type: 'shove' });
    else if (key === '2') handler({ type: 'brace' });
    else if (key === '3') handler({ type: 'stone' });
    else if (key === '4') handler({ type: 'eat' });
    else if (key === 'e') handler({ type: 'interact' });
    else if (key === 'r') handler({ type: 'restart' });
    else if (key === '?') handler({ type: 'help' });
  });
}
