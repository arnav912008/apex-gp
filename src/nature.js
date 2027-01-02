// Vegetation: trees with leaf-card crowns, and wind-blown grass around the car.
import * as THREE from '../vendor/three.module.min.js';
import {leafTexture, barkTexture} from './textures.js';

export const wind = {value: 0};

let seed = 4321;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function geometry(pos, nor, uv, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
// Crossed cards in clumps. Normals point out of each clump so the crown shades as a volume.
// Returns a detailed crown and a cheaper one (fewer, bigger cards) for distant trees.
const crowns = (clumps, cards, size) => ({near: crown(clumps, cards, size), far: crown(clumps, Math.max(2, cards / 3.5 | 0), size * 1.7)});
function crown(clumps, cards, size) {
  const pos = [], nor = [], uv = [], col = [];
  const p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (const [cx, cy, cz, r, flat = .8, droop = 0] of clumps) for (let i = 0; i < cards; i++) {
    const theta = rnd() * 6.283, y = rnd() * 2 - 1, q = Math.sqrt(1 - y * y), d = .55 + rnd() * .45;
    n.set(Math.cos(theta) * q, y, Math.sin(theta) * q);
    p.set(cx + n.x * r * d, cy + n.y * r * d * flat, cz + n.z * r * d);
    a.set(rnd() - .5, (rnd() - .5) * (droop ? .3 : 1), rnd() - .5).normalize();
    b.set(rnd() - .5, droop ? -.5 : rnd() - .5, rnd() - .5).cross(a).normalize();
    const s = size * (.75 + rnd() * .5), shade = .62 + .38 * (n.y * .5 + .5) * d;
    const out = n.clone().setY(n.y * .6 + .45).normalize();
    for (const [u, v] of CORNERS) {
      pos.push(p.x + (a.x * u + b.x * v) * s, p.y + (a.y * u + b.y * v) * s - (droop && u * u > 0 ? droop * Math.abs(u) * .2 : 0), p.z + (a.z * u + b.z * v) * s);
      nor.push(out.x, out.y, out.z);
      uv.push((u + 1) / 2, (v + 1) / 2);
      col.push(shade, shade, shade);
    }
  }
  return geometry(pos, nor, uv, col);
}
function limbs(list, colour) {
  const pos = [], nor = [], uv = [], col = [], c = new THREE.Color(colour), up = new THREE.Vector3(0, 1, 0);
  for (const [from, to, r0, r1, sides = 7] of list) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), dir = b.clone().sub(a), len = dir.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true).toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    for (const v of g.attributes.position.array) pos.push(v);
    for (const v of g.attributes.normal.array) nor.push(v);
    for (let i = 0; i < g.attributes.uv.count; i++) { uv.push(g.attributes.uv.getX(i) * 2, g.attributes.uv.getY(i) * len / 3); col.push(c.r, c.g, c.b); }
  }
  return geometry(pos, nor, uv, col);
}

function broadleaf() {
  const wood = [[[0, -.3, 0], [.15, 2.2, .05], .5, .3, 9], [[.15, 2.2, .05], [-.1, 3.8, -.1], .3, .2, 8]];
  const clumps = [[0, 6, 0, 1.6]];
  for (const [x, y, z] of [[-2.1, 4.9, .4], [2.2, 5.1, -.3], [.4, 4.9, 2], [-.4, 5, -2.1], [-1.1, 6, 1], [1.2, 6.1, -.9]]) {
    wood.push([[0, 2.4 + rnd() * 1.4, 0], [x * .75, y - .4, z * .75], .16, .05, 5]);
    clumps.push([x, y, z, 1.35, .7]);
  }
  return {trunk: limbs(wood, 0x8a6a52), ...crowns(clumps, 30, .62)};
}
function pine() {
  const wood = [[[0, -.3, 0], [0, 8.4, 0], .38, .06, 8]], clumps = [];
  for (let i = 0; i < 8; i++) {
    const y = 2.4 + i * .82, r = 2.5 * (1 - i / 9);
    for (let k = 0; k < 5; k++) {
      const q = k * 1.2566 + i * .7;
      clumps.push([Math.cos(q) * r * .62, y, Math.sin(q) * r * .62, r * .55, .3, .6]);
    }
  }
  clumps.push([0, 9, 0, .6, 1.4]);
  return {trunk: limbs(wood, 0x74584a), ...crowns(clumps, 7, .58)};
}
function bamboo() {
  const wood = [], clumps = [];
  for (const [x, z, h] of [[0, 0, 11], [1.2, .6, 9], [-.9, 1, 10]]) {
    const lean = (rnd() - .5) * .7;
    wood.push([[x, -.3, z], [x + lean, h, z], .13, .08, 5]);
    for (let y = 2; y < h; y += 2.6) wood.push([[x + lean * y / h, y, z], [x + lean * (y + .07) / h, y + .07, z], .15, .15, 4]);
    for (let k = 0; k < 4; k++) clumps.push([x + lean * (1 - k * .14), h - k * 1.3, z, .75, 1.1, .5]);
  }
  return {trunk: limbs(wood, 0xaabb70), ...crowns(clumps, 9, .5)};
}

function sway(material, strength, keepNormal) {
  material.onBeforeCompile = sh => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float k = ${strength} * max(position.y - 2.0, 0.0), q = instanceMatrix[3].x * .37 + instanceMatrix[3].z * .23;
        transformed.x += sin(uWind * 1.6 + q + position.y * .6) * k; transformed.z += cos(uWind * 1.25 + q + position.x) * k * .6; }
      #endif`);
    // Both faces of a leaf use the outward normal, and let some light through.
    if (keepNormal) sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .07;');
  };
  material.customProgramCacheKey = () => 'sway' + strength + keepNormal;
  return material;
}

export function treeKit() {
  const bark = barkTexture();
  bark.repeat.set(1, 1);
  const trunk = sway(new THREE.MeshLambertMaterial({vertexColors: true, map: bark, color: 0xffffff}), '.004', false);
  const leaves = map => sway(new THREE.MeshLambertMaterial({map, vertexColors: true, alphaTest: .42, side: THREE.DoubleSide}), '.012', true);
  const blossomMap = leafTexture('petal', 130, 15, 3), leafMap = leafTexture('leaf', 120, 21, 5);
  const broad = broadleaf();
  const kinds = {
    blossom: {...broad, mat: leaves(blossomMap)},
    leaf: {...broad, mat: leaves(leafMap)},
    pine: {...pine(), mat: leaves(leafTexture('needle', 260, 28, 9))},
    bamboo: {...bamboo(), mat: leaves(leafTexture('blade', 70, 44, 11))},
  };
  return {
    kinds, trunk,
    // Cherry trees carry leaves instead of flowers after spring.
    setSeason(season) {
      const map = season === 'spring' || season === 'winter' ? blossomMap : leafMap;
      kinds.blossom.mat.map = map;
    },
  };
}

// Tufts live in a wrapped grid of cells, so one instanced mesh follows the car.
export function createGrass(scene, allowed, height) {
  const CELL = 9, GRID = 11, PER = 240;
  const pos = [], nor = [], col = [];
  for (let b = 0; b < 7; b++) {
    const a = b / 7 * 6.283 + rnd(), lean = .08 + rnd() * .2, h = .2 + rnd() * .22, w = .014;
    const ox = Math.cos(a) * rnd() * .14, oz = Math.sin(a) * rnd() * .14, sx = -Math.sin(a) * w, sz = Math.cos(a) * w;
    const mid = [ox + Math.cos(a) * lean * .35, h * .62, oz + Math.sin(a) * lean * .35];
    const tip = [ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean];
    const tri = (p, shade) => { p.forEach((v, i) => { pos.push(...v); nor.push(0, 1, 0); col.push(shade[i], shade[i], shade[i]); }); };
    const l = [ox - sx, 0, oz - sz], r = [ox + sx, 0, oz + sz];
    const ml = [mid[0] - sx * .7, mid[1], mid[2] - sz * .7], mr = [mid[0] + sx * .7, mid[1], mid[2] + sz * .7];
    tri([l, r, mr], [.45, .45, 1]); tri([l, mr, ml], [.45, 1, 1]); tri([ml, mr, tip], [1, 1, 1.35]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const centre = {value: new THREE.Vector2()}, reach = {value: 40};
  const material = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {uWind: wind, uCentre: centre, uReach: reach});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uReach; uniform vec2 uCentre;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec2 at = instanceMatrix[3].xz; float k = 1.0 - smoothstep(uReach * .65, uReach, distance(at, uCentre));
        transformed *= k;
        float gust = sin(uWind * 2.1 + at.x * .31 + at.y * .17) + .5 * sin(uWind * 3.7 + at.x * .9);
        transformed.xz += gust * .06 * transformed.y * 2.0; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  const mesh = new THREE.InstancedMesh(g, material, GRID * GRID * PER);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const none = new THREE.Matrix4().makeScale(0, 0, 0), dummy = new THREE.Object3D(), tint = new THREE.Color();
  for (let i = 0; i < mesh.count; i++) { mesh.setMatrixAt(i, none); mesh.setColorAt(i, tint.set(0xffffff)); }
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const slots = new Array(GRID * GRID);
  let palette = [new THREE.Color(0x6f9d45), new THREE.Color(0x86ad4e)], density = 1;

  function fill(slot, cx, cz) {
    let s = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0 || 1;
    const random = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < PER; i++) {
      const id = slot * PER + i, x = (cx + random()) * CELL, z = (cz + random()) * CELL;
      const size = .65 + random() * .8, shade = random();
      if (i >= PER * density || !allowed(x, z)) { mesh.setMatrixAt(id, none); continue; }
      dummy.position.set(x, height(x, z) - .03, z);
      dummy.rotation.y = random() * 6.283;
      dummy.scale.set(size, size * (.7 + random() * .6), size);
      dummy.updateMatrix();
      mesh.setMatrixAt(id, dummy.matrix);
      mesh.setColorAt(id, tint.copy(palette[0]).lerp(palette[1], shade).multiplyScalar(.85 + random() * .35));
    }
    mesh.instanceMatrix.addUpdateRange(slot * PER * 16, PER * 16);
    mesh.instanceColor.addUpdateRange(slot * PER * 3, PER * 3);
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }
  return {
    set(colours, amount) {
      palette = colours.map(c => new THREE.Color(c));
      density = amount;
      mesh.visible = amount > 0;
      slots.fill(undefined);
    },
    update(x, z) {
      if (!mesh.visible) return;
      centre.value.set(x, z);
      reach.value = (GRID - 1) / 2 * CELL;
      const mx = Math.floor(x / CELL), mz = Math.floor(z / CELL), half = (GRID - 1) / 2;
      let budget = 24; // spread the work over a few frames after a jump
      for (let dz = -half; dz <= half && budget; dz++) for (let dx = -half; dx <= half && budget; dx++) {
        const cx = mx + dx, cz = mz + dz, slot = ((cz % GRID + GRID) % GRID) * GRID + (cx % GRID + GRID) % GRID;
        const key = cx + ',' + cz;
        if (slots[slot] === key) continue;
        slots[slot] = key; fill(slot, cx, cz); budget--;
      }
    },
  };
}
