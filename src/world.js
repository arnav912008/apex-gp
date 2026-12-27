// The island: terrain, roads, landmarks, scenery and seasons.
import * as THREE from '../vendor/three.module.min.js';

export const SIZE = 3200;
const HALF_SIZE = SIZE / 2;

export const PLACES = [
  {id: 'city', name: 'Neon City', jp: 'ネオン街', x: 450, z: 395, h: Math.PI},
  {id: 'sakura', name: 'Sakura Avenue', jp: '桜並木', x: 100, z: 300, h: -2.08},
  {id: 'lake', name: 'Lake Kagami', jp: '鏡湖', x: -500, z: 180, h: -1.57},
  {id: 'yard', name: 'Drift Yard', jp: 'ドリフト場', x: 60, z: -190, h: 1.57},
  {id: 'torii', name: 'Torii Path', jp: '鳥居の道', x: -10, z: -303, h: -1.75},
  {id: 'summit', name: 'Hoshi Pass Summit', jp: '星峠', x: -600, z: -600, h: -2.4},
  {id: 'bamboo', name: 'Bamboo Grove', jp: '竹林', x: 450, z: -520, h: 2.6},
  {id: 'coast', name: 'Sunset Coast', jp: '夕日海岸', x: 100, z: 1050, h: -1.7},
];

const circle = (cx, cz, r, n) => Array.from({length: n}, (_, i) => [cx + Math.cos(i / n * Math.PI * 2) * r, cz + Math.sin(i / n * Math.PI * 2) * r]);
const CITY_X = [260, 355, 450, 545, 640], CITY_Z = [170, 260, 350, 440, 530];
const ROADS = [
  {name: 'ring', closed: true, w: 13, pts: [[0,-1000],[600,-850],[1000,-300],[1045,300],[750,850],[100,1050],[-600,950],[-1050,400],[-1080,-150],[-850,-780],[-450,-950]]},
  {name: 'avenue', w: 12, pts: [[260,350],[100,300],[-80,200],[-200,230],[-290,290]]},
  {name: 'lake', closed: true, w: 11, pts: circle(-500, 450, 270, 12)},
  {name: 'west', w: 11, pts: [[-770,450],[-900,425],[-1050,400]]},
  {name: 'east', w: 12, pts: [[640,350],[800,330],[1045,300]]},
  {name: 'north', w: 12, pts: [[450,170],[400,0],[250,-150],[150,-250],[200,-420],[450,-520],[560,-700],[600,-850]]},
  {name: 'south', w: 12, pts: [[450,530],[380,700],[220,880],[100,1050]]},
  {name: 'touge', w: 11, pts: [[-1080,-150],[-900,-205],[-700,-240],[-480,-255],[-385,-320],[-470,-380],[-720,-365],[-815,-430],[-720,-500],[-500,-465],[-385,-515],[-440,-600],[-600,-600],[-670,-690],[-550,-800],[-450,-950]]},
  {name: 'shrine', w: 12, pts: [[150,-250],[0,-300],[-150,-330],[-300,-295],[-480,-255]]},
  ...CITY_X.map(x => ({name: 'street', w: 11, pts: [[x, CITY_Z[0]], [x, CITY_Z[4]]]})),
  ...CITY_Z.map(z => ({name: 'street', w: 11, pts: [[CITY_X[0], z], [CITY_X[4], z]]})),
];

/* ---------- height field ---------- */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hill = (x, z, cx, cz, h, s) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return (hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u) * (1 - v) + (hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u) * v;
}
// Smooth land shape. Roads follow it exactly, so junctions always line up.
function macro(x, z) {
  let h = 5 + hill(x, z, -600, -550, 140, 230) + hill(x, z, 720, -520, 40, 200) + hill(x, z, -100, -720, 45, 170) + hill(x, z, -950, 700, 35, 190);
  h -= 13 * smooth(232, 150, Math.hypot(x + 500, z - 450));
  // The south shore drops away steeply so the sea is visible from the coast road.
  const r = Math.max(Math.hypot(x, z) - 1270, (z - 1064) * 2.4);
  return h + (-12 - h) * smooth(0, 130, r);
}
const YARD = {x0: 5, x1: 118, z0: -235, z1: -145};
const inCity = (x, z, m = 0) => x > 245 - m && x < 655 + m && z > 155 - m && z < 545 + m;
const inYard = (x, z, m = 0) => x > YARD.x0 - m && x < YARD.x1 + m && z > YARD.z0 - m && z < YARD.z1 + m;
const FLAT = [[-240,-420,30], [-200,-385,26]];
const PADDIES = [];

const CELL = 4, GN = SIZE / CELL + 1;
const roadGrid = new Float32Array(GN * GN).fill(99);
export function roadDist(x, z) {
  const gx = Math.min(GN - 2, Math.max(0, (x + HALF_SIZE) / CELL)), gz = Math.min(GN - 2, Math.max(0, (z + HALF_SIZE) / CELL));
  const ix = gx | 0, iz = gz | 0, u = gx - ix, v = gz - iz, i = iz * GN + ix;
  return (roadGrid[i] * (1 - u) + roadGrid[i + 1] * u) * (1 - v) + (roadGrid[i + GN] * (1 - u) + roadGrid[i + GN + 1] * u) * v;
}
export function height(x, z) {
  let h = macro(x, z);
  const d = roadDist(x, z);
  if (d > 16 && !inCity(x, z, 10) && !inYard(x, z, 10)) {
    let fade = smooth(16, 55, d) * smooth(235, 300, Math.hypot(x + 500, z - 450)) * smooth(2, 5, h);
    for (const [fx, fz, r] of FLAT) fade *= smooth(r, r + 20, Math.hypot(x - fx, z - fz));
    h += ((noise(x / 70, z / 70) - .35) * 8 + (noise(x / 23, z / 23) - .5) * 2) * fade;
  }
  return h;
}
export const onPavement = (x, z) => roadDist(x, z) < 7 || inYard(x, z) || inCity(x, z);
export const inBounds = (x, z) => Math.abs(x) < HALF_SIZE - 40 && Math.abs(z) < HALF_SIZE - 40;

export const roadPaths = ROADS.map(r => {
  const v = r.pts.map(p => new THREE.Vector3(p[0], 0, p[1]));
  const curve = v.length === 2 ? new THREE.LineCurve3(v[0], v[1]) : new THREE.CatmullRomCurve3(v, !!r.closed, 'centripetal');
  const n = Math.ceil(curve.getLength() / 4);
  curve.arcLengthDivisions = n * 4;
  const pts = curve.getSpacedPoints(n).map(p => ({x: p.x, z: p.z}));
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.tx = (b.x - a.x) / l; p.tz = (b.z - a.z) / l;
  });
  return {...r, pts};
});
for (const r of roadPaths) for (const p of r.pts) {
  const cx = Math.round((p.x + HALF_SIZE) / CELL), cz = Math.round((p.z + HALF_SIZE) / CELL);
  for (let dz = -15; dz <= 15; dz++) for (let dx = -15; dx <= 15; dx++) {
    const i = (cz + dz) * GN + cx + dx, d = Math.hypot((cx + dx) * CELL - HALF_SIZE - p.x, (cz + dz) * CELL - HALF_SIZE - p.z);
    if (d < roadGrid[i]) roadGrid[i] = d;
  }
}
export function nearestRoadPoint(x, z) {
  let best = null, bd = Infinity;
  for (const r of roadPaths) for (const p of r.pts) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[rnd() * a.length | 0];

// Rice paddies are chosen up front so the terrain is built level beneath them.
for (let x = -270; x < 200; x += 42) for (let z = 30; z < 520; z += 34) {
  const clear = [[0,0],[-18,-14],[18,-14],[-18,14],[18,14],[0,-14],[0,14]].every(([a, b]) => roadDist(x + a, z + b) > 21 && !inCity(x + a, z + b, 6));
  if (!clear || Math.hypot(x + 500, z - 450) < 300 || rnd() < .15) continue;
  PADDIES.push([x, z]); FLAT.push([x, z, 30]);
}

/* ---------- collisions ---------- */
const solids = new Map();
function addSolid(o) {
  const rx = o.hx ?? o.r, rz = o.hz ?? o.r;
  for (let i = Math.floor((o.x - rx) / 20); i <= Math.floor((o.x + rx) / 20); i++)
    for (let j = Math.floor((o.z - rz) / 20); j <= Math.floor((o.z + rz) / 20); j++) {
      const k = i + ',' + j;
      if (!solids.has(k)) solids.set(k, []);
      solids.get(k).push(o);
    }
}
// Returns the push-out vector for a circle of radius r, or null.
export function collide(x, z, r) {
  const gx = Math.floor(x / 20), gz = Math.floor(z / 20);
  for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++)
    for (const o of solids.get(i + ',' + j) || []) {
      const px = o.hx ? Math.max(o.x - o.hx, Math.min(o.x + o.hx, x)) : o.x;
      const pz = o.hz ? Math.max(o.z - o.hz, Math.min(o.z + o.hz, z)) : o.z;
      const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz), min = r + (o.hx ? 0 : o.r);
      if (d < min && d > 1e-4) return {x: dx / d * (min - d), z: dz / d * (min - d), nx: dx / d, nz: dz / d};
    }
  return null;
}

/* ---------- mesh helpers ---------- */
// Merges many coloured primitives into one mesh per material.
class Batch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; }
  add(geo, color, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)));
    const c = new THREE.Color(color), n = g.attributes.position.count;
    for (const v of g.attributes.position.array) this.pos.push(v);
    for (const v of g.attributes.normal.array) this.nor.push(v);
    for (const v of g.attributes.uv.array) this.uv.push(v);
    for (let i = 0; i < n; i++) this.col.push(c.r, c.g, c.b);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function speckle(g, w, h, base, spread, n) {
  g.fillStyle = `rgb(${base},${base},${base + 3})`; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = base + (Math.random() - .5) * spread | 0;
    g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
}

export const SEASONS = {
  spring: {name: 'Spring', grass: [0x6f9d45, 0x86ad4e], blossom: [0xffb7cf, 0xffc9dc, 0xf79fc0], leaf: [0x7fae4b, 0x8fbc55], pine: [0x2e5d3a, 0x38683f], bamboo: [0x7da84a, 0x93b955], paddy: 0x6f93a6, rock: 0x77726a, particle: 0xffc2d8},
  summer: {name: 'Summer', grass: [0x4f8a32, 0x5f9a38], blossom: [0x3f7d2e, 0x4a8a35, 0x56933a], leaf: [0x3a7a2a, 0x4c8c30], pine: [0x1f4d2c, 0x285a32], bamboo: [0x5f9636, 0x74aa40], paddy: 0x4f9a35, rock: 0x6f6a60, particle: 0xd8ff6a},
  autumn: {name: 'Autumn', grass: [0xa4913f, 0x8f8a3a], blossom: [0xd2401f, 0xe8702a, 0xb52a22], leaf: [0xe0a526, 0xd9661f, 0xf0c030], pine: [0x2c4f30, 0x3a5a2e], bamboo: [0x93a042, 0xb0a94a], paddy: 0xcfa640, rock: 0x74685c, particle: 0xe2662a},
  winter: {name: 'Winter', grass: [0xe4eaf0, 0xf4f7fa], blossom: [0xdfe6ee, 0xf2f5f8, 0xc9d2dc], leaf: [0xd5dde6, 0xeef2f6], pine: [0x5d7a72, 0x93a8a2], bamboo: [0x9db59a, 0xc3d3c0], paddy: 0xdbe6ee, rock: 0x9aa0a8, particle: 0xffffff},
};

export function buildWorld(scene) {
  const solid = new Batch(), roof = new Batch(), glow = new Batch(), windows = new Batch(), asphalt = new Batch();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(.5, .5, 1, 8);
  const pyramid = new THREE.ConeGeometry(.707, 1, 4).rotateY(Math.PI / 4);
  // y is measured from the base of the part.
  const part = (batch, color, x, y, z, w, h, d, ry = 0, geo = box) => batch.add(geo, color, x, y + h / 2, z, ry, w, h, d);

  /* terrain */
  const terrain = [];
  const terrainMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const CH = 16, Q = 25;
  for (let cz = 0; cz < CH; cz++) for (let cx = 0; cx < CH; cx++) {
    const g = new THREE.PlaneGeometry(SIZE / CH, SIZE / CH, Q, Q).rotateX(-Math.PI / 2);
    g.translate(-HALF_SIZE + (cx + .5) * SIZE / CH, 0, -HALF_SIZE + (cz + .5) * SIZE / CH);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, height(x, z) - (roadDist(x, z) < 14 || inYard(x, z, 8) ? .2 : 0));
    }
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    const mesh = new THREE.Mesh(g, terrainMat);
    mesh.receiveShadow = true;
    scene.add(mesh); terrain.push(mesh);
  }
  function paintTerrain(s) {
    const a = new THREE.Color(s.grass[0]), b = new THREE.Color(s.grass[1]), rock = new THREE.Color(s.rock);
    const sand = new THREE.Color(0xd8c48f), city = new THREE.Color(0x6d6f75), tmp = new THREE.Color();
    for (const m of terrain) {
      const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, c = m.geometry.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (inCity(x, z)) tmp.copy(city);
        else if (y < 2.2) tmp.copy(sand);
        else {
          tmp.copy(a).lerp(b, noise(x / 40, z / 40));
          tmp.lerp(rock, smooth(.93, .8, n.getY(i)));
          tmp.multiplyScalar(.9 + noise(x / 9, z / 9) * .2);
        }
        c.setXYZ(i, tmp.r, tmp.g, tmp.b);
      }
      c.needsUpdate = true;
    }
  }

  /* water */
  const water = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({color: 0x2a6f8f, roughness: .12, metalness: .6}));
  scene.add(water);

  /* roads */
  const roadTex = canvasTexture(256, 256, (g, w, h) => {
    speckle(g, w, h, 62, 26, 3500);
    g.fillStyle = '#e8e8e2';
    g.fillRect(8, 0, 6, h); g.fillRect(w - 14, 0, 6, h);
    g.fillStyle = '#f0b62e'; g.fillRect(w / 2 - 3, 0, 6, h * .55);
  });
  const roadMat = new THREE.MeshStandardMaterial({map: roadTex, roughness: .85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2});
  const roadGeo = (pts, width, lift) => {
    const pos = [], uv = [], nor = [], idx = [];
    let len = 0;
    pts.forEach((p, i) => {
      if (i) len += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      for (const s of [-1, 1]) {
        const x = p.x + p.tz * s * width / 2, z = p.z - p.tx * s * width / 2;
        pos.push(x, height(x, z) + lift, z); uv.push(s > 0 ? 1 : 0, len / 12); nor.push(0, 1, 0);
      }
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Keep normals pointing up whichever way the ribbon was wound.
    if (g.attributes.normal.getY(0) < 0) { idx.reverse(); g.setIndex(idx); g.computeVertexNormals(); }
    return g;
  };
  roadPaths.forEach((r, i) => {
    const m = new THREE.Mesh(roadGeo(r.pts, r.w, .12 + i * .004), roadMat);
    m.receiveShadow = true; scene.add(m);
  });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const x of CITY_X) for (const z of CITY_Z) asphalt.add(flat, 0xffffff, x, height(x, z) + .22, z, 0, 11, 1, 11);
  for (let x = YARD.x0; x < YARD.x1; x += 8) for (let z = YARD.z0; z < YARD.z1; z += 8) {
    const w = Math.min(8, YARD.x1 - x), d = Math.min(8, YARD.z1 - z);
    asphalt.add(flat, 0xffffff, x + w / 2, height(x + w / 2, z + d / 2) + .09, z + d / 2, 0, w, 1, d);
  }

  /* city */
  const signs = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const cx = (CITY_X[i] + CITY_X[i + 1]) / 2, cz = (CITY_Z[j] + CITY_Z[j + 1]) / 2, y = height(cx, cz);
    part(solid, 0x8d8f94, cx, y - .4, cz, 80, .55, 76);
    if (i === 2 && j === 1) { tower(cx, y, cz); continue; }
    for (const ox of [-20, 20]) for (const oz of [-19, 19]) {
      const w = 26 + rnd() * 9, d = 24 + rnd() * 8, h = 12 + rnd() * rnd() * 70;
      const x = cx + ox, z = cz + oz;
      const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
      // Repeat the window texture to match each face's real size.
      for (let v = 0; v < uv.count; v++) {
        const face = v / 4 | 0, lid = face === 2 || face === 3;
        uv.setXY(v, lid ? 0 : uv.getX(v) * (face < 2 ? d : w) / 16, lid ? 0 : uv.getY(v) * h / 16);
      }
      windows.add(g, pick([0xc9ced8, 0xb9a89a, 0x8fa4bd, 0xd8d2c4, 0x7d8494]), x, y + h / 2, z);
      part(roof, 0x44474f, x, y + h, z, w * .5, 2, d * .5);
      addSolid({x, z, hx: w / 2, hz: d / 2});
      // Neon signs on the faces that look onto a street.
      for (const s of [-1, 1]) if (rnd() > .45) signs.push({x: x + Math.sign(ox) * (w / 2 + .3), z: z + s * d * .25, y: y + 4 + rnd() * Math.min(h - 8, 16), ry: Math.sign(ox) * Math.PI / 2});
    }
    for (const s of [-1, 1]) {
      const x = cx + s * 38.6, z = cz + (rnd() - .5) * 50;
      part(solid, pick([0xd8262f, 0x1e62c9, 0xf2f2f2]), x, y, z, 1.1, 2.1, 2.2);
      part(glow, 0xbfe8ff, x + s * .58, y + .8, z, .05, 1, 1.7);
      addSolid({x, z, hx: .7, hz: 1.2});
    }
  }
  function tower(x, y, z) {
    for (let k = 0; k < 9; k++) {
      const w = 30 * (1 - k / 10.5), h = 13;
      for (const [sx, sz] of [[-1,-1],[1,-1],[1,1],[-1,1]])
        part(solid, k % 2 ? 0xf4f4f4 : 0xe8431e, x + sx * w / 2, y + k * h, z + sz * w / 2, 1.6, h + 1, 1.6);
      for (const s of [-1, 1]) {
        part(solid, 0xe8431e, x, y + k * h + h - 1, z + s * w / 2, w, .9, .9);
        part(solid, 0xe8431e, x + s * w / 2, y + k * h + h - 1, z, .9, .9, w);
      }
      part(glow, 0xffa640, x, y + k * h + h - .1, z, 2, 1, 2);
    }
    part(solid, 0xf4f4f4, x, y + 117, z, 9, 4, 9);
    part(glow, 0xff5030, x, y + 121, z, 1, 26, 1, 0, cyl);
    addSolid({x, z, r: 17});
  }
  const WORDS = ['ラーメン', '寿司', 'カラオケ', 'ホテル', '居酒屋', '喫茶店', 'ゲーム', '温泉'];
  const COLORS = ['#ff2d8a', '#18e0ff', '#ffd21f', '#8cff4a', '#ff6a2d', '#b56bff'];
  const signMats = WORDS.map((word, i) => new THREE.MeshBasicMaterial({map: canvasTexture(128, 384, (g, w, h) => {
    g.fillStyle = '#120d1e'; g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = COLORS[i % COLORS.length];
    g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const size = Math.min(80, (h - 50) / word.length);
    g.font = `900 ${size}px sans-serif`;
    [...word].forEach((ch, n) => g.fillText(ch, w / 2, h / 2 + (n - (word.length - 1) / 2) * size));
  })}));
  const signGeo = new THREE.BoxGeometry(2.6, 7, .4);
  signs.forEach((s, i) => {
    const m = new THREE.Mesh(signGeo, signMats[i % signMats.length]);
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry; scene.add(m);
  });

  /* drift yard */
  const cones = [];
  const coneGeo = new THREE.ConeGeometry(.35, .9, 8).translate(0, .45, 0);
  const coneMat = new THREE.MeshLambertMaterial({color: 0xff6a00});
  const addCone = (x, z) => {
    const m = new THREE.Mesh(coneGeo, coneMat);
    m.position.set(x, height(x, z) + .1, z); m.castShadow = true; scene.add(m);
    cones.push({m, home: m.position.clone(), vx: 0, vy: 0, vz: 0, live: false, t: 0});
  };
  for (const cx of [35, 90]) for (let i = 0; i < 14; i++) addCone(cx + Math.cos(i / 14 * 6.283) * 11, -190 + Math.sin(i / 14 * 6.283) * 11);
  for (const [x, z] of [[YARD.x0, YARD.z0 + 20], [YARD.x0, YARD.z1 - 10]]) for (let k = 0; k < 5; k++) {
    part(solid, k % 2 ? 0xf2f2f2 : 0xd8262f, x, height(x, z), z + k * 2.4 - 5, .8, 1, 2.4);
    addSolid({x, z: z + k * 2.4 - 5, r: 1.1});
  }

  /* shrine landmarks */
  function torii(x, z, ry, span, tall, scale = 1) {
    const y = Math.max(-3, height(x, z)), cos = Math.cos(ry), sin = Math.sin(ry), red = 0xd5361f;
    for (const s of [-1, 1]) {
      const px = x + cos * s * span / 2, pz = z - sin * s * span / 2;
      part(solid, red, px, y - 6, pz, .8 * scale, tall + 6, .8 * scale, 0, cyl);
      part(solid, 0x1d1d1f, px, y, pz, 1.1 * scale, .7, 1.1 * scale, 0, cyl);
      addSolid({x: px, z: pz, r: .5 * scale});
    }
    part(solid, red, x, y + tall - 1.6 * scale, z, span + 1.2 * scale, .45 * scale, .45 * scale, ry);
    part(solid, red, x, y + tall, z, span + 2.6 * scale, .5 * scale, .8 * scale, ry);
    part(roof, 0x1d1d1f, x, y + tall + .5 * scale, z, span + 3.4 * scale, .4 * scale, 1.1 * scale, ry);
  }
  roadPaths.find(r => r.name === 'shrine').pts.forEach((p, i) => {
    if (i % 2 === 0 && p.x < -10 && p.x > -230) torii(p.x, p.z, Math.atan2(p.tx, p.tz), 14.5, 6.8);
  });
  torii(-430, 395, .7, 16, 14, 2.4);
  { // five-storey pagoda
    const x = -240, z = -420, y = height(x, z);
    part(solid, 0x8a8478, x, y - 3, z, 18, 4, 18);
    for (let k = 0; k < 5; k++) {
      const w = 9 - k * .9, base = y + 1 + k * 5;
      part(solid, 0xb83a26, x, base, z, w, 3.6, w);
      part(glow, 0xffc877, x, base + 1, z + w / 2 + .03, w * .4, 1.6, .05);
      part(roof, 0x2f3238, x, base + 3.4, z, w * 1.9, 2, w * 1.9, 0, pyramid);
    }
    part(solid, 0xd9b64a, x, y + 26, z, .5, 8, .5, 0, cyl);
    addSolid({x, z, r: 9.5});
  }
  { // shrine hall
    const x = -200, z = -385, y = height(x, z);
    part(solid, 0x8a8478, x, y - 3, z, 20, 4, 14);
    part(solid, 0xece3d0, x, y + 1, z, 14, 5, 9);
    for (let k = -2; k <= 2; k++) part(solid, 0xc0392b, x + k * 3.4, y + 1, z + 5, .5, 5, .5, 0, cyl);
    part(roof, 0x35503f, x, y + 6, z, 22, 5, 16, 0, pyramid);
    addSolid({x, z, hx: 10, hz: 7});
  }
  const lantern = (x, z) => {
    if (roadDist(x, z) < 7.5) return;
    const y = height(x, z);
    part(solid, 0x8c8a85, x, y, z, .5, 1.3, .5, 0, cyl);
    part(glow, 0xffb65c, x, y + 1.3, z, .7, .6, .7);
    part(roof, 0x6f6d69, x, y + 1.9, z, 1.4, .6, 1.4, 0, pyramid);
    addSolid({x, z, r: .5});
  };
  for (const name of ['shrine', 'lake']) roadPaths.find(r => r.name === name).pts.forEach((p, i) => {
    if (i % 7 === 3) for (const s of [-1, 1]) lantern(p.x + p.tz * s * 9, p.z - p.tx * s * 9);
  });

  /* countryside: paddies, farmhouses, power lines */
  const paddyMat = new THREE.MeshStandardMaterial({roughness: .35, metalness: .15});
  const paddyGeo = new THREE.PlaneGeometry(36, 28).rotateX(-Math.PI / 2);
  for (const [x, z] of PADDIES) {
    const m = new THREE.Mesh(paddyGeo, paddyMat), y = height(x, z);
    m.position.set(x, y + .15, z); m.receiveShadow = true; scene.add(m);
    for (const s of [-1, 1]) {
      part(solid, 0x7a6a4c, x, y - .2, z + s * 14.3, 37, .7, .8);
      part(solid, 0x7a6a4c, x + s * 18.3, y - .2, z, .8, .7, 29);
    }
  }
  const nearPaddy = (x, z, mx, mz) => PADDIES.some(p => Math.abs(p[0] - x) < mx && Math.abs(p[1] - z) < mz);
  function house(x, z, ry) {
    if (roadDist(x, z) < 15 || inCity(x, z, 20) || inYard(x, z, 20) || height(x, z) < 3 || nearPaddy(x, z, 26, 22) || collide(x, z, 6)) return;
    const y = height(x, z);
    part(solid, pick([0xe9e0cc, 0x8a6a4a, 0xd8cdb4]), x, y - 1, z, 10, 5, 7, ry);
    part(solid, 0x4a3426, x, y + 3.6, z, 10.3, .4, 7.3, ry);
    part(roof, pick([0x36414f, 0x5a3a32, 0x2f3238]), x, y + 4, z, 13, 3.6, 10, ry, pyramid);
    for (const s of [-2.5, 2.5]) part(glow, 0xffd58a, x + Math.cos(ry) * s + Math.sin(ry) * 3.52, y + 1.2, z - Math.sin(ry) * s + Math.cos(ry) * 3.52, 2, 1.6, .1, ry);
    addSolid({x, z, r: 5});
  }
  for (const r of roadPaths) if (['avenue', 'south', 'west', 'lake', 'east'].includes(r.name))
    r.pts.forEach((p, i) => {
      if (i % 9 !== 4 || rnd() < .3) return;
      const s = rnd() < .5 ? -1 : 1, d = 21 + rnd() * 8;
      house(p.x + p.tz * s * d, p.z - p.tx * s * d, Math.atan2(-p.tz * s, p.tx * s));
    });
  const wires = [];
  for (const r of roadPaths) if (['avenue', 'south', 'east', 'north'].includes(r.name)) {
    let prev = null;
    r.pts.forEach((p, i) => {
      if (i % 9) return;
      const x = p.x - p.tz * 9, z = p.z + p.tx * 9;
      if (roadDist(x, z) < 7.5 || inCity(x, z) || inYard(x, z, 3)) { prev = null; return; }
      const y = height(x, z);
      part(solid, 0x6b625a, x, y, z, .35, 10, .35, 0, cyl);
      part(solid, 0x4a423a, x, y + 9.2, z, 2.2, .18, .18, Math.atan2(p.tx, p.tz));
      addSolid({x, z, r: .3});
      if (prev) for (const s of [-.9, .9]) wires.push(prev.x - p.tz * s, prev.y + 9.4, prev.z + p.tx * s, x - p.tz * s, y + 9.4, z + p.tx * s);
      prev = {x, y, z};
    });
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({color: 0x222222})));

  /* guard rails on the mountain pass and coast */
  for (const r of roadPaths) if (r.name === 'touge' || r.name === 'ring') {
    for (const s of [-1, 1]) {
      let prev = null;
      r.pts.forEach(p => {
        const x = p.x + p.tz * s * 8.2, z = p.z - p.tx * s * 8.2, y = height(x, z);
        const wanted = r.name === 'touge' ? y > 14 : z > 920;
        if (!wanted || roadDist(x, z) < 7.6) { prev = null; return; }
        part(solid, 0xb8bcc2, x, y - .3, z, .18, 1.2, .18);
        if (prev) {
          const dx = x - prev.x, dz = z - prev.z, len = Math.hypot(dx, dz);
          solid.add(box, 0xe4e7ea, (x + prev.x) / 2, (y + prev.y) / 2 + .7, (z + prev.z) / 2, Math.atan2(-dz, dx), Math.hypot(len, y - prev.y), .3, .08, Math.atan2(y - prev.y, len));
          addSolid({x: (x + prev.x) / 2, z: (z + prev.z) / 2, r: .5});
        }
        addSolid({x, z, r: .5});
        prev = {x, y, z};
      });
    }
  }

  /* bullet train */
  const RAIL_X = 850, RAIL_Y = 24;
  for (let z = -640; z <= 760; z += 20) {
    part(solid, 0x9a9da3, RAIL_X, RAIL_Y - 1.4, z, 7, 1.4, 20.2);
    if (roadDist(RAIL_X, z) > 11) {
      part(solid, 0x86898f, RAIL_X, height(RAIL_X, z) - 3, z, 2.4, RAIL_Y - height(RAIL_X, z) + 2, 2.4, 0, cyl);
      addSolid({x: RAIL_X, z, r: 1.4});
    }
  }
  const train = new THREE.Group();
  const carMat = new THREE.MeshStandardMaterial({color: 0xf4f6f8, roughness: .3, metalness: .3});
  const stripeMat = new THREE.MeshBasicMaterial({color: 0x1f5fd0});
  for (let i = 0; i < 8; i++) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 19), carMat);
    body.position.set(0, 1.9, -i * 20);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.45, .7, 19), stripeMat);
    stripe.position.copy(body.position);
    train.add(body, stripe);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.3, 9, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2), carMat);
  nose.position.set(0, 1.7, 14); train.add(nose);
  train.position.set(RAIL_X, RAIL_Y, 0); scene.add(train);

  /* trees */
  const trunkColor = 0x5a3d2b;
  function treeGeometry(kind) {
    const trunk = new Batch(), leaves = new Batch();
    if (kind === 'bamboo') {
      for (const [x, z, h] of [[0,0,11],[1.2,.6,9],[-.9,1,10]]) {
        trunk.add(new THREE.CylinderGeometry(.13, .17, h, 5, 1, true), 0x93a85a, x, h / 2, z);
        for (let k = 0; k < 3; k++) leaves.add(new THREE.IcosahedronGeometry(.8, 0), 0xffffff, x + (k - 1) * .3, h - k * 1.3, z, k, 1, 1.5, 1);
      }
    } else if (kind === 'pine') {
      trunk.add(new THREE.CylinderGeometry(.25, .4, 3, 6, 1, true), trunkColor, 0, 1.5, 0);
      for (const [y, r] of [[3.4, 2.8], [5.4, 2.2], [7.3, 1.5]]) leaves.add(new THREE.ConeGeometry(r, 3.2, 7, 1), 0xffffff, 0, y, 0);
    } else {
      trunk.add(new THREE.CylinderGeometry(.22, .42, 3.6, 6, 1, true), trunkColor, 0, 1.8, 0);
      for (const s of [-1, 1]) trunk.add(new THREE.CylinderGeometry(.1, .18, 2.4, 5, 1, true), trunkColor, s * .7, 3.9, 0, 0, 1, 1, 1, -s * .7);
      for (const [x, y, z, r] of [[0,5.6,0,2.3],[-1.9,4.6,.3,1.6],[1.9,4.8,-.2,1.7],[.3,4.7,1.7,1.5],[-.2,4.8,-1.7,1.5]])
        leaves.add(new THREE.IcosahedronGeometry(r, 0), 0xffffff, x, y, z, x + z, 1, .75, 1);
    }
    return [trunk.geometry(), leaves.geometry()];
  }
  const geos = {blossom: treeGeometry('round'), pine: treeGeometry('pine'), bamboo: treeGeometry('bamboo')};
  geos.leaf = geos.blossom;
  const trees = new Map();
  function tree(kind, x, z, s, clearance = 9.5) {
    if (roadDist(x, z) < clearance || inYard(x, z, 6) || inCity(x, z, 4)) return;
    const y = height(x, z);
    if (y < 2.6 || nearPaddy(x, z, 22, 18) || FLAT.slice(0, 2).some(f => Math.hypot(f[0] - x, f[1] - z) < f[2])) return;
    if (Math.abs(x - 850) < 6 && z > -650 && z < 770) return;
    if (collide(x, z, 1.5)) return;
    const key = `${Math.floor(x / 320)},${Math.floor(z / 320)},${kind}`;
    if (!trees.has(key)) trees.set(key, []);
    trees.get(key).push({x, y, z, s, a: rnd() * 6.283, c: rnd()});
    addSolid({x, z, r: kind === 'bamboo' ? .8 : .5});
  }
  for (const name of ['avenue', 'lake']) roadPaths.find(r => r.name === name).pts.forEach((p, i) => {
    if (i % 3 === 0) for (const s of [-1, 1]) tree('blossom', p.x + p.tz * s * 10.5, p.z - p.tx * s * 10.5, .9 + rnd() * .3);
  });
  for (let i = 0; i < 1500; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 150;
    tree('bamboo', 390 + Math.cos(a) * r, -560 + Math.sin(a) * r, .8 + rnd() * .5, 8);
  }
  for (let i = 0; i < 9000; i++) {
    const x = (rnd() - .5) * 2600, z = (rnd() - .5) * 2500;
    const mountain = Math.hypot(x + 600, z + 550) < 430;
    if (!mountain && noise(x / 130 + 9, z / 130) < .5) continue;
    if (Math.hypot(x - 390, z + 560) < 155) continue;
    const roll = rnd();
    tree(mountain ? (roll < .6 ? 'pine' : roll < .85 ? 'blossom' : 'leaf') : (roll < .35 ? 'pine' : roll < .55 ? 'blossom' : 'leaf'), x, z, .75 + rnd() * .7);
  }
  const trunkMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const leafMat = new THREE.MeshLambertMaterial({flatShading: true});
  const forest = [], dummy = new THREE.Object3D();
  for (const [key, list] of trees) {
    const kind = key.split(',')[2];
    const meshes = geos[kind].map((g, i) => new THREE.InstancedMesh(g, i ? leafMat : trunkMat, list.length));
    list.forEach((t, i) => {
      dummy.position.set(t.x, t.y - .2, t.z); dummy.rotation.y = t.a; dummy.scale.setScalar(t.s); dummy.updateMatrix();
      meshes.forEach(m => m.setMatrixAt(i, dummy.matrix));
    });
    meshes.forEach(m => { m.computeBoundingSphere(); scene.add(m); });
    const ball = meshes[0].boundingSphere;
    forest.push({kind, list, meshes, x: ball.center.x, z: ball.center.z, r: ball.radius});
  }

  /* distant mountains, including a snow-capped volcano */
  const peakMat = new THREE.MeshBasicMaterial({vertexColors: true, fog: false});
  const peaks = [];
  function peak(x, z, radius, tall, snowline, base) {
    const profile = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      profile.push(new THREE.Vector2(radius * (1 - t) ** 1.55 + radius * .06, t * tall));
    }
    profile.push(new THREE.Vector2(0, tall * .985));
    const g = new THREE.LatheGeometry(profile, 56), p = g.attributes.position;
    const heights = new Float32Array(p.count), angles = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { heights[i] = p.getY(i) / tall; angles[i] = Math.atan2(p.getX(i), p.getZ(i)); }
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 3), 3));
    const m = new THREE.Mesh(g, peakMat);
    m.position.set(x, -20, z); scene.add(m);
    peaks.push({m, heights, angles, snowline, base: new THREE.Color(base)});
  }
  peak(250, -3100, 1700, 900, .66, 0x46557a);
  for (const [a, r, t] of [[.2, 700, 260], [.9, 500, 190], [1.9, 800, 230], [3.4, 600, 170], [4.3, 750, 280], [5.6, 550, 210]])
    peak(Math.cos(a) * 2900, Math.sin(a) * 2900, r, t, 1.1, 0x4f6b63);
  function paintPeaks(season, haze, amount) {
    const snow = new THREE.Color(0xf5f8ff), tmp = new THREE.Color();
    for (const {m, heights, angles, snowline, base} of peaks) {
      const c = m.geometry.attributes.color, n = m.geometry.attributes.normal;
      const line = snowline - (season === 'winter' ? .45 : season === 'summer' ? -.08 : 0);
      for (let i = 0; i < c.count; i++) {
        const ragged = Math.sin(angles[i] * 11) * .035 + Math.sin(angles[i] * 27) * .02;
        tmp.copy(base).lerp(snow, smooth(line - .015, line + .015, heights[i] + ragged));
        tmp.multiplyScalar(.8 + .3 * Math.max(0, n.getX(i) * .8 + n.getZ(i) * .4));
        tmp.lerp(haze, amount + (1 - heights[i]) * .3);
        c.setXYZ(i, tmp.r, tmp.g, tmp.b);
      }
      c.needsUpdate = true;
    }
  }

  /* static meshes */
  const addBatch = (batch, mat, shadows = true) => {
    const m = new THREE.Mesh(batch.geometry(), mat);
    m.castShadow = shadows; m.receiveShadow = shadows; scene.add(m); return m;
  };
  const windowTex = lit => canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#cfd3da'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const on = hash(i * 3 + 1, j * 7 + 2);
      g.fillStyle = lit ? (on > .5 ? (on > .8 ? '#bfe4ff' : '#ffd590') : '#05060a') : (on > .5 ? '#3d5872' : '#2b3c52');
      g.fillRect(i * 32 + 5, j * 32 + 7, 22, 19);
    }
  });
  const windowMat = new THREE.MeshStandardMaterial({vertexColors: true, map: windowTex(false), emissive: 0xffffff, emissiveMap: windowTex(true), emissiveIntensity: 0, roughness: .45, metalness: .25});
  const solidMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const roofMat = new THREE.MeshLambertMaterial({vertexColors: true});
  const glowMat = new THREE.MeshBasicMaterial({vertexColors: true});
  addBatch(solid, solidMat);
  addBatch(roof, roofMat);
  addBatch(windows, windowMat);
  addBatch(glow, glowMat, false);
  const asphaltTex = canvasTexture(128, 128, (g, w, h) => speckle(g, w, h, 62, 26, 900));
  addBatch(asphalt, new THREE.MeshStandardMaterial({map: asphaltTex, roughness: .85, polygonOffset: true, polygonOffsetFactor: -3}), false).receiveShadow = true;

  const tmp = new THREE.Color();
  return {
    setSeason(key) {
      const s = SEASONS[key], winter = key === 'winter';
      paintTerrain(s);
      for (const f of forest) {
        const palette = s[f.kind];
        f.list.forEach((t, i) => f.meshes[1].setColorAt(i, tmp.set(palette[t.c * palette.length | 0])));
        f.meshes[1].instanceColor.needsUpdate = true;
      }
      paddyMat.color.set(s.paddy);
      water.material.color.set(winter ? 0x41657d : 0x2a6f8f);
      roofMat.vertexColors = !winter; roofMat.color.set(winter ? 0xe6ecf2 : 0xffffff); roofMat.needsUpdate = true;
      roadMat.color.set(winter ? 0xc6d0da : 0xffffff);
    },
    setLight(night, season, haze, amount) {
      windowMat.emissiveIntensity = night * 1.1;
      glowMat.color.setScalar(.45 + night * .75);
      signMats.forEach(m => m.color.setScalar(.6 + night * .5));
      stripeMat.color.set(night > .5 ? 0x7fb4ff : 0x1f5fd0);
      paintPeaks(season, haze, amount);
    },
    update(dt, x, z, drawDist, car) {
      train.position.z += 55 * dt;
      if (train.position.z > 900) train.position.z = -620;
      train.visible = train.position.z < 780;
      for (const f of forest) {
        const d = Math.hypot(f.x - x, f.z - z) - f.r;
        for (const m of f.meshes) { m.visible = d < drawDist; m.castShadow = d < 70; }
      }
      for (const c of cones) {
        const p = c.m.position;
        if (!c.live) {
          if (Math.hypot(p.x - car.x, p.z - car.z) < 1.7) {
            c.live = true; c.t = 0; c.vx = car.vx * 1.1 + (p.x - car.x) * 4; c.vz = car.vz * 1.1 + (p.z - car.z) * 4; c.vy = 5;
          }
          continue;
        }
        // Knocked cones tumble, then return to their spot.
        c.t += dt; c.vy -= 20 * dt;
        p.x += c.vx * dt; p.y += c.vy * dt; p.z += c.vz * dt;
        const floor = height(p.x, p.z) + .2;
        if (p.y < floor) { p.y = floor; c.vy *= -.3; c.vx *= .9; c.vz *= .9; c.m.rotation.z = Math.PI / 2; }
        else c.m.rotation.x += dt * 9;
        if (c.t > 8 && Math.hypot(c.home.x - car.x, c.home.z - car.z) > 6) { c.live = false; p.copy(c.home); c.m.rotation.set(0, 0, 0); }
      }
    },
  };
}
