// ===== Deep Seam: rendering, input, audio, game flow =====
{
'use strict';
const C = Core, W = C.W, H = C.H, D = C.D;
const $ = id => document.getElementById(id);
const store = {
  get() { try { return JSON.parse(localStorage.getItem('deepseam.v1')) || {}; } catch (e) { return {}; } },
  set(o) { try { localStorage.setItem('deepseam.v1', JSON.stringify(o)); } catch (e) {} },
};
const saved = store.get();
const touch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && !matchMedia('(pointer: fine)').matches);
document.body.classList.toggle('touch', touch);
let quality = saved.q || (touch ? 'med' : 'high');

// ---------- renderer / scene ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 90);
camera.rotation.order = 'YXZ';
scene.add(camera);

const spot = new THREE.SpotLight(0xfff0d8, 2.8, 34, 0.62, 0.55, 1.2);
spot.position.set(0.18, 0.14, 0.05);
spot.target.position.set(0, -0.2, -4);
camera.add(spot); camera.add(spot.target);
spot.shadow.camera.near = 0.3; spot.shadow.camera.far = 34;
spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03;
const fill = new THREE.PointLight(0xffe2c0, 0.35, 5, 2); // soft glow around the player
camera.add(fill);
const hemi = new THREE.HemisphereLight(0xffffff, 0x0a0806, 0.3);
scene.add(hemi);

function applyQuality() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, { low: 1, med: 1.5, high: 2 }[quality]));
  const sh = quality !== 'low';
  renderer.shadowMap.enabled = sh;
  spot.castShadow = sh;
  const ms = quality === 'high' ? 2048 : 1024;
  if (spot.shadow.mapSize.x !== ms) {
    spot.shadow.mapSize.set(ms, ms);
    if (spot.shadow.map) { spot.shadow.map.dispose(); spot.shadow.map = null; }
  }
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  if (dust) dust.points.visible = quality !== 'low';
  document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('on', b.dataset.q === quality));
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 85 : 72;
  camera.updateProjectionMatrix();
  const mm = $('mini'); const s = w < 700 ? 4 : 6;
  mm.width = W * s; mm.height = H * s; mm.dataset.s = s;
}
window.addEventListener('resize', resize);

// ---------- procedural textures ----------
function hash2(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, px, py, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const mx = a => ((a % px) + px) % px, my = a => ((a % py) + py) % py;
  const a = hash2(mx(xi), my(yi), s), b = hash2(mx(xi + 1), my(yi), s), c = hash2(mx(xi), my(yi + 1), s), d = hash2(mx(xi + 1), my(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(u, v, px, py, oct, s) {
  let t = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { t += amp * vnoise(u * px * f, v * py * f, px * f, py * f, s + i * 17); n += amp; amp *= 0.5; f *= 2; }
  return t / n;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function genTex(N, fn) {
  const cc = document.createElement('canvas'), bc = document.createElement('canvas');
  cc.width = cc.height = bc.width = bc.height = N;
  const cx = cc.getContext('2d'), bx = bc.getContext('2d');
  const ci = cx.createImageData(N, N), bi = bx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = fn(x / N, y / N), i = (y * N + x) * 4;
    ci.data[i] = Math.min(255, Math.max(0, o[0] * 255)); ci.data[i + 1] = Math.min(255, Math.max(0, o[1] * 255));
    ci.data[i + 2] = Math.min(255, Math.max(0, o[2] * 255)); ci.data[i + 3] = 255;
    const hb = Math.min(255, Math.max(0, o[3] * 255));
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = hb; bi.data[i + 3] = 255;
  }
  cx.putImageData(ci, 0, 0); bx.putImageData(bi, 0, 0);
  const map = new THREE.CanvasTexture(cc), bump = new THREE.CanvasTexture(bc);
  map.encoding = THREE.sRGBEncoding;
  [map, bump].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; });
  return { map, bump };
}

function rockTex(th) {
  const base = hex(th.rock);
  return genTex(256, (u, v) => {
    const n = fbm(u, v, 4, 4, 5, 11), n2 = fbm(u, v, 8, 8, 4, 29);
    const ridge = 1 - Math.abs(fbm(u, v, 3, 3, 4, 51) - 0.5) * 2;
    const crack = smooth(0.88, 0.97, ridge);
    const strata = 0.5 + 0.5 * Math.sin((v * 6 + n * 1.4) * Math.PI * 2);
    const h = n * 0.7 + n2 * 0.3 - crack * 0.5;
    const sh = (0.35 + 1.0 * h + strata * 0.08) * (1 - crack * 0.55);
    const t = (n2 - 0.5) * 0.5;
    return [base[0] * sh * (1 + t), base[1] * sh, base[2] * sh * (1 - t), h];
  });
}
function brickTex(th) {
  const base = mix(hex(th.rock), [0.75, 0.7, 0.62], 0.25);
  return genTex(256, (u, v) => {
    const row = Math.floor(v * 2), off = (row % 2) * 0.25, uu = (u + off) % 1;
    const col = Math.floor(uu * 2), bu = uu * 2 - col, bv = v * 2 - row;
    const e = Math.min(bu, 1 - bu, bv * 0.5, (1 - bv) * 0.5);
    const id = hash2(col + row * 7, row, 5), n = fbm(u, v, 8, 8, 4, 3), n2 = fbm(u, v, 24, 24, 2, 8);
    const bevel = smooth(0.012, 0.07, e);
    const chip = n2 > 0.72 ? 0.25 : 0;
    const h = bevel * (0.7 + 0.3 * n) - chip * bevel;
    const mort = mix(base, [0.1, 0.09, 0.08], 0.75);
    const brick = base.map(c => c * (0.55 + 0.45 * id) * (0.65 + 0.6 * n) * (1 - chip * 0.6));
    return [...mix(mort, brick, bevel), h];
  });
}
function plankTex(th) {
  const base = hex(th.ledge);
  return genTex(256, (u, v) => {
    const b = Math.floor(v * 4), bv = v * 4 - b, id = hash2(b, 0, 9);
    const g = fbm(u, v, 4, 16, 3, b + 3);
    const grain = 0.5 + 0.5 * Math.sin((u * 6 + g * 2.2 + id * 3) * Math.PI * 2);
    const gap = bv < 0.05 || bv > 0.95;
    const nail = Math.min(Math.hypot((u - 0.07) * 4, bv - 0.5), Math.hypot((u - 0.93) * 4, bv - 0.5)) < 0.09;
    if (gap) return [0.04, 0.03, 0.02, 0];
    if (nail) return [0.55, 0.55, 0.58, 1];
    const s = (0.55 + 0.35 * id) * (0.7 + 0.3 * grain) * (0.85 + 0.3 * fbm(u, v, 8, 8, 3, 77));
    return [base[0] * s, base[1] * s, base[2] * s, 0.55 + 0.25 * grain];
  });
}
function crumbleTex(th) {
  const base = mix(hex(th.ledge), [0.55, 0.45, 0.32], 0.55);
  return genTex(256, (u, v) => {
    const n = fbm(u, v, 16, 16, 3, 41), n2 = fbm(u, v, 32, 32, 2, 43);
    const peb = smooth(0.45, 0.62, n), ridge = 1 - Math.abs(fbm(u, v, 4, 4, 3, 45) - 0.5) * 2;
    const crack = smooth(0.9, 0.97, ridge);
    const s = (0.5 + 0.5 * peb + 0.2 * n2) * (1 - crack * 0.7);
    return [base[0] * s, base[1] * s, base[2] * s, peb * 0.8 + n2 * 0.2 - crack * 0.6];
  });
}
function beltTex(th) {
  const g = mix(hex(th.glow), [0.9, 0.9, 0.9], 0.2);
  return genTex(128, (u, v) => {
    const f = (u * 4 + Math.abs(((v * 4) % 1) - 0.5) * 0.9) % 1;
    const n = fbm(u, v, 8, 8, 3, 61);
    if (f < 0.28) return [g[0] * 0.75, g[1] * 0.75, g[2] * 0.75, 1];
    const r = 0.07 + 0.05 * n;
    return [r, r, r * 1.08, 0.35 + 0.2 * n];
  });
}
const shared = {};
function sharedTex() {
  if (shared.hazard) return;
  shared.hazard = genTex(256, (u, v) => {
    const s = ((u + v) * 4) % 1 < 0.5;
    const n = fbm(u, v, 8, 8, 4, 91), wear = smooth(0.62, 0.75, n);
    const c = s ? [0.95, 0.66, 0.08] : [0.06, 0.06, 0.06];
    return [...mix(c, [0.45, 0.44, 0.42], wear), 0.6 - wear * 0.3];
  });
  shared.metal = genTex(256, (u, v) => {
    const n = fbm(u, v, 2, 64, 3, 13), sc = fbm(u, v, 16, 16, 3, 17);
    const s = 0.5 + 0.25 * n + (sc > 0.7 ? -0.15 : 0);
    return [s * 0.95, s * 0.96, s, n];
  });
  const gc = document.createElement('canvas'); gc.width = gc.height = 128;
  const gx = gc.getContext('2d'), gr = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  gx.fillStyle = gr; gx.fillRect(0, 0, 128, 128);
  shared.glow = new THREE.CanvasTexture(gc);
  shared.portal = genTex(128, (u, v) => {
    const n = fbm(u, v, 4, 2, 4, 101), w = smooth(0.4, 0.8, fbm(u, v, 6, 3, 3, 103));
    const s = 0.25 + n * 0.5 + w * 0.6; return [s, s, s, 0];
  }).map;
  shared.fall = genTex(128, (u, v) => { const n = fbm(u, v, 24, 2, 3, 301), st = smooth(0.42, 0.8, n); return [st, st, st, 0]; }).map;
  shared.fall.repeat.set(1, 3);
  const hc = document.createElement('canvas'); hc.width = 4; hc.height = 128;
  const hx = hc.getContext('2d'), hg = hx.createLinearGradient(0, 0, 0, 128);
  hg.addColorStop(0, 'rgba(255,255,255,0.9)'); hg.addColorStop(0.5, 'rgba(255,255,255,0.35)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
  hx.fillStyle = hg; hx.fillRect(0, 0, 4, 128);
  shared.shaft = new THREE.CanvasTexture(hc);
  const sc = document.createElement('canvas'); sc.width = 256; sc.height = 72;
  const sx = sc.getContext('2d');
  sx.fillStyle = '#0d0d0d'; sx.fillRect(0, 0, 256, 72);
  sx.strokeStyle = '#e8b020'; sx.lineWidth = 6; sx.strokeRect(5, 5, 246, 62);
  sx.fillStyle = '#ffffff'; sx.font = '700 44px Bungee, Impact, sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle';
  sx.fillText('EXIT', 128, 39);
  shared.sign = new THREE.CanvasTexture(sc); shared.sign.encoding = THREE.sRGBEncoding;
}

// geometry with world-scaled UVs so textures tile at 1 repeat per unit
function worldUV(geo, s) {
  s = s || 1;
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    let u, v;
    if (ax > 0.5) { u = p.getZ(i); v = p.getY(i); }
    else if (ay > 0.5) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * s, v * s);
  }
  uv.needsUpdate = true;
  return geo;
}
function std(o, envI) {
  const m = new THREE.MeshStandardMaterial(o);
  m.envMapIntensity = envI == null ? 0.45 : envI;
  return m;
}
function glowSprite(color, size, opacity) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: shared.glow, color, transparent: true, opacity: opacity == null ? 0.8 : opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.set(size, size, 1);
  return s;
}

// environment for metal reflections
function buildEnv() {
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene();
  const gc = document.createElement('canvas'); gc.width = 4; gc.height = 64;
  const gx = gc.getContext('2d'), gr = gx.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#5a4636'); gr.addColorStop(0.5, '#1a1410'); gr.addColorStop(1, '#070605');
  gx.fillStyle = gr; gx.fillRect(0, 0, 4, 64);
  const gt = new THREE.CanvasTexture(gc);
  es.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: gt })));
  const lm = new THREE.MeshBasicMaterial({ color: 0xffd8a0 });
  [[4, 5, -3], [-5, 3, 2], [1, 6, 5]].forEach(p => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 1.5), lm); b.position.set(p[0], p[1], p[2]); es.add(b); });
  const t = pm.fromScene(es, 0.04).texture;
  pm.dispose();
  return t;
}

// ---------- particles ----------
class Pool {
  constructor(n, additive, size) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.grav = new Float32Array(n); this.base = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -100;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = g;
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, map: shared.glow, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  spawn(x, y, z, vx, vy, vz, c, life, grav) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.base.set(c, i * 3); this.col.set(c, i * 3);
    this.life[i] = this.max[i] = life; this.grav[i] = grav || 0;
  }
  burst(x, y, z, count, speed, c, life, grav, up) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 2 - 1, s = speed * (0.4 + Math.random() * 0.6);
      const r = Math.sqrt(1 - e * e);
      this.spawn(x, y, z, Math.cos(a) * r * s, e * s + (up || 0), Math.sin(a) * r * s, c, life * (0.6 + Math.random() * 0.6), grav);
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) { this.pos[j + 1] = -100; continue; }
      this.vel[j + 1] -= this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const f = Math.min(1, this.life[i] / this.max[i] * 1.5);
      this.col[j] = this.base[j] * f; this.col[j + 1] = this.base[j + 1] * f; this.col[j + 2] = this.base[j + 2] * f;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
  clear() { this.life.fill(0); for (let i = 0; i < this.n; i++) this.pos[i * 3 + 1] = -100; }
}
let sparks = null, debris = null, dust = null;

function makeDust() {
  const n = 900, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = rnd(-4, W + 4); pos[i * 3 + 1] = rnd(-8, H + 6); pos[i * 3 + 2] = rnd(-10, D + 10); seed[i] = Math.random() * 100; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ size: 0.06, map: shared.glow, color: 0xffe0b0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(g, m); points.frustumCulled = false; scene.add(points);
  return { points, pos, seed, n, update(dt, t) {
    for (let i = 0; i < n; i++) {
      const s = seed[i];
      pos[i * 3] += Math.sin(t * 0.3 + s) * 0.05 * dt;
      pos[i * 3 + 1] += (Math.sin(t * 0.21 + s * 2) * 0.06 - 0.02) * dt;
      pos[i * 3 + 2] += Math.cos(t * 0.27 + s) * 0.05 * dt;
      if (pos[i * 3 + 1] < -8) pos[i * 3 + 1] = H + 6;
    }
    g.attributes.position.needsUpdate = true;
  } };
}

// ---------- level construction ----------
let world = null, LV = null, texCache = { idx: -1, T: null };
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
function place(inst, i, x, y, z, rx, ry, rz, sx, sy, sz) {
  tmpE.set(rx || 0, ry || 0, rz || 0); tmpQ.setFromEuler(tmpE);
  tmpV.set(x, y, z); tmpS.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
  tmpM.compose(tmpV, tmpQ, tmpS); inst.setMatrixAt(i, tmpM);
}
function instanced(geo, mat, list, shadow) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  list.forEach((a, i) => place(m, i, ...a));
  m.count = list.length; m.instanceMatrix.needsUpdate = true;
  m.castShadow = !!shadow; m.receiveShadow = true;
  world.add(m); return m;
}
let clones = [];
function disposeWorld() {
  clones.forEach(t => t.dispose()); clones = [];
  if (!world) return;
  world.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach(m => m.dispose());
  });
  scene.remove(world); world = null;
}
function themeTextures(L) {
  if (texCache.idx === L.idx) return texCache.T;
  if (texCache.T) Object.values(texCache.T).forEach(t => { t.map.dispose(); t.bump.dispose(); });
  const th = L.def.theme;
  const T = { rock: rockTex(th), brick: brickTex(th), plank: plankTex(th), crumble: crumbleTex(th), belt: beltTex(th) };
  T.wall = { map: T.rock.map.clone(), bump: T.rock.bump.clone() };
  [T.wall.map, T.wall.bump].forEach(t => { t.needsUpdate = true; t.repeat.set(W / 3, H / 3); });
  texCache = { idx: L.idx, T };
  return T;
}

function buildLevel(L) {
  disposeWorld();
  sharedTex();
  world = new THREE.Group(); scene.add(world);
  const th = L.def.theme, T = themeTextures(L);
  scene.fog = new THREE.FogExp2(th.fog, 0.022);
  scene.background = new THREE.Color(th.fog);
  hemi.color.set(th.glow); hemi.intensity = 0.32;
  spot.color.set(0xfff0d8).lerp(new THREE.Color(th.lamp), 0.12);

  const rockMat = std({ map: T.rock.map, bumpMap: T.rock.bump, bumpScale: 0.06, roughness: 0.92, metalness: 0.0 }, 0.25);
  const wallMat = std({ map: T.wall.map, bumpMap: T.wall.bump, bumpScale: 0.08, roughness: 0.95 }, 0.2);
  const brickMat = std({ map: T.brick.map, bumpMap: T.brick.bump, bumpScale: 0.05, roughness: 0.85 }, 0.3);
  const plankMat = std({ map: T.plank.map, bumpMap: T.plank.bump, bumpScale: 0.03, roughness: 0.75 }, 0.3);
  const metalMat = std({ map: shared.metal.map, bumpMap: shared.metal.bump, bumpScale: 0.01, roughness: 0.35, metalness: 0.9, color: 0x9a9ea6 }, 1.0);
  const darkMetal = std({ map: shared.metal.map, roughness: 0.5, metalness: 0.85, color: 0x3a3c40 }, 0.8);
  const hazardMat = std({ map: shared.hazard.map, bumpMap: shared.hazard.bump, bumpScale: 0.02, roughness: 0.5, metalness: 0.55 }, 0.7);

  buildCavern(L, T, th, rockMat);
  // the playable strip: a stone causeway over the chasm, a rock arch overhead, chunky masonry piers
  const inner = [];
  for (let r = 1; r < H - 1; r++) for (let c = 1; c < W - 1; c++) if (L.grid[r][c] === '#') inner.push([c + 0.5, H - 1 - r + 0.5, D / 2]);
  instanced(worldUV(new THREE.BoxGeometry(1, 1, D + 3)), brickMat, inner, true);
  const causeMat = std({ map: T.rock.map, bumpMap: T.rock.bump, bumpScale: 0.06, roughness: 0.9 }, 0.25);
  const cause = new THREE.Mesh(worldUV(new THREE.BoxGeometry(W - 2, 1.4, D + 0.9), 1 / 3), causeMat);
  cause.position.set(W / 2, 0.3, D / 2); cause.receiveShadow = true; world.add(cause);
  const arch = new THREE.Mesh(worldUV(new THREE.BoxGeometry(W, 1.6, D + 2.4), 1 / 3), causeMat);
  arch.position.set(W / 2, H - 0.2, D / 2); arch.receiveShadow = true; world.add(arch);
  const colGeo = new THREE.CylinderGeometry(1.0, 1.9, 12, 12, 8);
  { const p = colGeo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (hash2(i, 7, 3) - 0.5) * 0.35; p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } colGeo.computeVertexNormals(); }
  instanced(colGeo, rockMat, [4, 10.5, 16, 21.5, 28].map(x => [x, -6.4, D / 2, 0, rnd(0, 6), 0]), false);

  // ledges, conveyors, crumble
  const slab = worldUV(new THREE.BoxGeometry(1, 0.25, D));
  const ledges = [], convL = [], convR = [];
  LV.crumbleMeshes = [];
  const crumbleMat = std({ map: T.crumble.map, bumpMap: T.crumble.bump, bumpScale: 0.05, roughness: 0.95 }, 0.2);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = L.grid[r][c], y = H - r - 0.125;
    if (ch === '=') ledges.push([c + 0.5, y, D / 2]);
    if (ch === '<') convL.push([c + 0.5, y, D / 2]);
    if (ch === '>') convR.push([c + 0.5, y, D / 2]);
    if (ch === '~') {
      const m = new THREE.Mesh(slab, crumbleMat.clone()); m.position.set(c + 0.5, y, D / 2);
      m.castShadow = m.receiveShadow = true; m.userData = { r, c, y }; world.add(m); LV.crumbleMeshes.push(m);
    }
  }
  instanced(slab, plankMat, ledges, true);
  const beltL = T.belt.map.clone(); beltL.needsUpdate = true;
  const beltR = T.belt.map.clone(); beltR.needsUpdate = true;
  clones.push(beltL, beltR);
  LV.belts = [{ t: beltL, d: -1 }, { t: beltR, d: 1 }];
  const beltMat = t => std({ map: t, bumpMap: T.belt.bump, bumpScale: 0.03, roughness: 0.6, metalness: 0.2 }, 0.4);
  instanced(slab, beltMat(beltL), convL, true);
  instanced(slab, beltMat(beltR), convR, true);

  // steel beams under every run of ledge, plus rollers at conveyor ends
  const beams = [], rollers = [];
  LV.convRuns = [];
  for (let r = 1; r < H - 1; r++) {
    let c = 1;
    while (c < W - 1) {
      const ch = L.grid[r][c];
      if ('=~<>'.includes(ch)) {
        let e = c; while (e + 1 < W - 1 && '=~<>'.includes(L.grid[r][e + 1])) e++;
        const len = e - c + 1, y = H - r - 0.25 - 0.07;
        beams.push([c + len / 2, y, 0.32, 0, 0, 0, len, 1, 1], [c + len / 2, y, D - 0.32, 0, 0, 0, len, 1, 1]);
        if (ch === '<' || ch === '>') { LV.convRuns.push({ x: c + len / 2, y: H - r, z: D / 2 }); rollers.push([c, H - r - 0.125, D / 2, Math.PI / 2, 0, 0], [e + 1, H - r - 0.125, D / 2, Math.PI / 2, 0, 0]); }
        c = e + 1;
      } else c++;
    }
  }
  instanced(new THREE.BoxGeometry(1, 0.14, 0.14), darkMetal, beams, true);
  instanced(new THREE.CylinderGeometry(0.14, 0.14, D, 14), metalMat, rollers, true);

  // crystal spikes
  const spikes = [];
  LV.spikeGlows = [];
  const sc = new THREE.Color(0xff2a5a);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (L.grid[r][c] === '^') {
    const yb = H - 1 - r;
    for (let k = 0; k < 11; k++) {
      const h = rnd(0.28, 0.62);
      spikes.push([c + rnd(0.2, 0.8), yb + h / 2 - 0.02, rnd(0.25, D - 0.25), rnd(-0.35, 0.35), rnd(0, 6), rnd(-0.35, 0.35), rnd(0.8, 1.4), h, rnd(0.8, 1.4)]);
    }
    const g = glowSprite(sc, 1.5, 0.55); g.position.set(c + 0.5, yb + 0.3, D / 2); world.add(g);
    const g2 = glowSprite(sc, 1.1, 0.4); g2.position.set(c + 0.5, yb + 0.3, 0.8); world.add(g2);
    const g3 = glowSprite(sc, 1.1, 0.4); g3.position.set(c + 0.5, yb + 0.3, D - 0.8); world.add(g3);
    LV.spikeGlows.push(g, g2, g3);
  }
  const crystalMat = std({ color: 0xff3d6e, emissive: 0xc0103a, emissiveIntensity: 0.7, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92 }, 1.2);
  instanced(new THREE.ConeGeometry(0.075, 1, 5), crystalMat, spikes, true);

  // ---- set dressing ----
  // safety railings along both edges of every walkway, and cables hanging the ledges from the arch
  const railMat = std({ color: 0xc9971c, roughness: 0.55, metalness: 0.6 }, 0.7);
  const cableMat = std({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.6 }, 0.5);
  const rposts = [], rrails = [], hang = [];
  const railRun = (c0, c1, top, cables) => {
    for (const z of [0.04, D - 0.04]) {
      rrails.push([(c0 + c1 + 1) / 2, top + 1.0, z, 0, 0, 0, c1 - c0 + 1, 1, 1], [(c0 + c1 + 1) / 2, top + 0.5, z, 0, 0, 0, c1 - c0 + 1, 1, 1]);
      for (let c = c0; c <= c1 + 1; c++) rposts.push([c, top + 0.5, z]);
    }
    if (cables) for (const x of [c0 + 0.3, c1 + 0.7]) for (const z of [-0.14, D + 0.14]) {
      const len = H - 1 - (top - 0.25); hang.push([x, top - 0.25 + len / 2, z, 0, 0, 0, 1, len, 1]);
    }
  };
  railRun(1, W - 2, 1, false);
  for (let r = 1; r < H - 1; r++) {
    let c = 1;
    while (c < W - 1) {
      if ('=<>'.includes(L.grid[r][c])) { let e = c; while (e + 1 < W - 1 && '=<>'.includes(L.grid[r][e + 1])) e++; railRun(c, e, H - r, true); c = e + 1; }
      else c++;
    }
  }
  instanced(new THREE.BoxGeometry(0.06, 1.0, 0.06), railMat, rposts, true);
  instanced(new THREE.BoxGeometry(1, 0.05, 0.05), railMat, rrails, true);
  instanced(new THREE.CylinderGeometry(0.022, 0.022, 1, 5), cableMat, hang, true);

  // mine-cart rails on the cavern floor
  const timberMat = std({ map: T.plank.map, bumpMap: T.plank.bump, bumpScale: 0.03, roughness: 0.8, color: 0x8a6a50 }, 0.2);
  const rails = [], sleepers = [];
  rails.push([W / 2, 1.04, 1.35, 0, 0, 0, W - 2, 1, 1], [W / 2, 1.04, D - 1.35, 0, 0, 0, W - 2, 1, 1]);
  for (let x = 1.4; x < W - 1.2; x += 0.75) sleepers.push([x, 1.012, D / 2, 0, rnd(-0.04, 0.04), 0]);
  instanced(new THREE.BoxGeometry(1, 0.07, 0.07), metalMat, rails, true);
  instanced(worldUV(new THREE.BoxGeometry(0.2, 0.05, 2.0)), timberMat, sleepers, true);

  // stalactites from the ceiling, rubble along the walls, boulders bulging from walls
  const stal = [], rubble = [], boulders = [];
  for (let i = 0; i < 70; i++) { const h = rnd(0.2, 0.9); stal.push([rnd(1.2, W - 1.2), H - 1 - h / 2, rnd(-1, D + 1), Math.PI + rnd(-0.1, 0.1), rnd(0, 6), 0, rnd(0.7, 1.6), h, rnd(0.7, 1.6)]); }
  instanced(new THREE.ConeGeometry(0.1, 1, 6), rockMat, stal, true);
  for (let r = 1; r < H; r++) for (let c = 1; c < W - 1; c++) {
    if (!C.TOP.has(L.grid[r][c]) || L.grid[r - 1][c] !== '.') continue;
    const top = H - r + (L.grid[r][c] === '#' ? 0 : 0);
    for (let k = 0; k < 2; k++) if (Math.random() < 0.7) {
      const s = rnd(0.05, 0.16), z = Math.random() < 0.5 ? rnd(0.1, 0.5) : rnd(D - 0.5, D - 0.1);
      rubble.push([c + Math.random(), top + s * 0.5, z, rnd(0, 6), rnd(0, 6), rnd(0, 6), s, s * rnd(0.6, 1), s]);
    }
  }
  instanced(new THREE.DodecahedronGeometry(1, 0), rockMat, rubble, true);

  // lanterns
  LV.lamps = [];
  const spots = [[6, 4, -0.4], [24, 7, -0.4], [14, 10, D + 0.4]];
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.lamp).multiplyScalar(1.6) });
  spots.forEach(([c0, r0, z]) => {
    let r = r0; while (r < H - 2 && L.grid[r][c0] !== '.') r++;
    const g = new THREE.Group(); g.position.set(c0 + 0.5, H - 1 - r + 0.55, z); world.add(g);
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.3), darkMetal); br.position.set(0, 0.25, z < 1 ? -0.08 : 0.08); g.add(br);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 0.08, 10), darkMetal); cap.position.y = 0.16; g.add(cap);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), bulbMat); g.add(bulb);
    for (let k = 0; k < 4; k++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.26, 0.015), darkMetal); const a = k * Math.PI / 2; bar.position.set(Math.cos(a) * 0.1, 0.02, Math.sin(a) * 0.1); g.add(bar); }
    const halo = glowSprite(th.lamp, 1.6, 0.6); g.add(halo);
    const light = new THREE.PointLight(th.lamp, 1.1, 9, 2); light.position.set(0, 0, z < 1 ? 0.3 : -0.3); g.add(light);
    LV.lamps.push({ light, halo, seed: Math.random() * 10 });
  });

  // keys: golden gems with halo and orbiting sparkles
  const gemMat = std({ color: 0xffd24a, emissive: 0xffa800, emissiveIntensity: 0.55, metalness: 0.9, roughness: 0.18 }, 1.6);
  const gemGeo = new THREE.OctahedronGeometry(0.2, 0);
  LV.keyObjs = L.keys.map(k => {
    const g = new THREE.Group(); g.position.set(k.x, k.y, D / 2); world.add(g);
    const gem = new THREE.Mesh(gemGeo, gemMat); gem.scale.set(1, 1.5, 1); gem.castShadow = true; g.add(gem);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 6, 28), gemMat); g.add(ring);
    g.add(glowSprite(0xffc040, 1.4, 0.7));
    const sp = [0, 1, 2].map(() => { const s = glowSprite(0xfff0a0, 0.16, 1); g.add(s); return s; });
    return { g, gem, ring, sp, k };
  });

  // exit gate (a lift cage across the tunnel)
  const e = L.exit, gate = new THREE.Group();
  gate.position.set(e.x0 + 1, e.y0, 0); world.add(gate);
  const postGeo = new THREE.BoxGeometry(0.3, 2.3, 0.3);
  [0.15, D - 0.15].forEach(z => { const p = new THREE.Mesh(postGeo, hazardMat); p.position.set(0, 1.15, z); p.castShadow = true; gate.add(p); });
  const beam = new THREE.Mesh(worldUV(new THREE.BoxGeometry(0.34, 0.34, D)), hazardMat); beam.position.set(0, 2.3, D / 2); beam.castShadow = true; gate.add(beam);
  const panelMat = new THREE.MeshBasicMaterial({ map: shared.portal, color: 0xff3020, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.3, 2.1), panelMat); panel.rotation.y = Math.PI / 2; panel.position.set(0, 1.05, D / 2); gate.add(panel);
  const barsG = new THREE.Group(); gate.add(barsG);
  const barList = []; for (let z = 0.45; z < D - 0.3; z += 0.32) barList.push([0, 1.05, z]);
  const bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 2.1, 6), metalMat, barList.length);
  barList.forEach((a, i) => place(bars, i, ...a)); bars.castShadow = true; barsG.add(bars);
  [-1, 1].forEach(s => { const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.4), new THREE.MeshBasicMaterial({ map: shared.sign })); sg.position.set(0.18 * s, 2.3, D / 2); sg.rotation.y = s * Math.PI / 2; gate.add(sg); });
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(2, D - 0.2), new THREE.MeshBasicMaterial({ map: shared.portal, color: 0xff3020, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.02, D / 2); gate.add(pad);
  const gl = new THREE.PointLight(0xff3020, 1.2, 7, 2); gl.position.set(0, 1.2, D / 2); gate.add(gl);
  LV.gate = { gate, panel, pad, barsG, light: gl, open: 0 };

  // guardians
  LV.guardObjs = L.guards.map(g => g.t === 'drum' ? makeDrum(hazardMat, metalMat, darkMetal) : makePiston(L, g, hazardMat, metalMat, darkMetal));

  sparks.clear(); debris.clear();
  SFX.levelLoops();
}

// ---------- the big cavern around the strip ----------
function rockSurface(w, h, sw, sh, fn) {
  const g = new THREE.PlaneGeometry(w, h, sw, sh), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, fn(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  return g;
}
function buildCavern(L, T, th, rockMat) {
  const shellMat = (rx, ry) => {
    const m = T.rock.map.clone(), b = T.rock.bump.clone();
    [m, b].forEach(t => { t.needsUpdate = true; t.repeat.set(rx, ry); clones.push(t); });
    return std({ map: m, bumpMap: b, bumpScale: 0.14, roughness: 0.95, side: THREE.DoubleSide }, 0.2);
  };
  const WW = W + 26, HH = 46, ZZ = D + 38, yC = 8;
  const n2 = (u, v, a, s, px, py) => (fbm(u, v, px || 6, py || 5, 4, s) - 0.5) * 2 * a;
  const lowQ = quality === 'low';
  const seg = lowQ ? 0.6 : 1;
  const add = m => { m.receiveShadow = false; world.add(m); return m; };
  // far walls in front of and behind the walkway
  const farFn = s => (x, y) => n2(x / WW + 0.5, y / HH + 0.5, 3.4, s) + n2(x / WW + 0.5, y / HH + 0.5, 0.9, s + 9, 24, 20);
  const back = add(new THREE.Mesh(rockSurface(WW, HH, 72 * seg | 0, 60 * seg | 0, farFn(201)), shellMat(WW / 5, HH / 5)));
  back.position.set(W / 2, yC, -19);
  const front = add(new THREE.Mesh(rockSurface(WW, HH, 72 * seg | 0, 60 * seg | 0, farFn(207)), shellMat(WW / 5, HH / 5)));
  front.position.set(W / 2, yC, D + 19); front.rotation.y = Math.PI;
  // end cliffs: flush with the strip's ends, falling away outward beyond it
  const sideFn = s => (x, y) => -Math.abs(n2(x / ZZ + 0.5, y / HH + 0.5, 3, s)) * smooth(D / 2 + 0.4, D / 2 + 5, Math.abs(x)) - smooth(D / 2 + 3, D / 2 + 15, Math.abs(x)) * 5;
  const left = add(new THREE.Mesh(rockSurface(ZZ, HH, 50 * seg | 0, 60 * seg | 0, sideFn(211)), shellMat(ZZ / 5, HH / 5)));
  left.position.set(1, yC, D / 2); left.rotation.y = Math.PI / 2;
  const right = add(new THREE.Mesh(rockSurface(ZZ, HH, 50 * seg | 0, 60 * seg | 0, sideFn(213)), shellMat(ZZ / 5, HH / 5)));
  right.position.set(W - 1, yC, D / 2); right.rotation.y = -Math.PI / 2;
  // roof high above the arch, chasm floor far below
  const roof = add(new THREE.Mesh(rockSurface(WW, ZZ, 60 * seg | 0, 40 * seg | 0, (x, y) => n2(x / WW + 0.5, y / ZZ + 0.5, 3, 221)), shellMat(WW / 5, ZZ / 5)));
  roof.rotation.x = Math.PI / 2; roof.position.set(W / 2, 28, D / 2);
  const bed = add(new THREE.Mesh(rockSurface(WW, ZZ, 60 * seg | 0, 40 * seg | 0, (x, y) => n2(x / WW + 0.5, y / ZZ + 0.5, 2.5, 231)), shellMat(WW / 5, ZZ / 5)));
  bed.rotation.x = -Math.PI / 2; bed.position.set(W / 2, -13, D / 2);
  // still black lake at the bottom of the chasm
  const lake = add(new THREE.Mesh(new THREE.PlaneGeometry(WW, ZZ), std({ color: 0x081216, roughness: 0.06, metalness: 0.75, transparent: true, opacity: 0.88 }, 1.6)));
  lake.rotation.x = -Math.PI / 2; lake.position.set(W / 2, -11.2, D / 2);

  // giant stalactites from the roof
  const big = [];
  for (let i = 0; i < 60; i++) { const h = rnd(1.5, 6); big.push([rnd(-8, W + 8), 28 - h / 2 + 0.5, rnd(-16, D + 16), Math.PI + rnd(-0.08, 0.08), rnd(0, 6), 0, rnd(2, 4.5), h, rnd(2, 4.5)]); }
  for (let i = 0; i < 40; i++) { const h = rnd(1, 4.5); const z = Math.random() < 0.5 ? rnd(-14, -4) : rnd(D + 4, D + 14); big.push([rnd(-6, W + 6), -11.5 + h / 2, z, rnd(-0.08, 0.08), rnd(0, 6), 0, rnd(2, 4), h, rnd(2, 4)]); }
  instanced(new THREE.ConeGeometry(0.3, 1, 7), rockMat, big, false);

  // timber scaffold towers standing in the chasm, with lamps strung up them
  const timberMat = std({ map: T.plank.map, roughness: 0.85, color: 0x7a5a40 }, 0.2);
  const beams = [], lampPts = [];
  const tower = (x, z, y0, y1) => {
    const s = 2.4;
    for (const dx of [-s / 2, s / 2]) for (const dz of [-s / 2, s / 2]) beams.push([x + dx, (y0 + y1) / 2, z + dz, 0, 0, 0, 0.24, y1 - y0, 0.24]);
    let k = 0;
    for (let y = y0 + 2; y < y1; y += 3, k++) {
      beams.push([x, y, z - s / 2, 0, 0, 0, s, 0.18, 0.18], [x, y, z + s / 2, 0, 0, 0, s, 0.18, 0.18], [x - s / 2, y, z, 0, Math.PI / 2, 0, s, 0.18, 0.18], [x + s / 2, y, z, 0, Math.PI / 2, 0, s, 0.18, 0.18]);
      const ang = Math.atan2(3, s) * (k % 2 ? 1 : -1);
      beams.push([x, y + 1.5, z - s / 2, 0, 0, ang, Math.hypot(s, 3), 0.14, 0.14], [x, y + 1.5, z + s / 2, 0, 0, -ang, Math.hypot(s, 3), 0.14, 0.14]);
      if (k % 2 === 1) lampPts.push([x + s / 2 + 0.25, y + 0.3, z]);
    }
    beams.push([x, y1, z, 0, 0, 0, s + 1.2, 0.3, s + 1.2]);
  };
  tower(5, -11, -12, 23); tower(19.5, -12.5, -12, 25); tower(12, D + 11.5, -12, 24); tower(27, D + 10, -12, 22);
  instanced(new THREE.BoxGeometry(1, 1, 1), timberMat, beams, true);
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.lamp).multiplyScalar(1.5) });
  instanced(new THREE.SphereGeometry(0.12, 8, 6), bulbMat, lampPts, false);
  lampPts.forEach(p => { const g = glowSprite(th.lamp, 2.2, 0.55); g.material.fog = true; g.position.set(p[0], p[1], p[2]); world.add(g); });

  // glowing crystal seams in the far walls
  const cry = [], cmat = std({ color: th.glow, emissive: th.glow, emissiveIntensity: 1.1, roughness: 0.2, metalness: 0.1 }, 1);
  for (let i = 0; i < 10; i++) {
    const zs = i % 2 ? -1 : 1, z = zs < 0 ? -15 : D + 15, x = rnd(-6, W + 6), y = rnd(-9, 21);
    for (let k = 0; k < 8; k++) { const len = rnd(0.8, 3.2); cry.push([x + rnd(-1.2, 1.2), y + rnd(-0.9, 0.9), z, (zs < 0 ? 1 : -1) * rnd(0.6, 1.2), rnd(0, 6), rnd(-0.6, 0.6), 1, len, 1]); }
    const g = glowSprite(th.glow, rnd(5, 8), 0.45); g.material.fog = true; g.position.set(x, y, z + (zs < 0 ? 1.2 : -1.2)); world.add(g);
  }
  instanced(new THREE.ConeGeometry(0.28, 1, 6), cmat, cry, false);

  // shafts of light falling from cracks in the roof
  const shaftMat = new THREE.MeshBasicMaterial({ map: shared.shaft, color: new THREE.Color(th.glow).lerp(new THREE.Color(0xffffff), 0.5), transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  [[8, -9], [24, D + 9]].forEach(([x, z]) => {
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 4.2, 42, 20, 1, true), shaftMat); sh.position.set(x, 7, z); world.add(sh);
  });

  // a waterfall pouring from the roof into the chasm
  const fx = W * 0.72, fz = -13.2;
  const fallMat = new THREE.MeshBasicMaterial({ map: shared.fall, color: 0xa8dcff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const fall = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 40), fallMat); fall.position.set(fx, 8, fz); world.add(fall);
  const fall2 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 40), fallMat); fall2.position.set(fx + 0.4, 8, fz - 0.3); world.add(fall2);
  for (let i = 0; i < 5; i++) { const m = glowSprite(0xcfe8ff, rnd(4, 7), 0.22); m.material.fog = true; m.position.set(fx + rnd(-1.5, 1.5), -10.5 + rnd(0, 1.5), fz + rnd(-1, 1)); world.add(m); }
  LV.fallPos = { x: fx, y: -6, z: fz };

  // big soft lights so the far rock reads in the dark
  const under = new THREE.PointLight(th.glow, 1.6, 45, 1.4); under.position.set(W / 2, -7, -7); world.add(under);
  const high = new THREE.PointLight(th.lamp, 1.1, 40, 1.4); high.position.set(W * 0.3, 21, D + 9); world.add(high);
}

function makeDrum(hazardMat, metalMat, darkMetal) {
  const R = C.DRUM_R, len = D - 0.5;
  const g = new THREE.Group(); world.add(g);
  const roll = new THREE.Group(); g.add(roll);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, len, 28, 1), hazardMat); body.rotation.x = Math.PI / 2; body.castShadow = true; roll.add(body);
  [-len / 2, len / 2].forEach(z => { const t = new THREE.Mesh(new THREE.TorusGeometry(R + 0.01, 0.06, 8, 28), metalMat); t.position.z = z; roll.add(t); });
  const eye = new THREE.Mesh(new THREE.TorusGeometry(R + 0.015, 0.045, 8, 28), new THREE.MeshBasicMaterial({ color: 0xff2020 })); roll.add(eye);
  const list = [];
  for (let a = 0; a < 10; a++) for (let k = 0; k < 5; k++) {
    const ang = a / 10 * Math.PI * 2 + (k % 2) * 0.31, z = -len / 2 + 0.3 + k * (len - 0.6) / 4;
    list.push({ ang, z });
  }
  const sp = new THREE.InstancedMesh(new THREE.ConeGeometry(0.07, 0.3, 6), metalMat, list.length);
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  list.forEach((s, i) => {
    dir.set(Math.cos(s.ang), Math.sin(s.ang), 0); tmpQ.setFromUnitVectors(up, dir);
    tmpV.set(dir.x * (R + 0.13), dir.y * (R + 0.13), s.z); tmpS.set(1, 1, 1); tmpM.compose(tmpV, tmpQ, tmpS); sp.setMatrixAt(i, tmpM);
  });
  sp.castShadow = true; roll.add(sp);
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, D - 0.1, 8), darkMetal); axle.rotation.x = Math.PI / 2; g.add(axle);
  const halo = glowSprite(0xff2020, 1.4, 0.35); g.add(halo);
  return { g, roll };
}
function makePiston(L, gd, hazardMat, metalMat, darkMetal) {
  const g = new THREE.Group(); world.add(g);
  const head = new THREE.Mesh(worldUV(new THREE.BoxGeometry(1.05, 0.9, D - 0.4)), hazardMat); head.position.y = 0.45; head.castShadow = true; g.add(head);
  const teeth = []; for (let i = 0; i < 3; i++) for (let k = 0; k < 9; k++) teeth.push([-0.35 + i * 0.35, -0.12, -(D - 0.6) / 2 + k * (D - 0.6) / 8, Math.PI, 0, 0]);
  const tm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 0.26, 5), metalMat, teeth.length);
  teeth.forEach((a, i) => place(tm, i, ...a)); tm.castShadow = true; g.add(tm);
  const light = new THREE.Mesh(new THREE.BoxGeometry(1.07, 0.08, D - 0.3), new THREE.MeshBasicMaterial({ color: 0xff3020 })); light.position.y = 0.2; g.add(light);
  // ceiling above the piston's highest point
  let r = H - 1 - Math.floor(gd.y1 + 0.9), ceil = H - 1;
  for (; r >= 0; r--) { const ch = C.tile(L, gd.c, r); if (ch === '#') { ceil = H - 1 - r; break; } if (ch !== '.' && ch !== '^') { ceil = H - r - 0.25; break; } }
  const rods = [-0.9, 0.9].map(dz => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 12), metalMat); m.position.set(gd.c + 0.5, 0, D / 2 + dz); m.castShadow = true; world.add(m); return m;
  });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, D - 0.6), darkMetal); housing.position.set(gd.c + 0.5, ceil - 0.17, D / 2); world.add(housing);
  return { g, rods, ceil, wasDown: false };
}

// ---------- audio: synthesised, positional, with cave reverb ----------
const SFX = {
  ctx: null, muted: !!saved.mute, loops: [], side: 1, amb: { rumble: 14, creak: 7 },
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
    comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9; this.master.connect(comp);
    this.dry = c.createGain(); this.dry.connect(this.master);
    this.verb = c.createConvolver(); this.verb.buffer = this.makeIR(4.2, 2.4);
    const wet = c.createGain(); wet.gain.value = 0.6; this.verb.connect(wet); wet.connect(this.master);
    this.white = this.makeNoise(3, false); this.brown = this.makeNoise(5, true);
    this.startAmbience();
    if (G.L) this.levelLoops();
  },
  makeNoise(sec, brown) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  },
  // impulse response of a big rocky cavern: early slap-back reflections, then a tail that darkens as it decays
  makeIR(sec, decay) {
    const c = this.ctx, rate = c.sampleRate, n = Math.floor(rate * sec), b = c.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / rate, a = 0.85 - 0.75 * Math.min(1, t / sec * 1.4);
        lp += a * ((Math.random() * 2 - 1) - lp);
        d[i] = lp * Math.pow(1 - t / sec, decay) * (t < 0.02 ? t / 0.02 : 1) * 0.9;
      }
      for (let r = 0; r < 16; r++) {
        const i = Math.floor(rate * (0.01 + Math.random() * 0.14));
        d[i] += (Math.random() < 0.5 ? -1 : 1) * (0.7 - r * 0.035);
      }
    }
    return b;
  },
  setPos(p, v) {
    if (p.positionX) { p.positionX.value = v.x; p.positionY.value = v.y; p.positionZ.value = v.z; }
    else p.setPosition(v.x, v.y, v.z);
  },
  // returns an input node; sound goes dry (optionally 3D-positioned or panned) plus a send into the reverb
  route(o) {
    const c = this.ctx, g = c.createGain(); g.gain.value = o.vol == null ? 1 : o.vol;
    let head = g;
    if (o.pos) {
      const p = c.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.ref || 2; p.maxDistance = 90; p.rolloffFactor = o.roll || 1.15;
      this.setPos(p, o.pos); g.connect(p); head = p; g.panner = p;
    } else if (o.pan && c.createStereoPanner) {
      const p = c.createStereoPanner(); p.pan.value = o.pan; g.connect(p); head = p;
    }
    head.connect(this.dry);
    const s = c.createGain(); s.gain.value = o.wet == null ? 0.35 : o.wet; head.connect(s); s.connect(this.verb);
    return g;
  },
  // filtered noise burst
  N(dst, o) {
    const c = this.ctx, t = c.currentTime + (o.t || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = o.brown ? this.brown : this.white;
    f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    f.Q.value = o.q || 1;
    const a = o.a || 0.003;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    s.connect(f); f.connect(g); g.connect(dst);
    s.start(t, Math.max(0, Math.random() * (s.buffer.duration - o.dur - a - 0.1))); s.stop(t + a + o.dur + 0.05);
  },
  // oscillator with pitch glide and optional lowpass
  O(dst, o) {
    const c = this.ctx, t = c.currentTime + (o.t || 0), s = c.createOscillator(), g = c.createGain();
    s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t);
    if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.dur));
    let out = s;
    if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; s.connect(f); out = f; }
    const a = o.a || 0.004;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    out.connect(g); g.connect(dst); s.start(t); s.stop(t + a + o.dur + 0.05);
  },
  // struck metal: inharmonic partials, higher ones die faster
  B(dst, o) {
    (o.p || [1, 2.76, 5.4, 8.93]).forEach((r, i) => this.O(dst, { t: o.t, f: o.f * r, dur: (o.dur || 0.5) / (1 + i * 0.6), vol: (o.vol || 0.1) / (1 + i * 0.8), a: 0.002 }));
  },
  step(surface) {
    if (!this.ctx) return;
    this.side = -this.side;
    const d = this.route({ pan: this.side * 0.12, wet: 0.22 }), R = Math.random;
    if (surface === 'wood') {
      this.O(d, { f: 150 + R() * 40, f2: 95, dur: 0.12, vol: 0.32, type: 'triangle' });
      this.N(d, { dur: 0.025, f: 2200, q: 1.5, vol: 0.1 });
      if (R() < 0.2) this.O(d, { t: 0.03, f: 240 + R() * 60, f2: 330, dur: 0.22, vol: 0.022, type: 'sawtooth', lp: 900, a: 0.05 });
    } else if (surface === 'metal') {
      this.B(d, { f: 310 + R() * 50, p: [1, 2.32, 4.1], dur: 0.22, vol: 0.07 });
      this.N(d, { dur: 0.03, f: 3200, q: 1, vol: 0.08 });
      this.O(d, { f: 85, f2: 50, dur: 0.07, vol: 0.22 });
    } else {
      const g = surface === 'gravel', n = g ? 9 : 5;
      for (let k = 0; k < n; k++) this.N(d, { t: R() * 0.06, dur: 0.012 + R() * 0.03, f: (g ? 700 : 1300) + R() * 2200, q: 1.4, vol: 0.07 + R() * 0.09 });
      this.O(d, { f: 95, f2: 48, dur: 0.08, vol: 0.3 });
    }
  },
  play(n, v, pos) {
    if (!this.ctx) return;
    const R = Math.random; v = v || 1;
    const d = pos ? this.route({ pos, wet: 0.5 }) : this.route({ wet: 0.3 });
    switch (n) {
      case 'jump':
        this.N(d, { dur: 0.14, f: 1200, f2: 650, q: 2.5, vol: 0.07, a: 0.02 });
        this.N(d, { dur: 0.05, f: 1800, q: 1, vol: 0.08 }); break;
      case 'land':
        this.O(d, { f: 80, f2: 38, dur: 0.18, vol: 0.45 * v });
        if (v > 1.1) for (let k = 0; k < 3; k++) this.B(d, { t: 0.02 + R() * 0.08, f: 2800 + R() * 2000, p: [1, 2.4], dur: 0.08, vol: 0.025 });
        break;
      case 'bonk':
        this.O(d, { f: 130, f2: 60, dur: 0.14, vol: 0.35 });
        for (let k = 0; k < 5; k++) this.N(d, { t: 0.1 + R() * 0.4, dur: 0.02, f: 1500 + R() * 2000, vol: 0.05 });
        break;
      case 'key':
        [0, 0.05, 0.11, 0.17].forEach(t => this.B(d, { t: t + R() * 0.02, f: 2600 + R() * 1800, p: [1, 2.32, 4.25, 6.8], dur: 0.3, vol: 0.05 }));
        this.B(this.route({ wet: 0.7 }), { t: 0.05, f: 1318.5, p: [1, 2, 3.01], dur: 1.4, vol: 0.045 });
        break;
      case 'open':
        this.O(d, { f: 62, f2: 38, dur: 0.6, vol: 0.6 });
        this.N(d, { dur: 0.35, type: 'lowpass', f: 500, vol: 0.45 });
        for (let i = 0; i < 34; i++) this.B(d, { t: 0.3 + i * 0.045 + R() * 0.015, f: 1400 + R() * 2400, p: [1, 2.6], dur: 0.07, vol: 0.035 });
        this.O(d, { t: 0.25, f: 46, f2: 72, glide: 1.8, dur: 2.0, vol: 0.12, type: 'sawtooth', lp: 420, a: 0.2 });
        this.N(d, { t: 1.9, dur: 1.1, type: 'highpass', f: 2600, vol: 0.09, a: 0.05 });
        break;
      case 'die':
        this.O(d, { f: 70, f2: 30, dur: 0.55, vol: 0.7 });
        this.N(d, { dur: 0.45, type: 'lowpass', f: 900, vol: 0.5 });
        this.N(d, { t: 0.05, dur: 0.45, f: 520, f2: 260, q: 5, vol: 0.14, a: 0.05 });
        this.O(this.route({ wet: 0 }), { t: 0.1, f: 3600, dur: 2.6, vol: 0.018, a: 0.3 });
        break;
      case 'shatter':
        for (let k = 0; k < 14; k++) this.B(d, { t: R() * 0.25, f: 2400 + R() * 4500, p: [1, 2.7, 5.1], dur: 0.1 + R() * 0.25, vol: 0.04 });
        this.N(d, { dur: 0.3, type: 'highpass', f: 3500, vol: 0.22 });
        break;
      case 'crack': this.N(d, { dur: 0.04 + R() * 0.05, f: 250 + R() * 450, q: 3, vol: 0.14 }); break;
      case 'rockfall': {
        for (let k = 0; k < 16; k++) this.N(d, { t: R() * 0.5, dur: 0.02 + R() * 0.06, f: 500 + R() * 1600, q: 1.2, vol: 0.12 });
        this.O(d, { f: 70, f2: 40, dur: 0.3, vol: 0.35 });
        // the debris lands far below in the chasm
        const p = pos || { x: 0, y: 0, z: 0 };
        const far = this.route({ pos: { x: p.x, y: -11, z: p.z + (R() < 0.5 ? -9 : 9) }, wet: 0.9 });
        for (let k = 0; k < 6; k++) this.N(far, { t: 1.15 + R() * 0.5, dur: 0.03 + R() * 0.08, type: 'lowpass', f: 700, vol: 0.6 });
        break;
      }
      case 'clank':
        this.O(d, { f: 58, f2: 32, dur: 0.5, vol: 0.8 });
        this.B(d, { f: 168, p: [1, 2.29, 4.31, 7.1], dur: 0.9, vol: 0.18 });
        this.N(d, { dur: 0.12, type: 'lowpass', f: 2000, vol: 0.4 });
        this.N(d, { t: 0.3, dur: 0.8, type: 'highpass', f: 2400, vol: 0.09, a: 0.04 });
        break;
      case 'drip': { const f = 900 + R() * 700; this.O(d, { f, f2: f * 2.3, glide: 0.04, dur: 0.06, vol: 0.14 * v }); break; }
      case 'breathIn': this.N(d, { dur: 0.5, f: 1700, q: 1.2, vol: 0.05 * v, a: 0.25 }); break;
      case 'breathOut': this.N(d, { dur: 0.55, f: 850, q: 1, vol: 0.06 * v, a: 0.08 }); break;
      case 'heart': this.O(d, { f: 55, f2: 38, dur: 0.12, vol: 0.5 }); this.O(d, { t: 0.2, f: 50, f2: 36, dur: 0.12, vol: 0.35 }); break;
      case 'tick': this.N(d, { dur: 0.008, type: 'highpass', f: 4500, vol: 0.06 }); break;
      case 'lift':
        this.O(d, { f: 55, f2: 120, glide: 1.4, dur: 1.6, vol: 0.14, type: 'sawtooth', lp: 700, a: 0.15 });
        this.B(this.route({ wet: 0.7 }), { t: 0.4, f: 1046.5, p: [1, 2, 3.01], dur: 1.5, vol: 0.05 });
        this.B(this.route({ wet: 0.7 }), { t: 0.65, f: 1568, p: [1, 2, 3.01], dur: 1.8, vol: 0.05 });
        break;
      case 'rumble':
        this.N(d, { dur: 3.2, brown: true, type: 'lowpass', f: 140, vol: 0.6 * v, a: 1.2 });
        for (let k = 0; k < 4; k++) this.N(d, { t: 0.8 + R() * 1.5, dur: 0.05, f: 600 + R() * 900, vol: 0.03 });
        break;
      case 'creak': this.O(d, { f: 170 + R() * 60, f2: 230 + R() * 80, glide: 0.7, dur: 0.8, vol: 0.05, type: 'sawtooth', lp: 700, a: 0.2 }); break;
    }
  },
  loopNoise(dst, brown, type, f, q, vol) {
    const c = this.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = brown ? this.brown : this.white; s.loop = true;
    fl.type = type; fl.frequency.value = f; fl.Q.value = q || 0.7; g.gain.value = vol;
    s.connect(fl); fl.connect(g); g.connect(dst); s.start(0, Math.random() * 2);
    return { s, g, fl };
  },
  lfo(target, rate, depth, type) {
    const c = this.ctx, l = c.createOscillator(), g = c.createGain();
    l.type = type || 'sine'; l.frequency.value = rate; g.gain.value = depth; l.connect(g); g.connect(target); l.start();
    return l;
  },
  // cave wind, slowly breathing in each ear
  startAmbience() {
    [-0.75, 0.75].forEach((pan, i) => {
      const d = this.route({ pan, wet: 0.45 });
      const w = this.loopNoise(d, true, 'bandpass', 300 + i * 110, 0.5, 0.11);
      this.lfo(w.g.gain, 0.045 + i * 0.03, 0.08);
      this.lfo(w.fl.frequency, 0.07 + i * 0.02, 120);
    });
  },
  // continuous positional sources: rollers, pistons, conveyors, the waterfall
  levelLoops() {
    if (!this.ctx || !G.L || !LV || !LV.gate) return;
    this.loops.forEach(l => l.stop());
    this.loops = [];
    const c = this.ctx, L = G.L;
    const add = (pos, ref, build, upd) => {
      const d = this.route({ pos, wet: 0.45, ref }), srcs = [];
      build(d, srcs);
      this.loops.push({ d, upd, stop: () => { srcs.forEach(s => { try { s.stop(); } catch (e) {} }); d.disconnect(); } });
    };
    L.guards.forEach(g => {
      if (g.t === 'drum') add({ x: g.x, y: g.y, z: D / 2 }, 2, (d, ss) => {
        const r = this.loopNoise(d, true, 'lowpass', 210, 0.7, 0.55); ss.push(r.s);
        const k = this.loopNoise(d, false, 'bandpass', 1700, 2, 0.08); ss.push(k.s);
        ss.push(this.lfo(k.g.gain, g.v / (2 * Math.PI * C.DRUM_R) * 10, 0.08, 'square'));
      }, () => ({ x: g.x, y: g.y, z: D / 2 }));
      else add({ x: g.x, y: g.b, z: D / 2 }, 2, (d, ss) => {
        const o = c.createOscillator(), f = c.createBiquadFilter(), og = c.createGain();
        o.type = 'sawtooth'; o.frequency.value = 44; f.type = 'lowpass'; f.frequency.value = 180; og.gain.value = 0.12;
        o.connect(f); f.connect(og); og.connect(d); o.start(); ss.push(o);
      }, () => ({ x: g.x, y: g.b + 0.5, z: D / 2 }));
    });
    (LV.convRuns || []).forEach(p => add(p, 1.5, (d, ss) => {
      const o = c.createOscillator(), f = c.createBiquadFilter(), og = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = 58; f.type = 'lowpass'; f.frequency.value = 300; og.gain.value = 0.07;
      o.connect(f); f.connect(og); og.connect(d); o.start(); ss.push(o);
      const k = this.loopNoise(d, false, 'bandpass', 1400, 3, 0.035); ss.push(k.s);
      ss.push(this.lfo(k.g.gain, 15, 0.035, 'square'));
    }));
    if (LV.fallPos) add(LV.fallPos, 7, (d, ss) => {
      ss.push(this.loopNoise(d, false, 'lowpass', 1600, 0.5, 0.6).s);
      ss.push(this.loopNoise(d, true, 'lowpass', 300, 0.5, 0.9).s);
    });
  },
  update(dt) {
    if (!this.ctx) return;
    const l = this.ctx.listener, p = camera.position;
    camera.getWorldDirection(this.dir || (this.dir = new THREE.Vector3()));
    const fx = this.dir.x, fy = this.dir.y, fz = this.dir.z;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
    this.loops.forEach(lp => { if (lp.upd && lp.d.panner) this.setPos(lp.d.panner, lp.upd()); });
    const far = () => ({ x: rnd(-6, W + 6), y: rnd(-6, 22), z: Math.random() < 0.5 ? rnd(-16, -6) : rnd(D + 6, D + 16) });
    if ((this.amb.rumble -= dt) <= 0) { this.amb.rumble = rnd(18, 40); this.play('rumble', rnd(0.5, 1), far()); }
    if ((this.amb.creak -= dt) <= 0) { this.amb.creak = rnd(7, 18); this.play('creak', 1, far()); }
  },
  setMute(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; saved.mute = m; store.set(saved); },
};

// ---------- input ----------
const keys = new Set();
const inp = { jump: false, look: { dx: 0, dy: 0 }, joy: null, lookId: null, lx: 0, ly: 0, mx: 0, my: 0, locked: false, drag: false };
window.addEventListener('keydown', e => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  SFX.init();
  if (!keys.has(e.code) && e.code === 'Space') inp.jump = true;
  keys.add(e.code);
  if (e.code === 'KeyM') $('mini').classList.toggle('hide');
  if ((e.code === 'KeyP' || e.code === 'Escape') && G.state === 'play') pause();
  else if (e.code === 'KeyP' && G.state === 'paused') resume();
  if ((e.code === 'Enter' || e.code === 'Space') && G.state === 'intro' && G.timer < 1.6) G.timer = 0;
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  SFX.init();
  if (G.state === 'intro' && G.timer < 1.6) G.timer = 0;
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    if (e.clientX < window.innerWidth * 0.45 && !inp.joy) {
      inp.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      const b = $('joy'); b.style.left = e.clientX + 'px'; b.style.top = e.clientY + 'px'; b.classList.add('on');
    } else if (inp.lookId == null) { inp.lookId = e.pointerId; inp.lx = e.clientX; inp.ly = e.clientY; }
  } else {
    if (!inp.locked && G.state === 'play' && canvas.requestPointerLock) {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) {}
    }
    inp.drag = true; inp.mx = e.clientX; inp.my = e.clientY;
  }
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
});
canvas.addEventListener('pointermove', e => {
  if (inp.joy && e.pointerId === inp.joy.id) {
    let dx = e.clientX - inp.joy.ox, dy = e.clientY - inp.joy.oy;
    const R = 56, m = Math.hypot(dx, dy);
    if (m > R) { dx *= R / m; dy *= R / m; }
    inp.joy.x = dx / R; inp.joy.y = dy / R;
    $('knob').style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === inp.lookId) {
    inp.look.dx += (e.clientX - inp.lx) * 0.0058; inp.look.dy += (e.clientY - inp.ly) * 0.0058;
    inp.lx = e.clientX; inp.ly = e.clientY;
  } else if (e.pointerType === 'mouse') {
    if (inp.locked) { inp.look.dx += e.movementX * 0.0024; inp.look.dy += e.movementY * 0.0024; }
    else if (inp.drag) { inp.look.dx += (e.clientX - inp.mx) * 0.005; inp.look.dy += (e.clientY - inp.my) * 0.005; inp.mx = e.clientX; inp.my = e.clientY; }
  }
});
document.addEventListener('mousemove', e => { if (inp.locked) { inp.look.dx += e.movementX * 0.0024; inp.look.dy += e.movementY * 0.0024; } });
function endPointer(e) {
  if (inp.joy && e.pointerId === inp.joy.id) { inp.joy = null; $('joy').classList.remove('on'); $('knob').style.transform = ''; }
  if (e.pointerId === inp.lookId) inp.lookId = null;
  if (e.pointerType === 'mouse') inp.drag = false;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
document.addEventListener('pointerlockchange', () => {
  const was = inp.locked; inp.locked = document.pointerLockElement === canvas;
  if (was && !inp.locked && G.state === 'play') pause();
});
const jb = $('jumpBtn');
jb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); SFX.init(); inp.jump = true; jb.classList.add('on'); if (G.state === 'intro' && G.timer < 1.6) G.timer = 0; });
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => jb.addEventListener(t, () => jb.classList.remove('on')));
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') pause(); });

// ---------- game flow ----------
const G = { homeT: 0, homeCycle: 0, homeLevel: 0, homeFading: false, state: 'boot', level: 0, lives: 5, score: 0, L: null, P: null, yaw: -Math.PI / 2, pitch: 0, air: 0, airMax: 0, timer: 0, acc: 0, nextLife: 10000, bob: 0, dip: 0, stepT: 0, airBeep: 0, breathT: 0, breathIn: false, heartT: 0, roll: 0, deathMsg: '', t: 0, dripT: 2 };
const STEP = 1 / 120;
const hi = () => saved.hi || 0;

function show(id, on) { $(id).classList.toggle('show', on); }
function setState(s) {
  G.state = s;
  ['home', 'help', 'pause', 'over', 'won'].forEach(id => show(id, false));
  if (s === 'title') { show('home', true); refreshTitle(); G.homeT = 0; G.homeCycle = 0; }
  if (s === 'paused') show('pause', true);
  if (s === 'over') { show('over', true); $('overScore').textContent = G.score.toLocaleString(); $('overHi').textContent = hi().toLocaleString(); }
  if (s === 'won') { show('won', true); $('wonScore').textContent = G.score.toLocaleString(); $('wonHi').textContent = hi().toLocaleString(); }
  document.body.classList.toggle('playing', s === 'play' || s === 'intro' || s === 'dying' || s === 'exit');
  if (s !== 'play' && inp.locked && document.exitPointerLock) document.exitPointerLock();
}
function refreshTitle() {
  const r = saved.reached || 0;
  $('contBtn').hidden = r < 1;
  $('contSub').textContent = 'Cavern ' + (r + 1) + ' of ' + C.LEVELS.length + ': ' + C.LEVELS[r].name;
  $('startBtn').classList.toggle('alt', r >= 1);
  $('startBtn').classList.toggle('pulse', r < 1);
  $('titleHi').textContent = hi() ? 'Best score ' + hi().toLocaleString() + '.' : '';
  syncMute();
}
function startGame(from) {
  SFX.init();
  $('fade').classList.remove('on'); G.homeFading = false;
  G.level = from; G.lives = 5; G.score = 0; G.nextLife = 10000;
  loadLevel(true);
}
function loadLevel(card) {
  LV = {};
  G.L = C.parseLevel(G.level); G.P = C.newPlayer(G.L);
  G.air = G.airMax = G.L.def.air; G.yaw = -Math.PI / 2; G.pitch = -0.04; G.acc = 0; G.roll = 0; G.dip = 0;
  buildLevel(G.L);
  saved.reached = Math.max(saved.reached || 0, G.level); store.set(saved);
  $('cardNum').textContent = 'Cavern ' + (G.level + 1) + ' of ' + C.LEVELS.length;
  $('cardName').textContent = G.L.def.name;
  $('cardKeys').textContent = 'Collect ' + G.L.keys.length + ' keys, then reach the lift before your air runs out';
  G.timer = card ? 2.6 : 1.2;
  $('card').classList.add('show');
  setState('intro');
  hud(true);
}
function pause() { setState('paused'); }
function resume() { setState('play'); }
function die(msg, kind) {
  if (G.state !== 'play') return;
  G.state = 'dying'; G.timer = 1.4; G.deathMsg = msg;
  SFX.play('die'); if (kind === 'spike') SFX.play('shatter'); flash('#ff2030');
  sparks.burst(G.P.x, G.P.y + 1.2, G.P.z, 40, 4, [1, 0.25, 0.2], 0.9, 6);
  toast(msg);
}
function flash(c) { const f = $('flash'); f.style.background = c; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go'); }
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); toastT = 1.8; }
function addScore(n) {
  G.score += n;
  if (G.score >= G.nextLife) { G.lives++; G.nextLife += 10000; toast('Extra life!'); }
  if (G.score > hi()) { saved.hi = G.score; store.set(saved); }
}

// HUD
let hudCache = '';
function hud(force) {
  const L = G.L; if (!L) return;
  const got = L.keys.filter(k => k.got).length;
  const sig = [G.level, got, G.score, G.lives].join('|');
  if (force || sig !== hudCache) {
    hudCache = sig;
    $('hName').textContent = (G.level + 1) + '. ' + L.def.name;
    $('hKeys').innerHTML = L.keys.map(k => `<i class="${k.got ? 'got' : ''}"></i>`).join('');
    $('hScore').textContent = G.score.toLocaleString();
    $('hLives').innerHTML = Array.from({ length: Math.min(G.lives, 8) }, () => '<b></b>').join('');
  }
  const a = Math.max(0, G.air / G.airMax);
  $('airFill').style.width = (a * 100).toFixed(1) + '%';
  $('air').classList.toggle('low', a < 0.2);
}

function drawMini() {
  const cv = $('mini'); if (cv.classList.contains('hide')) return;
  const L = G.L; if (!L) return;
  const s = +cv.dataset.s, x = cv.getContext('2d'), th = L.def.theme;
  x.fillStyle = 'rgba(8,6,5,0.78)'; x.fillRect(0, 0, cv.width, cv.height);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = L.grid[r][c]; if (ch === '.') continue;
    if (ch === '#') { x.fillStyle = th.rock; x.fillRect(c * s, r * s, s, s); }
    else if (ch === '=') { x.fillStyle = th.ledge; x.fillRect(c * s, r * s, s, Math.max(2, s / 2)); }
    else if (ch === '~') { x.fillStyle = '#9c8466'; x.globalAlpha = 0.4 + 0.6 * L.crumble[r][c]; x.fillRect(c * s, r * s, s, Math.max(2, s / 2)); x.globalAlpha = 1; }
    else if (ch === '<' || ch === '>') { x.fillStyle = th.glow; x.fillRect(c * s, r * s, s, Math.max(2, s / 2)); }
    else if (ch === '^') { x.fillStyle = '#ff2a5a'; x.fillRect(c * s + 1, r * s + s / 2, s - 2, s / 2); }
  }
  const blink = (G.t * 3 | 0) % 2;
  L.keys.forEach(k => { if (!k.got) { x.fillStyle = blink ? '#ffd24a' : '#fff3b0'; x.fillRect(k.c * s + 1, k.r * s + 1, s - 2, s - 2); } });
  const e = L.exit; x.strokeStyle = L.open ? '#5dff8a' : '#ff5030'; x.lineWidth = 1.5; x.strokeRect(e.c * s + 0.5, (e.r - 1) * s + 0.5, 2 * s - 1, 2 * s - 1);
  x.fillStyle = '#ff3030';
  L.guards.forEach(g => {
    if (g.t === 'drum') { x.beginPath(); x.arc(g.x * s, (H - g.y) * s, s * 0.6, 0, 7); x.fill(); }
    else x.fillRect((g.x - 0.5) * s, (H - g.b - 0.9) * s, s, s * 0.9);
  });
  const P = G.P, px = P.x * s, py = (H - P.y - 0.8) * s, fx = -Math.sin(G.yaw);
  x.fillStyle = '#ffffff'; x.beginPath(); x.arc(px, py, s * 0.55, 0, 7); x.fill();
  const dir = fx >= 0 ? 1 : -1, w = Math.abs(fx);
  x.beginPath(); x.moveTo(px + dir * s * (0.6 + 1.2 * w), py); x.lineTo(px + dir * s * 0.5, py - s * 0.5); x.lineTo(px + dir * s * 0.5, py + s * 0.5); x.fill();
}

// ---------- animated home screen: a slow fly-by that tours the caverns ----------
const HOME_LEN = 17;
const homeLook = new THREE.Vector3();
function showcase(idx) {
  LV = {}; G.L = C.parseLevel(idx); G.P = C.newPlayer(G.L); G.air = G.airMax = G.L.def.air;
  buildLevel(G.L);
}
function homeCam(dt) {
  G.homeT += dt;
  if (G.homeT > HOME_LEN - 0.8 && !G.homeFading) { G.homeFading = true; $('fade').classList.add('on'); }
  if (G.homeT > HOME_LEN) {
    G.homeT = 0; G.homeCycle++; G.homeFading = false;
    G.homeLevel = (G.homeLevel + 1) % C.LEVELS.length;
    showcase(G.homeLevel);
    setTimeout(() => $('fade').classList.remove('on'), 120);
  }
  const u = G.homeT / HOME_LEN, e = u * u * (3 - 2 * u), side = G.homeCycle % 2 ? 1 : -1;
  const x = 2.5 + e * 27, y = 4.5 + Math.sin(u * Math.PI) * 5.5 + Math.sin(G.t * 0.7) * 0.15;
  const z = D / 2 + side * (5.2 + Math.sin(u * Math.PI * 2) * 2.2);
  camera.position.set(x, y, z);
  homeLook.set(x + 3.5 + Math.sin(u * 6) * 0.8, 6.5 - e * 2 + Math.sin(u * Math.PI) * 1.5, D / 2);
  camera.lookAt(homeLook);
  camera.rotation.z += Math.sin(G.t * 0.4) * 0.01;
}

// ---------- frame update ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  G.t += dt;
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
  const L = G.L, P = G.P;
  if (!L) { renderer.render(scene, camera); return; }

  // look
  if (G.state === 'play' || G.state === 'intro') {
    let turn = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyQ')) turn += 1;
    if (keys.has('ArrowRight') || keys.has('KeyE')) turn -= 1;
    G.yaw += turn * 2.4 * dt - inp.look.dx;
    G.pitch = Math.max(-1.45, Math.min(1.45, G.pitch - inp.look.dy));
  }
  inp.look.dx = inp.look.dy = 0;

  if (G.state === 'title' || G.state === 'over' || G.state === 'won') {
    L.time += dt; C.updateGuards(L, dt);
    if (G.state !== 'title') { G.yaw = -Math.PI / 2 + 0.35 + Math.sin(G.t * 0.15) * 0.45; G.pitch = 0.1 + Math.sin(G.t * 0.11) * 0.08; }
  }
  if (G.state === 'intro') {
    G.timer -= dt;
    if (G.timer <= 0) { $('card').classList.remove('show'); setState('play'); }
    C.updateGuards(L, 0); L.time += dt * 0; inp.jump = false;
  }

  if (G.state === 'play') {
    let f = 0, s = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('KeyA')) s -= 1;
    if (keys.has('KeyD')) s += 1;
    if (inp.joy) { const m = Math.hypot(inp.joy.x, inp.joy.y); if (m > 0.14) { f -= inp.joy.y; s += inp.joy.x; } }
    const m = Math.hypot(f, s); if (m > 1) { f /= m; s /= m; }
    const sn = Math.sin(G.yaw), cs = Math.cos(G.yaw);
    const vx = -sn * f + cs * s, vz = -cs * f - sn * s;
    const ev = [];
    let jumpNow = inp.jump; inp.jump = false;
    const wasGround = P.grounded, prevVy = P.vy;
    let fallV = 0;
    G.acc += dt;
    while (G.acc >= STEP && G.state === 'play') {
      G.acc -= STEP;
      const pg = P.grounded, pv = P.vy;
      C.stepPlayer(L, P, { vx, vz, jump: jumpNow }, STEP, ev); jumpNow = false;
      if (!pg && P.grounded) fallV = Math.min(fallV, pv);
      L.time += STEP; C.updateGuards(L, STEP);
      if (C.hazardHit(L, P)) die('Crystal spikes!', 'spike');
      else if (C.guardHit(L, P)) die('Flattened by a guardian!');
      const n = C.collectKeys(L, P);
      if (n) {
        SFX.play('key'); addScore(100 * n);
        L.keys.forEach((k, i) => { if (k.got && LV.keyObjs[i].g.visible) { LV.keyObjs[i].g.visible = false; sparks.burst(k.x, k.y, D / 2, 50, 3.5, [1, 0.8, 0.3], 0.9, 2); } });
        if (L.open && !LV.gate.announced) { LV.gate.announced = true; SFX.play('open', 1, { x: L.exit.x0 + 1, y: L.exit.y0 + 1, z: D / 2 }); toast('All keys found: the lift is open!'); }
      }
      if (C.atExit(L, P)) { G.state = 'exit'; G.timer = 0; SFX.play('lift'); flash('#7dffb0'); }
    }
    ev.forEach(e => {
      if (e === 'jump') SFX.play('jump');
      if (e === 'bonk') SFX.play('bonk');
    });
    const surf = { '=': 'wood', '<': 'metal', '>': 'metal', '~': 'gravel' }[P.groundCh] || 'rock';
    if (fallV < -6) { SFX.play('land', Math.min(1.5, -fallV / 14)); SFX.step(surf); G.dip = Math.min(0.25, -fallV * 0.012); }
    // footsteps & head bob
    const moving = Math.hypot(vx, vz) > 0.1;
    if (P.grounded && moving) {
      G.bob += dt * 11; G.stepT -= dt;
      if (G.stepT <= 0) { SFX.step(surf); G.stepT = 0.29; }
    } else G.bob *= 0.9;
    // air
    G.air -= dt;
    const aL = G.air / G.airMax;
    if (aL < 0.3) { G.breathT -= dt; if (G.breathT <= 0) { G.breathIn = !G.breathIn; SFX.play(G.breathIn ? 'breathIn' : 'breathOut', 1 + (0.3 - aL) * 3); G.breathT = (0.45 + aL * 3.5) * (G.breathIn ? 0.9 : 1.15); } }
    if (aL < 0.1) { G.heartT -= dt; if (G.heartT <= 0) { SFX.play('heart'); G.heartT = 0.5 + aL * 3; } }
    if (G.air <= 0) { G.air = 0; die('Out of air!'); }
  }

  if (G.state === 'dying') {
    G.timer -= dt; G.roll += dt * 0.9; G.dip = Math.min(1.1, G.dip + dt * 1.2);
    if (G.timer <= 0) {
      G.lives--;
      if (G.lives <= 0) { setState('over'); }
      else loadLevel(false);
    }
  }
  if (G.state === 'exit') {
    G.timer += dt;
    if (G.timer > 0.6 && G.air > 0) {
      const d = Math.min(G.air, dt * 70); G.air -= d; addScore(Math.round(d * 8));
      if (Math.random() < 0.5) SFX.play('tick');
    }
    if (G.air <= 0 && G.timer > 1.4) {
      addScore(500);
      if (G.level + 1 >= C.LEVELS.length) { saved.reached = 0; store.set(saved); setState('won'); }
      else { G.level++; loadLevel(true); }
    }
  }

  // camera
  if (G.state === 'title') homeCam(dt);
  else {
    const camY = P.y + 1.45 + Math.abs(Math.sin(G.bob)) * 0.05 - G.dip;
    G.dip = G.state === 'dying' ? G.dip : G.dip * Math.pow(0.002, dt);
    camera.position.set(P.x + Math.cos(G.bob) * 0.02, camY, P.z);
    camera.rotation.set(G.pitch, G.yaw, G.roll + Math.sin(G.bob * 0.5) * 0.006);
  }

  animateWorld(dt);
  sparks.update(dt); debris.update(dt);
  if (dust && dust.points.visible) dust.update(dt, G.t);
  SFX.update(dt);
  renderer.render(scene, camera);
  hud(); drawMini();
}

function animateWorld(dt) {
  const L = G.L, t = G.t;
  LV.belts.forEach(b => { b.t.offset.x -= b.d * 2.2 * dt; });
  LV.lamps.forEach(l => {
    const f = 0.85 + 0.15 * Math.sin(t * 9 + l.seed) * Math.sin(t * 13.7 + l.seed * 2) + (Math.random() < 0.01 ? -0.4 : 0);
    l.light.intensity = 1.1 * f; l.halo.material.opacity = 0.6 * f;
  });
  LV.spikeGlows.forEach((g, i) => { g.material.opacity = 0.35 + 0.15 * Math.sin(t * 3 + i); });
  LV.keyObjs.forEach((o, i) => {
    if (!o.g.visible) return;
    o.g.position.y = o.k.y + Math.sin(t * 2.2 + i) * 0.08;
    o.gem.rotation.y = t * 2 + i; o.ring.rotation.set(t * 1.3 + i, t * 0.8, 0);
    o.sp.forEach((s, j) => { const a = t * 2.5 + j * 2.09; s.position.set(Math.cos(a) * 0.38, Math.sin(a * 1.3) * 0.25, Math.sin(a) * 0.38); });
  });
  // crumbling ledges
  LV.crumbleMeshes.forEach(m => {
    if (!m.visible) return;
    const { r, c, y } = m.userData, v = L.crumble[r][c];
    if (L.grid[r][c] !== '~') {
      m.visible = false;
      SFX.play('rockfall', 1, { x: c + 0.5, y, z: D / 2 });
      for (let k = 0; k < 24; k++) debris.spawn(c + Math.random(), y, Math.random() * D, rnd(-0.5, 0.5), rnd(-0.5, 1), rnd(-0.5, 0.5), [0.45, 0.36, 0.26], 1.2, 9);
      return;
    }
    if (v < 1) {
      m.scale.y = 0.35 + 0.65 * v; m.position.y = y + (1 - m.scale.y) * 0.12;
      m.position.x = c + 0.5 + (Math.random() - 0.5) * 0.04 * (1 - v);
      m.material.color.setScalar(0.5 + 0.5 * v);
      if (Math.random() < dt * 7) SFX.play('crack', 1, { x: c + 0.5, y, z: D / 2 });
      if (Math.random() < 0.3) debris.spawn(c + Math.random(), y - 0.13, Math.random() * D, 0, -0.5, 0, [0.4, 0.32, 0.24], 0.8, 9);
    }
  });
  // guardians
  L.guards.forEach((g, i) => {
    const o = LV.guardObjs[i];
    if (g.t === 'drum') { o.g.position.set(g.x, g.y, D / 2); o.roll.rotation.z = g.rot; if (Math.random() < 0.08) sparks.spawn(g.x, g.y - C.DRUM_R + 0.05, Math.random() * D, -g.dir * rnd(0.5, 2), rnd(0.5, 1.5), rnd(-0.3, 0.3), [1, 0.6, 0.2], 0.4, 8); }
    else {
      o.g.position.set(g.x, g.b, D / 2);
      const top = g.b + 0.9;
      o.rods.forEach(r => { const len = Math.max(0.01, o.ceil - top); r.scale.y = len; r.position.y = top + len / 2; });
      const hitBottom = o.wasDown && !g.down;
      if (hitBottom) {
        SFX.play('clank', 1, { x: g.x, y: g.b, z: D / 2 });
        for (let k = 0; k < 16; k++) debris.spawn(g.x + rnd(-0.6, 0.6), g.b + 0.05, Math.random() * D, rnd(-1.5, 1.5), rnd(0.5, 2), rnd(-1, 1), [0.75, 0.75, 0.75], 0.8, 3);
      }
      o.wasDown = g.down;
    }
  });
  // exit gate
  const gt = LV.gate, tgt = L.open ? 1 : 0;
  gt.open += (tgt - gt.open) * Math.min(1, dt * 2);
  gt.barsG.position.y = gt.open * 2.05; gt.barsG.visible = gt.open < 0.98;
  const col = new THREE.Color(0xff3020).lerp(new THREE.Color(0x40ffa0), gt.open);
  gt.panel.material.color.copy(col); gt.pad.material.color.copy(col); gt.light.color.copy(col);
  gt.panel.material.opacity = 0.35 + gt.open * 0.45 + Math.sin(t * 4) * 0.08;
  gt.light.intensity = 1 + gt.open * 1.5 + Math.sin(t * 6) * 0.2;
  shared.portal.offset.y = (shared.portal.offset.y + dt * (0.2 + gt.open * 0.8)) % 1;
  shared.fall.offset.y = (shared.fall.offset.y + dt * 1.6) % 1;
  if (L.open && Math.random() < 0.4) { const e = L.exit; sparks.spawn(e.x0 + 1 + rnd(-0.1, 0.1), e.y0 + 0.1, rnd(0.3, D - 0.3), 0, rnd(0.8, 1.8), 0, [0.3, 1, 0.6], 1.2, 0); }
  // water drips falling from the cavern roof
  G.dripT -= dt;
  if (G.dripT <= 0) {
    G.dripT = rnd(0.5, 1.6);
    const x = rnd(-4, W + 4), z = rnd(-12, D + 12), onWalk = z > -0.4 && z < D + 0.4 && x > 1 && x < W - 1;
    const yTop = onWalk ? H - 0.2 : 26, yHit = onWalk ? 1 : -11.2, tf = Math.sqrt(2 * (yTop - yHit) / 12);
    sparks.spawn(x, yTop, z, 0, 0, 0, [0.35, 0.55, 0.75], tf, 12);
    setTimeout(() => SFX.play('drip', onWalk ? 1 : 2.2, { x, y: yHit, z }), tf * 1000);
  }
}

// ---------- UI wiring ----------
$('startBtn').addEventListener('click', () => startGame(0));
$('contBtn').addEventListener('click', () => startGame(saved.reached || 0));
$('resumeBtn').addEventListener('click', resume);
$('restartBtn').addEventListener('click', () => { G.lives = Math.max(1, G.lives - 1); loadLevel(false); });
$('quitBtn').addEventListener('click', () => setState('title'));
$('overHome').addEventListener('click', () => setState('title'));
$('wonHome').addEventListener('click', () => setState('title'));
$('helpBtn').addEventListener('click', () => { SFX.init(); show('help', true); });
$('helpClose').addEventListener('click', () => show('help', false));
$('homeMute').addEventListener('click', () => { SFX.init(); SFX.setMute(!SFX.muted); syncMute(); });
$('againBtn').addEventListener('click', () => startGame(0));
$('wonBtn').addEventListener('click', () => startGame(0));
$('pauseBtn').addEventListener('click', e => { e.stopPropagation(); if (G.state === 'play') pause(); else if (G.state === 'paused') resume(); });
function syncMute() { $('muteBtn').classList.toggle('off', SFX.muted); $('muteBtn').setAttribute('aria-label', SFX.muted ? 'Sound off' : 'Sound on'); $('homeMute').textContent = SFX.muted ? 'Sound off' : 'Sound on'; $('homeMute').classList.toggle('on', !SFX.muted); }
$('muteBtn').addEventListener('click', e => { e.stopPropagation(); SFX.init(); SFX.setMute(!SFX.muted); syncMute(); });
$('mapBtn').addEventListener('click', e => { e.stopPropagation(); $('mini').classList.toggle('hide'); });
document.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { quality = b.dataset.q; saved.q = quality; store.set(saved); applyQuality(); }));
syncMute();

// ---------- boot ----------
try {
  scene.environment = buildEnv();
} catch (e) { /* reflections optional */ }
sharedTex();
sparks = new Pool(500, true, 0.09);
debris = new Pool(400, false, 0.07);
dust = makeDust();
applyQuality();
// show a live cavern behind the title screen
G.homeLevel = Math.min(saved.reached || 0, C.LEVELS.length - 1);
showcase(G.homeLevel);
$('boot').classList.add('done');
setState('title');
requestAnimationFrame(frame);
window.__deepseam = { G, C, scene, renderer };
}
