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

const spot = new THREE.SpotLight(0xfff0d8, 2.6, 24, 0.62, 0.55, 1.3);
spot.position.set(0.18, 0.14, 0.05);
spot.target.position.set(0, -0.2, -4);
camera.add(spot); camera.add(spot.target);
spot.shadow.camera.near = 0.3; spot.shadow.camera.far = 24;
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
  const n = 420, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * W; pos[i * 3 + 1] = 1 + Math.random() * (H - 2); pos[i * 3 + 2] = Math.random() * D; seed[i] = Math.random() * 100; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ size: 0.045, map: shared.glow, color: 0xffe0b0, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const points = new THREE.Points(g, m); points.frustumCulled = false; scene.add(points);
  return { points, pos, seed, n, update(dt, t) {
    for (let i = 0; i < n; i++) {
      const s = seed[i];
      pos[i * 3] += Math.sin(t * 0.3 + s) * 0.05 * dt;
      pos[i * 3 + 1] += (Math.sin(t * 0.21 + s * 2) * 0.06 - 0.02) * dt;
      pos[i * 3 + 2] += Math.cos(t * 0.27 + s) * 0.05 * dt;
      if (pos[i * 3 + 1] < 1) pos[i * 3 + 1] = H - 1.2;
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
function disposeWorld() {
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
const rnd = (a, b) => a + Math.random() * (b - a);

function buildLevel(L) {
  disposeWorld();
  sharedTex();
  world = new THREE.Group(); scene.add(world);
  const th = L.def.theme, T = themeTextures(L);
  scene.fog = new THREE.FogExp2(th.fog, 0.042);
  scene.background = new THREE.Color(th.fog);
  hemi.color.set(th.glow); hemi.intensity = 0.26;
  spot.color.set(0xfff0d8).lerp(new THREE.Color(th.lamp), 0.12);

  const rockMat = std({ map: T.rock.map, bumpMap: T.rock.bump, bumpScale: 0.06, roughness: 0.92, metalness: 0.0 }, 0.25);
  const wallMat = std({ map: T.wall.map, bumpMap: T.wall.bump, bumpScale: 0.08, roughness: 0.95 }, 0.2);
  const brickMat = std({ map: T.brick.map, bumpMap: T.brick.bump, bumpScale: 0.05, roughness: 0.85 }, 0.3);
  const plankMat = std({ map: T.plank.map, bumpMap: T.plank.bump, bumpScale: 0.03, roughness: 0.75 }, 0.3);
  const metalMat = std({ map: shared.metal.map, bumpMap: shared.metal.bump, bumpScale: 0.01, roughness: 0.35, metalness: 0.9, color: 0x9a9ea6 }, 1.0);
  const darkMetal = std({ map: shared.metal.map, roughness: 0.5, metalness: 0.85, color: 0x3a3c40 }, 0.8);
  const hazardMat = std({ map: shared.hazard.map, bumpMap: shared.hazard.bump, bumpScale: 0.02, roughness: 0.5, metalness: 0.55 }, 0.7);

  // back & front cave walls
  const wg = new THREE.PlaneGeometry(W, H, 1, 1);
  const back = new THREE.Mesh(wg, wallMat); back.position.set(W / 2, H / 2, 0); back.receiveShadow = true; world.add(back);
  const front = new THREE.Mesh(wg, wallMat); front.position.set(W / 2, H / 2, D); front.rotation.y = Math.PI; front.receiveShadow = true; world.add(front);

  // rock blocks
  const blockGeo = worldUV(new THREE.BoxGeometry(1, 1, D));
  const border = [], inner = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (L.grid[r][c] === '#') {
    const a = [c + 0.5, H - 1 - r + 0.5, D / 2];
    (r === 0 || r === H - 1 || c === 0 || c === W - 1 ? border : inner).push(a);
  }
  const rockBlockMat = std({ map: T.rock.map, bumpMap: T.rock.bump, bumpScale: 0.06, roughness: 0.92 }, 0.25);
  instanced(worldUV(new THREE.BoxGeometry(1, 1, D), 1 / 3), rockBlockMat, border, false);
  instanced(blockGeo, brickMat, inner, true);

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
  LV.belts = [{ t: beltL, d: -1 }, { t: beltR, d: 1 }];
  const beltMat = t => std({ map: t, bumpMap: T.belt.bump, bumpScale: 0.03, roughness: 0.6, metalness: 0.2 }, 0.4);
  instanced(slab, beltMat(beltL), convL, true);
  instanced(slab, beltMat(beltR), convR, true);

  // steel beams under every run of ledge, plus rollers at conveyor ends
  const beams = [], rollers = [];
  for (let r = 1; r < H - 1; r++) {
    let c = 1;
    while (c < W - 1) {
      const ch = L.grid[r][c];
      if ('=~<>'.includes(ch)) {
        let e = c; while (e + 1 < W - 1 && '=~<>'.includes(L.grid[r][e + 1])) e++;
        const len = e - c + 1, y = H - r - 0.25 - 0.07;
        beams.push([c + len / 2, y, 0.32, 0, 0, 0, len, 1, 1], [c + len / 2, y, D - 0.32, 0, 0, 0, len, 1, 1]);
        if (ch === '<' || ch === '>') { rollers.push([c, H - r - 0.125, D / 2, Math.PI / 2, 0, 0], [e + 1, H - r - 0.125, D / 2, Math.PI / 2, 0, 0]); }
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
  // timber props along both walls and ceiling cross-beams
  const posts = [], headers = [];
  for (let c = 3; c < W - 1; c += 6) {
    posts.push([c, H / 2, 0.13, 0, 0, 0, 1, 1, 1], [c, H / 2, D - 0.13, 0, 0, 0, 1, 1, 1]);
    headers.push([c, H - 1 - 0.14, D / 2]);
  }
  const timberMat = std({ map: T.plank.map, bumpMap: T.plank.bump, bumpScale: 0.03, roughness: 0.8, color: 0x8a6a50 }, 0.2);
  instanced(worldUV(new THREE.BoxGeometry(0.26, H - 2, 0.26)), timberMat, posts, true);
  instanced(worldUV(new THREE.BoxGeometry(0.28, 0.28, D)), timberMat, headers, true);

  // sagging cables between props
  const cableMat = std({ color: 0x151515, roughness: 0.6, metalness: 0.3 }, 0.4);
  for (const z of [0.2, D - 0.2]) for (let c = 3; c + 6 < W - 1; c += 6) {
    const y = H - 2.2 + (z < 1 ? 0 : -0.4);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(c, y, z), new THREE.Vector3(c + 3, y - rnd(0.35, 0.6), z), new THREE.Vector3(c + 6, y, z)]);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.025, 5, false), cableMat);
    world.add(m);
  }

  // mine-cart rails on the cavern floor
  const rails = [], sleepers = [];
  rails.push([W / 2, 1.04, 1.35, 0, 0, 0, W - 2, 1, 1], [W / 2, 1.04, D - 1.35, 0, 0, 0, W - 2, 1, 1]);
  for (let x = 1.4; x < W - 1.2; x += 0.75) sleepers.push([x, 1.012, D / 2, 0, rnd(-0.04, 0.04), 0]);
  instanced(new THREE.BoxGeometry(1, 0.07, 0.07), metalMat, rails, true);
  instanced(worldUV(new THREE.BoxGeometry(0.2, 0.05, 2.0)), timberMat, sleepers, true);

  // stalactites from the ceiling, rubble along the walls, boulders bulging from walls
  const stal = [], rubble = [], boulders = [];
  for (let i = 0; i < 70; i++) { const h = rnd(0.2, 0.9); stal.push([rnd(1.2, W - 1.2), H - 1 - h / 2, rnd(0.2, D - 0.2), Math.PI + rnd(-0.1, 0.1), rnd(0, 6), 0, rnd(0.7, 1.6), h, rnd(0.7, 1.6)]); }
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
  for (let i = 0; i < 90; i++) {
    const s = rnd(0.25, 0.8), z = Math.random() < 0.5 ? -s * 0.55 : D + s * 0.55;
    boulders.push([rnd(1, W - 1), rnd(1, H - 1), z, rnd(0, 6), rnd(0, 6), rnd(0, 6), s * rnd(1, 1.8), s, s]);
  }
  instanced(new THREE.IcosahedronGeometry(1, 1), rockMat, boulders, false);

  // lanterns
  LV.lamps = [];
  const spots = [[6, 4, 0.22], [24, 7, 0.22], [14, 10, D - 0.22], [28, 3, D - 0.22]];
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

// ---------- audio ----------
const SFX = {
  ctx: null, master: null, muted: !!saved.mute,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.7; this.master.connect(c.destination);
    const len = c.sampleRate; this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // ambient cave drone
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; f.Q.value = 4;
    const ag = c.createGain(); ag.gain.value = 0.05; f.connect(ag); ag.connect(this.master);
    [55, 55.6, 82.4].forEach(fr => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(); });
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 70; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  },
  setMute(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; saved.mute = m; store.set(saved); },
  tone(freq, dur, type, vol, slide, delay) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  },
  hiss(dur, vol, freq, type, delay) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + (delay || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type || 'lowpass'; f.frequency.value = freq || 800;
    g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  },
  play(n, v) {
    if (!this.ctx) return;
    switch (n) {
      case 'jump': this.tone(260, 0.2, 'square', 0.07, 520); break;
      case 'land': this.hiss(0.09, 0.22 * (v || 1), 260); break;
      case 'step': this.hiss(0.05, 0.07, 500 + Math.random() * 400, 'bandpass'); break;
      case 'key': [988, 1245, 1480, 1976].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.12, null, i * 0.06)); break;
      case 'open': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 'square', 0.06, null, i * 0.08)); this.hiss(0.8, 0.1, 2000, 'highpass'); break;
      case 'die': this.tone(520, 0.9, 'sawtooth', 0.14, 50); this.hiss(0.5, 0.25, 600); break;
      case 'crumble': this.hiss(0.18, 0.16, 700); break;
      case 'clank': this.tone(90 + Math.random() * 20, 0.25, 'square', 0.12 * (v || 1), 45); this.hiss(0.3, 0.18 * (v || 1), 1500, 'bandpass'); break;
      case 'air': this.tone(1400, 0.07, 'sine', 0.08); break;
      case 'tally': this.tone(1600 + Math.random() * 300, 0.03, 'square', 0.03); break;
      case 'drip': this.tone(1700 + Math.random() * 900, 0.14, 'sine', 0.035, 700); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.12, null, i * 0.13)); break;
    }
  },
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
const G = { state: 'boot', level: 0, lives: 5, score: 0, L: null, P: null, yaw: -Math.PI / 2, pitch: 0, air: 0, airMax: 0, timer: 0, acc: 0, nextLife: 10000, bob: 0, dip: 0, stepT: 0, airBeep: 0, roll: 0, deathMsg: '', t: 0, dripT: 2 };
const STEP = 1 / 120;
const hi = () => saved.hi || 0;

function show(id, on) { $(id).classList.toggle('show', on); }
function setState(s) {
  G.state = s;
  ['title', 'pause', 'over', 'won'].forEach(id => show(id, false));
  if (s === 'title') { show('title', true); refreshTitle(); }
  if (s === 'paused') show('pause', true);
  if (s === 'over') { show('over', true); $('overScore').textContent = G.score.toLocaleString(); $('overHi').textContent = hi().toLocaleString(); }
  if (s === 'won') { show('won', true); $('wonScore').textContent = G.score.toLocaleString(); $('wonHi').textContent = hi().toLocaleString(); }
  document.body.classList.toggle('playing', s === 'play' || s === 'intro' || s === 'dying' || s === 'exit');
  if (s !== 'play' && inp.locked && document.exitPointerLock) document.exitPointerLock();
}
function refreshTitle() {
  const r = saved.reached || 0;
  $('contBtn').hidden = r < 1;
  $('contBtn').textContent = 'Continue from cavern ' + (r + 1);
  $('titleHi').textContent = hi() ? 'Best score ' + hi().toLocaleString() : '';
}
function startGame(from) {
  SFX.init();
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
function die(msg) {
  if (G.state !== 'play') return;
  G.state = 'dying'; G.timer = 1.4; G.deathMsg = msg;
  SFX.play('die'); flash('#ff2030');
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
    G.yaw = -Math.PI / 2 + 0.35 + Math.sin(G.t * 0.15) * 0.45; G.pitch = 0.1 + Math.sin(G.t * 0.11) * 0.08;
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
      if (C.hazardHit(L, P)) die('Crystal spikes!');
      else if (C.guardHit(L, P)) die('Flattened by a guardian!');
      const n = C.collectKeys(L, P);
      if (n) {
        SFX.play('key'); addScore(100 * n);
        L.keys.forEach((k, i) => { if (k.got && LV.keyObjs[i].g.visible) { LV.keyObjs[i].g.visible = false; sparks.burst(k.x, k.y, D / 2, 50, 3.5, [1, 0.8, 0.3], 0.9, 2); } });
        if (L.open && !LV.gate.announced) { LV.gate.announced = true; SFX.play('open'); toast('All keys found: the lift is open!'); }
      }
      if (C.atExit(L, P)) { G.state = 'exit'; G.timer = 0; SFX.play('win'); flash('#7dffb0'); }
    }
    ev.forEach(e => {
      if (e === 'jump') SFX.play('jump');
      if (e === 'crumbled') SFX.play('crumble');
    });
    if (fallV < -6) { SFX.play('land', Math.min(1.5, -fallV / 14)); G.dip = Math.min(0.25, -fallV * 0.012); }
    // footsteps & head bob
    const moving = Math.hypot(vx, vz) > 0.1;
    if (P.grounded && moving) {
      G.bob += dt * 11; G.stepT -= dt;
      if (G.stepT <= 0) { SFX.play('step'); G.stepT = 0.29; }
    } else G.bob *= 0.9;
    // air
    G.air -= dt;
    if (G.air / G.airMax < 0.2) { G.airBeep -= dt; if (G.airBeep <= 0) { SFX.play('air'); G.airBeep = G.air / G.airMax < 0.08 ? 0.35 : 1; } }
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
      if (Math.random() < 0.5) SFX.play('tally');
    }
    if (G.air <= 0 && G.timer > 1.4) {
      addScore(500);
      if (G.level + 1 >= C.LEVELS.length) { saved.reached = 0; store.set(saved); setState('won'); }
      else { G.level++; loadLevel(true); }
    }
  }

  // camera
  const camY = P.y + 1.45 + Math.abs(Math.sin(G.bob)) * 0.05 - G.dip;
  G.dip = G.state === 'dying' ? G.dip : G.dip * Math.pow(0.002, dt);
  camera.position.set(P.x + Math.cos(G.bob) * 0.02, camY, P.z);
  camera.rotation.set(G.pitch, G.yaw, G.roll + Math.sin(G.bob * 0.5) * 0.006);

  animateWorld(dt);
  sparks.update(dt); debris.update(dt);
  if (dust && dust.points.visible) dust.update(dt, G.t);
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
      for (let k = 0; k < 24; k++) debris.spawn(c + Math.random(), y, Math.random() * D, rnd(-0.5, 0.5), rnd(-0.5, 1), rnd(-0.5, 0.5), [0.45, 0.36, 0.26], 1.2, 9);
      return;
    }
    if (v < 1) {
      m.scale.y = 0.35 + 0.65 * v; m.position.y = y + (1 - m.scale.y) * 0.12;
      m.position.x = c + 0.5 + (Math.random() - 0.5) * 0.04 * (1 - v);
      m.material.color.setScalar(0.5 + 0.5 * v);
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
        const dist = Math.hypot(G.P.x - g.x, G.P.y - g.b);
        if (dist < 14) SFX.play('clank', Math.max(0.15, 1 - dist / 14));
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
  if (L.open && Math.random() < 0.4) { const e = L.exit; sparks.spawn(e.x0 + 1 + rnd(-0.1, 0.1), e.y0 + 0.1, rnd(0.3, D - 0.3), 0, rnd(0.8, 1.8), 0, [0.3, 1, 0.6], 1.2, 0); }
  // water drips
  G.dripT -= dt;
  if (G.dripT <= 0) {
    G.dripT = rnd(1.5, 4);
    const x = rnd(2, W - 2), z = rnd(0.5, D - 0.5);
    sparks.spawn(x, H - 1.1, z, 0, -0.5, 0, [0.4, 0.6, 0.8], 1.4, 12);
    if (Math.hypot(x - G.P.x, z - G.P.z) < 10) setTimeout(() => SFX.play('drip'), 450);
  }
}

// ---------- UI wiring ----------
$('startBtn').addEventListener('click', () => startGame(0));
$('contBtn').addEventListener('click', () => startGame(saved.reached || 0));
$('resumeBtn').addEventListener('click', resume);
$('restartBtn').addEventListener('click', () => { G.lives = Math.max(1, G.lives - 1); loadLevel(false); });
$('quitBtn').addEventListener('click', () => setState('title'));
$('againBtn').addEventListener('click', () => startGame(0));
$('wonBtn').addEventListener('click', () => startGame(0));
$('pauseBtn').addEventListener('click', e => { e.stopPropagation(); if (G.state === 'play') pause(); else if (G.state === 'paused') resume(); });
function syncMute() { $('muteBtn').classList.toggle('off', SFX.muted); $('muteBtn').setAttribute('aria-label', SFX.muted ? 'Sound off' : 'Sound on'); }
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
LV = {}; G.L = C.parseLevel(0); G.P = C.newPlayer(G.L); G.air = G.airMax = G.L.def.air;
buildLevel(G.L);
G.P.x = 5.5; G.yaw = -Math.PI / 2 + 0.35; G.pitch = 0.08;
$('boot').classList.add('done');
setState('title');
requestAnimationFrame(frame);
window.__deepseam = { G, C, scene, renderer };
}
