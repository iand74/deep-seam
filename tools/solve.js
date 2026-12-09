// Reachability check: can every key and the exit be reached (ignoring guardians)?
const Core = require('../src/core.js');
const dt = 1 / 120;
function run(idx) {
  const L = Core.parseLevel(idx);
  const seen = new Set(), queue = [];
  const keysGot = new Set(); let exitOK = false;
  const key = p => Math.round(p.x * 20) + ',' + p.y;
  const push = p => { const k = key(p); if (!seen.has(k)) { seen.add(k); queue.push({ x: p.x, y: p.y }); } };
  const s = Core.newPlayer(L);
  // settle
  for (let i = 0; i < 60; i++) Core.stepPlayer(L, s, { vx: 0, vz: 0 }, dt, null, { noCrumble: true });
  push(s);
  const plans = [];
  for (const jump of [true, false]) for (const d1 of [-1, 0, 1]) for (const t1 of [0.05, 0.15, 0.3, 0.5]) for (const d2 of [-1, 0, 1]) plans.push({ jump, d1, t1, d2 });
  while (queue.length) {
    const st = queue.shift();
    for (const pl of plans) {
      if (!pl.jump && pl.d1 === 0 && pl.d2 === 0) continue;
      const p = Core.newPlayer(L); p.x = st.x; p.y = st.y; p.grounded = true;
      let t = 0, ok = true, airborne = false;
      for (let i = 0; i < 400; i++) {
        const d = t < pl.t1 ? pl.d1 : pl.d2;
        Core.stepPlayer(L, p, { vx: d, vz: 0, jump: pl.jump && i === 0 }, dt, null, { noCrumble: true });
        t += dt;
        if (Core.hazardHit(L, p)) { ok = false; break; }
        L.keys.forEach((k, ki) => { if (Math.abs(p.x - k.x) < 0.75 && k.y > p.y - 0.3 && k.y < p.y + Core.PH + 0.3) keysGot.add(ki); });
        const e = L.exit; if (p.x > e.x0 + 0.3 && p.x < e.x1 - 0.3 && p.y >= e.y0 - 0.01 && p.y < e.y0 + 1) exitOK = true;
        if (!p.grounded) airborne = true;
        if (p.grounded && (airborne || t >= pl.t1)) break;
      }
      if (ok && p.grounded) push(p);
    }
  }
  if(process.env.DBG) console.log([...seen].filter(s=>s.endsWith(","+process.env.DBG)).map(s=>s.split(",")[0]/20).sort((a,b)=>a-b).join(" "));
  return { name: L.def.name, keys: keysGot.size + '/' + L.keys.length, exitOK, states: seen.size };
}
for (let i = 0; i < Core.LEVELS.length; i++) console.log(JSON.stringify(run(i)));
