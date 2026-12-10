// ===== Deep Seam core: levels + physics (no rendering) =====
const Core = (() => {
  const W = 32, H = 16, D = 4;
  const SY = 0.75; // world units per tile vertically: the caverns are 25% shorter than they are wide
  const G = 30, JUMP_V = 14, SPEED = 5, PH = 1.6 / SY, PW = 0.3, CONV = 2.2, MAXFALL = 26;
  const DRUM_R = 0.55, CRUMBLE_TIME = 0.6;

  // Legend: # rock  = ledge  ~ crumbling ledge  < > conveyor  ^ crystal spikes
  //         K key  S start  X exit gate (bottom-left of 2x2)
  const LEVELS = [
    {
      name: 'The Old Seam', air: 110,
      theme: { rock: '#6b4a3a', ledge: '#b07a3c', glow: '#ffb45a', fog: 0x120c0a, lamp: 0xffa860 },
      map: [
        '################################',
        '#..............................#',
        '#..K...................K.......#',
        '#=======.......=======...======#',
        '#..............................#',
        '#..............................#',
        '#.....=======......====........#',
        '#..............................#',
        '#...........K..................#',
        '#=====....=======.....========.#',
        '#..............................#',
        '#..............................#',
        '#.......=========.......=====..#',
        '#..............................#',
        '#S...........^..........K....X.#',
        '################################',
      ],
      guards: [
        { t: 'drum', r: 14, x0: 15.5, x1: 27.5, v: 2.4 },
        { t: 'drum', r: 8, x0: 22.6, x1: 29.4, v: 2.0 },
      ],
    },
    {
      name: 'Conveyor Hall', air: 110,
      theme: { rock: '#3a4f6b', ledge: '#5a86b8', glow: '#7fd0ff', fog: 0x080d14, lamp: 0x80c8ff },
      map: [
        '################################',
        '#..............................#',
        '#K.........................K...#',
        '#~~~~~~.......####......=======#',
        '#.............#..#.............#',
        '#.............#K.#.............#',
        '#....<<<<<<<<<#..#>>>>>>>>.....#',
        '#.............#..#.............#',
        '#.............#..#.............#',
        '#=====.........==........~~~~~.#',
        '#...........................K..#',
        '#..............................#',
        '#.....>>>>>>>>>>>>>>>>>>>>.....#',
        '#..............................#',
        '#S.......^..........^.......X..#',
        '################################',
      ],
      guards: [
        { t: 'drum', r: 14, x0: 11.5, x1: 18.5, v: 2.6 },
        { t: 'drum', r: 11, x0: 7.5, x1: 13.0, v: 2.0 },
      ],
    },
    {
      name: 'Crumbling Gallery', air: 120,
      theme: { rock: '#5d3b5e', ledge: '#b46ab0', glow: '#ff8cf0', fog: 0x100811, lamp: 0xff90e0 },
      map: [
        '################################',
        '#..............................#',
        '#...K.....................K....#',
        '#=======~~~~~~~~~~~~~~~~=======#',
        '#..............................#',
        '#..............................#',
        '#......====...........====.....#',
        '#..............................#',
        '#..K.......................K...#',
        '#~~~~~~~~=======...=======~~~..#',
        '#..............................#',
        '#..............................#',
        '#...====.....~~~~~~.....====...#',
        '#..............................#',
        '#S..^^^^^^^^^^^^^^^^^^^^^^^..X.#',
        '################################',
      ],
      guards: [
        { t: 'drum', r: 8, x0: 9.6, x1: 15.4, v: 1.8 },
        { t: 'drum', r: 2, x0: 9.0, x1: 22.0, v: 2.2 },
      ],
    },
    {
      name: 'Piston Works', air: 120,
      theme: { rock: '#4a4f45', ledge: '#9aa06a', glow: '#e8ff7a', fog: 0x0b0c09, lamp: 0xeaff9a },
      map: [
        '################################',
        '#..............................#',
        '#.K..........................K.#',
        '#=====..........##........=====#',
        '#...............##.............#',
        '#...............##.............#',
        '#.....====......##......====...#',
        '#...............##.............#',
        '#...............##.............#',
        '#..========.....##.....=======.#',
        '#...............##.............#',
        '#...............##.............#',
        '#===....................===....#',
        '#..............................#',
        '#S.....K......K......K......X..#',
        '################################',
      ],
      guards: [
        { t: 'piston', c: 7, y0: 1, y1: 4.6, v: 2.2, ph: 0 },
        { t: 'piston', c: 14, y0: 1, y1: 5.5, v: 2.6, ph: 0.5 },
        { t: 'piston', c: 21, y0: 1, y1: 5.0, v: 2.0, ph: 0.25 },
        { t: 'drum', r: 8, x0: 3.6, x1: 10.4, v: 1.8 },
      ],
    },
    {
      name: 'Crystal Vault', air: 130,
      theme: { rock: '#2f4a4a', ledge: '#4fa3a0', glow: '#7affea', fog: 0x061010, lamp: 0x90fff0 },
      map: [
        '################################',
        '#..............................#',
        '#..............^.......K.......#',
        '#...K....======#======.........#',
        '#.......................^......#',
        '#======.................====...#',
        '#...........^..................#',
        '#.........=====....=====.......#',
        '#..K...........................#',
        '#=====.......^.............K...#',
        '#.........=========....======..#',
        '#..............................#',
        '#....====..............====....#',
        '#..............................#',
        '#S........^^^.....^^^.....X....#',
        '################################',
      ],
      guards: [
        { t: 'drum', r: 14, x0: 13.6, x1: 17.4, v: 1.6 },
        { t: 'drum', r: 9, x0: 14.6, x1: 18.4, v: 1.5 },
        { t: 'piston', c: 21, y0: 1, y1: 5.0, v: 2.0, ph: 0.3 },
      ],
    },
    {
      name: 'The Last Lift', air: 140,
      theme: { rock: '#6b2f2f', ledge: '#c0603c', glow: '#ff7a4a', fog: 0x140606, lamp: 0xff8a5a },
      map: [
        '################################',
        '#.......................#......#',
        '#...K.............K.....#...X..#',
        '#=========......~~~~....#======#',
        '#.......................#......#',
        '#.......................#......#',
        '#....<<<<<<<....====....#===...#',
        '#.......................#......#',
        '#..........K............#..K...#',
        '#=====.......=======......=====#',
        '#..............................#',
        '#..............................#',
        '#....========....>>>>>>>>>>>===#',
        '#.......................#......#',
        '#S..........^^^.....K...#......#',
        '################################',
      ],
      guards: [
        { t: 'drum', r: 14, x0: 15.6, x1: 22.4, v: 2.2 },
        { t: 'drum', r: 11, x0: 5.6, x1: 12.4, v: 1.8 },
        { t: 'piston', c: 21, y0: 4, y1: 8.4, v: 1.8, ph: 0 },
        { t: 'drum', r: 8, x0: 26.6, x1: 29.4, v: 1.4 },
      ],
    },
  ];

  const TOP = new Set(['#', '=', '~', '<', '>']);

  function parseLevel(idx) {
    const def = LEVELS[idx];
    if (def.map.length !== H) throw new Error(def.name + ': rows ' + def.map.length);
    const grid = [], keys = [], crumble = [];
    let start = null, exit = null;
    def.map.forEach((row, r) => {
      if (row.length !== W) throw new Error(def.name + ': row ' + r + ' length ' + row.length);
      const g = row.split('');
      crumble.push(g.map(ch => (ch === '~' ? 1 : 0)));
      g.forEach((ch, c) => {
        if (ch === 'S') { start = { x: c + 0.5, y: H - 1 - r }; g[c] = '.'; }
        if (ch === 'K') { keys.push({ c, r, x: c + 0.5, y: H - 1 - r + 0.5, got: false }); g[c] = '.'; }
        if (ch === 'X') { exit = { c, r, x0: c, x1: c + 2, y0: H - 1 - r, y1: H + 1 - r }; g[c] = '.'; }
      });
      grid.push(g);
    });
    const guards = def.guards.map(g => {
      const o = Object.assign({}, g);
      if (o.t === 'drum') { o.x = o.x0; o.dir = 1; o.y = H - 1 - o.r + DRUM_R; o.rot = 0; }
      if (o.t === 'piston') { o.x = o.c + 0.5; o.b = o.y1; }
      return o;
    });
    return { idx, def, grid, keys, crumble, start, exit, guards, time: 0, open: false };
  }

  function tile(L, c, r) {
    if (c < 0 || c >= W || r < 0 || r >= H) return '#';
    if (r === 0 && c > 0 && c < W - 1) return '.'; // headroom: the roof sits above the top row
    return L.grid[r][c];
  }

  function newPlayer(L) {
    return { x: L.start.x, y: L.start.y, z: D / 2, vy: 0, grounded: false, coyote: 0, jumpBuf: 0, groundCh: null };
  }

  // any rock overlapping the box?
  function solidAt(L, x0, x1, y0, y1) {
    const c0 = Math.floor(x0), c1 = Math.floor(x1 - 1e-6);
    const rTop = H - 1 - Math.floor(y1 - 1e-6), rBot = H - 1 - Math.floor(y0 + 1e-6);
    for (let r = rTop; r <= rBot; r++)
      for (let c = c0; c <= c1; c++) if (tile(L, c, r) === '#') return true;
    return false;
  }

  function boxHit(ax0, ax1, ay0, ay1, bx0, bx1, by0, by1) {
    return ax0 < bx1 && ax1 > bx0 && ay0 < by1 && ay1 > by0;
  }

  // one physics substep. inp: {vx, vz (world, |v|<=1), jump (pressed this frame)}
  function stepPlayer(L, p, inp, dt, ev, opts) {
    opts = opts || {};
    if (inp.jump) p.jumpBuf = 0.13;
    p.jumpBuf -= dt; p.coyote -= dt;
    if (p.grounded) p.coyote = 0.1;
    if (p.jumpBuf > 0 && p.coyote > 0) {
      p.vy = JUMP_V; p.jumpBuf = 0; p.coyote = 0; p.grounded = false;
      ev && ev.push('jump');
    }
    let vx = inp.vx * SPEED;
    if (p.grounded && p.groundCh === '<') vx -= CONV;
    if (p.grounded && p.groundCh === '>') vx += CONV;

    // X
    const nx = p.x + vx * dt;
    if (!solidAt(L, nx - PW, nx + PW, p.y + 0.01, p.y + PH)) p.x = nx;
    else if (vx > 0) p.x = Math.floor(nx + PW) - PW - 1e-4;
    else if (vx < 0) p.x = Math.floor(nx - PW) + 1 + PW + 1e-4;

    // Z (corridor depth)
    p.z = Math.min(D - PW - 0.05, Math.max(PW + 0.05, p.z + inp.vz * SPEED * dt));

    // Y
    const prevY = p.y;
    p.vy = Math.max(p.vy - G * dt, -MAXFALL);
    p.y += p.vy * dt;
    p.grounded = false; p.groundCh = null;
    const c0 = Math.floor(p.x - PW + 0.02), c1 = Math.floor(p.x + PW - 0.02);
    if (p.vy <= 0) {
      for (let t = Math.floor(prevY + 1e-6); t > p.y - 1e-9; t--) {
        if (t > prevY + 1e-6) continue;
        const r = H - t;
        let hit = null, centre = null;
        for (let c = c0; c <= c1; c++) {
          const ch = tile(L, c, r);
          if (TOP.has(ch) && !(ch !== '#' && p.passed && p.passed.has(r * W + c))) { hit = hit || ch; if (c === Math.floor(p.x)) centre = ch; }
        }
        if (hit) {
          p.y = t; p.vy = 0; p.grounded = true; p.groundCh = centre || hit;
          if (p.passed) p.passed.clear();
          if (!opts.noCrumble) {
            for (let c = c0; c <= c1; c++) if (tile(L, c, r) === '~') {
              L.crumble[r][c] -= dt / CRUMBLE_TIME;
              if (L.crumble[r][c] <= 0) { L.grid[r][c] = '.'; ev && ev.push('crumbled'); }
            }
          }
          break;
        }
      }
    } else {
      const prevHead = prevY + PH, head = p.y + PH;
      // ledges your head passes up through on this jump won't catch you on the way down
      p.passed = p.passed || new Set();
      for (let b = Math.ceil(prevHead - 1e-6); b < head + 0.25; b++) {
        const r = H - b, rr = H - 1 - b;
        for (let c = c0; c <= c1; c++) {
          const ch = tile(L, c, r), sb = H - r - 0.25;
          if (TOP.has(ch) && ch !== '#' && prevHead <= sb + 1e-6 && head > sb) p.passed.add(r * W + c);
        }
      }
      for (let b = Math.ceil(prevHead - 1e-6); b < head; b++) {
        const r = H - 1 - b;
        let blocked = false;
        for (let c = c0; c <= c1; c++) if (tile(L, c, r) === '#') blocked = true;
        if (blocked) { p.y = b - PH - 1e-4; p.vy = 0; ev && ev.push('bonk'); break; }
      }
    }
    if (p.y < -5) p.y = 1; // safety
  }

  function hazardHit(L, p) {
    const x0 = p.x - PW + 0.1, x1 = p.x + PW - 0.1, y0 = p.y, y1 = p.y + PH - 0.1;
    const cA = Math.floor(x0), cB = Math.floor(x1);
    const rA = H - 1 - Math.floor(y1), rB = H - 1 - Math.floor(y0);
    for (let r = rA; r <= rB; r++) for (let c = cA; c <= cB; c++)
      if (tile(L, c, r) === '^' && boxHit(x0, x1, y0, y1, c + 0.15, c + 0.85, H - 1 - r, H - 1 - r + 0.55)) return true;
    return false;
  }

  function updateGuards(L, dt) {
    for (const g of L.guards) {
      if (g.t === 'drum') {
        g.x += g.dir * g.v * dt;
        if (g.x > g.x1) { g.x = g.x1; g.dir = -1; }
        if (g.x < g.x0) { g.x = g.x0; g.dir = 1; }
        g.rot -= g.dir * g.v * dt / DRUM_R;
      } else if (g.t === 'piston') {
        const span = g.y1 - g.y0, period = 2 * span / g.v;
        let ph = ((L.time / period) + g.ph) % 1;
        // fast slam down, slow rise
        const k = ph < 0.3 ? 1 - ph / 0.3 : (ph - 0.3) / 0.7;
        g.b = g.y0 + span * (ph < 0.3 ? k * k : Math.min(1, k * 1.15));
        g.down = ph < 0.3;
      }
    }
  }

  function guardHit(L, p) {
    const x0 = p.x - PW + 0.08, x1 = p.x + PW - 0.08, y0 = p.y + 0.05, y1 = p.y + PH - 0.1;
    for (const g of L.guards) {
      if (g.t === 'drum') {
        const cx = Math.max(x0, Math.min(g.x, x1)), cy = Math.max(y0, Math.min(g.y, y1));
        const dx = g.x - cx, dy = g.y - cy, rr = DRUM_R * 0.92;
        if (dx * dx + dy * dy < rr * rr) return true;
      } else if (g.t === 'piston') {
        if (boxHit(x0, x1, y0, y1, g.x - 0.52, g.x + 0.52, g.b, g.b + 0.9)) return true;
      }
    }
    return false;
  }

  function collectKeys(L, p) {
    let n = 0;
    for (const k of L.keys) if (!k.got && Math.abs(p.x - k.x) < 0.75 && k.y > p.y - 0.3 && k.y < p.y + PH + 0.3) { k.got = true; n++; }
    if (L.keys.every(k => k.got)) L.open = true;
    return n;
  }

  function atExit(L, p) {
    const e = L.exit;
    return L.open && p.x > e.x0 + 0.3 && p.x < e.x1 - 0.3 && p.y >= e.y0 - 0.01 && p.y < e.y0 + 1;
  }

  return { W, H, D, SY, G, JUMP_V, SPEED, PH, PW, DRUM_R, LEVELS, parseLevel, tile, newPlayer, stepPlayer, hazardHit, updateGuards, guardHit, collectKeys, atExit, TOP };
})();
if (typeof module !== 'undefined') module.exports = Core;
