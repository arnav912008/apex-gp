// Surfaces. Each one is generated in code so the game works anywhere, then swapped for a CC0
// Poly Haven scan if the phone can download it.
import * as THREE from '../vendor/three.module.min.js';

const SCANS = 'https://dl.polyhaven.org/file/ph-assets/';
const SIZE = 512;

// Tileable value noise.
function field(cells, seed) {
  const v = new Float32Array(cells * cells);
  for (let i = 0; i < v.length; i++) { const s = Math.sin((i + 1) * 127.1 + seed * 311.7) * 43758.5453; v[i] = s - Math.floor(s); }
  return (x, y) => {
    const fx = x * cells, fy = y * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy, u = tx * tx * (3 - 2 * tx), w = ty * ty * (3 - 2 * ty);
    const at = (a, b) => v[((b % cells + cells) % cells) * cells + (a % cells + cells) % cells];
    return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w;
  };
}
function texture(canvas, srgb) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// A colour map and a matching normal map made from one height function.
function surface(shade, bump) {
  const map = canvas(SIZE), normal = canvas(SIZE);
  const g = map.getContext('2d'), n = normal.getContext('2d');
  const colour = g.createImageData(SIZE, SIZE), normals = n.createImageData(SIZE, SIZE);
  const height = new Float32Array(SIZE * SIZE);
  let sum = 0;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, [h, c] = shade(x / SIZE, y / SIZE);
    height[i] = h;
    const v = Math.max(0, Math.min(255, c * 255));
    colour.data.set([v, v, v, 255], i * 4);
    const l = v / 255; sum += l <= .04045 ? l / 12.92 : ((l + .055) / 1.055) ** 2.4;
  }
  const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + (x + SIZE) % SIZE];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * bump, dy = (at(x, y + 1) - at(x, y - 1)) * bump, l = Math.hypot(dx, dy, 1);
    normals.data.set([128 + dx / l * 127, 128 + dy / l * 127, 128 + 127 / l, 255], (y * SIZE + x) * 4);
  }
  g.putImageData(colour, 0, 0); n.putImageData(normals, 0, 0);
  // avg lets shaders use any texture as brightness detail around 1.
  return {map: {value: texture(map, true)}, normal: {value: texture(normal, false)}, avg: {value: sum / (SIZE * SIZE)}};
}

export function makeSurfaces() {
  const a = field(8, 1), b = field(32, 2), c = field(128, 3), d = field(256, 4);
  const ridge = (f, x, y) => 1 - Math.abs(f(x, y) * 2 - 1);
  return {
    asphalt: surface((x, y) => {
      const stone = d(x, y), grit = c(x, y), crack = Math.pow(ridge(a, x + b(x, y) * .06, y), 40);
      return [stone * .7 + grit * .3 - crack, .45 + (stone - .5) * .55 + (b(x, y) - .5) * .12 - crack * .3];
    }, 2.2),
    ground: surface((x, y) => {
      const clump = b(x, y), blade = c(x * 1, y), fine = d(x, y);
      return [clump * .5 + blade * .35 + fine * .25, .55 + (clump - .5) * .35 + (blade - .5) * .35 + (fine - .5) * .3 + (a(x, y) - .5) * .2];
    }, 4),
    ripples: surface((x, y) => [b(x, y) * .7 + c(x, y) * .3, .5], 2.5),
    rock: surface((x, y) => {
      const big = ridge(a, x + b(x, y) * .08, y), mid = ridge(b, x, y + c(x, y) * .03);
      return [big * 1.6 + mid * .6 + c(x, y) * .25, .38 + big * .22 + mid * .18 + (d(x, y) - .5) * .3];
    }, 3),
  };
}

// Swap a generated surface for a scan. A failed download leaves the generated one.
function scan(target, slug) {
  const loader = new THREE.TextureLoader();
  const url = m => `${SCANS}Textures/jpg/1k/${slug}/${slug}_${m}_1k.jpg`;
  Promise.all([loader.loadAsync(url('diff')), loader.loadAsync(url('nor_gl'))]).then(([map, normal]) => {
    map.colorSpace = THREE.SRGBColorSpace;
    for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    const c = canvas(16), g = c.getContext('2d');
    g.drawImage(map.image, 0, 0, 16, 16);
    const px = g.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    const linear = v => Math.pow(v / 255, 2.2);
    for (let i = 0; i < px.length; i += 4) sum += linear(px[i]) * .2126 + linear(px[i + 1]) * .7152 + linear(px[i + 2]) * .0722;
    target.map.value = map; target.normal.value = normal; target.avg.value = Math.max(.02, sum / 256);
  }).catch(() => {});
}
export function loadScans(s) {
  scan(s.asphalt, 'asphalt_02');
  scan(s.ground, 'withered_grass');
  scan(s.rock, 'rock_face_03');
}

const SKIES = {day: 'kloofendal_48d_partly_cloudy_puresky', sunset: 'belfast_sunset_puresky', night: 'kloppenheim_02_puresky', overcast: 'kloofendal_overcast_puresky'};
const skies = new Map();
// A photographed sky plus what the lighting needs to match it: sun direction, brightness, horizon colour.
export function loadSky(key, loader) {
  if (!skies.has(key)) skies.set(key, loader.loadAsync(`${SCANS}HDRIs/hdr/1k/${SKIES[key]}_1k.hdr`).then(t => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    const {data, width: w, height: h} = t.image, half = t.type === THREE.HalfFloatType;
    const v = i => half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i];
    let best = -1, bx = 0, by = 0, sum = 0, n = 0;
    const horizon = new THREE.Color(0, 0, 0);
    let m = 0;
    for (let y = 0; y < h * .55; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, l = v(i) + v(i + 1) + v(i + 2);
      sum += Math.min(l / 3, 4); n++;
      if (l > best) { best = l; bx = x; by = y; }
      if (y > h * .47 && y < h * .5) { horizon.r += Math.min(v(i), 4); horizon.g += Math.min(v(i + 1), 4); horizon.b += Math.min(v(i + 2), 4); m++; }
    }
    const phi = (bx / w - .5) * Math.PI * 2, el = Math.max(.15, (.5 - by / h) * Math.PI);
    const scale = .45 / Math.max(.02, sum / n);
    return {
      texture: t, scale, horizon: horizon.multiplyScalar(scale / Math.max(1, m)),
      dir: new THREE.Vector3(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el)),
    };
  }).catch(() => null));
  return skies.get(key);
}

// A spray of leaves on a transparent card, near white so each tree can be tinted.
export function leafTexture(shape, count, size, seed = 1) {
  const c = canvas(256), g = c.getContext('2d');
  let s = seed * 977;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (128 - size);
    const v = 150 + rnd() * 105 | 0;
    g.save();
    g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(rnd() * 6.283);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    if (shape === 'petal') for (let p = 0; p < 5; p++) {
      const q = p * 1.2566;
      g.ellipse(Math.cos(q) * size * .45, Math.sin(q) * size * .45, size * .45, size * .32, q, 0, 6.283);
    } else if (shape === 'needle') g.ellipse(0, 0, size, size * .14, 0, 0, 6.283);
    else if (shape === 'blade') g.ellipse(0, 0, size, size * .18, 0, 0, 6.283);
    else { g.moveTo(-size, 0); g.quadraticCurveTo(0, -size * .7, size, 0); g.quadraticCurveTo(0, size * .7, -size, 0); }
    g.fill();
    g.restore();
  }
  return texture(c, true);
}

export function barkTexture() {
  const a = field(64, 7), b = field(8, 8);
  const c = canvas(128, 256), g = c.getContext('2d'), img = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
    const v = 120 + (a(x / 128, y / 1024) - .5) * 170 + (b(x / 128, y / 256) - .5) * 60;
    img.data.set([v, v, v, 255], (y * 128 + x) * 4);
  }
  g.putImageData(img, 0, 0);
  return texture(c, true);
}

// Office and apartment fronts: four windows by four floors per 16 m.
export function facadeTextures(random) {
  const map = canvas(512), lit = canvas(512), g = map.getContext('2d'), l = lit.getContext('2d');
  g.fillStyle = '#c9c7c2'; g.fillRect(0, 0, 512, 512);
  l.fillStyle = '#000'; l.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    g.fillStyle = `rgba(${random() < .5 ? '40,36,30' : '255,255,250'},.07)`;
    g.fillRect(random() * 512, random() * 512, 3, 3 + random() * 8);
  }
  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    g.fillStyle = '#a7a49d'; g.fillRect(0, y + 116, 512, 12);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y + 128 - 4, 512, 4);
    for (let col = 0; col < 4; col++) {
      const x = col * 128 + 16;
      g.fillStyle = '#55565a'; g.fillRect(x - 5, y + 19, 106, 82);
      const glass = g.createLinearGradient(0, y + 24, 0, y + 96);
      glass.addColorStop(0, '#5d7488'); glass.addColorStop(1, '#1d2730');
      g.fillStyle = glass; g.fillRect(x, y + 24, 96, 72);
      const blind = random();
      if (blind > .55) { g.fillStyle = 'rgba(214,205,188,.75)'; g.fillRect(x, y + 24, 96, 14 + random() * 40); }
      g.fillStyle = '#6b6d72'; g.fillRect(x + 46, y + 24, 4, 72);
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x, y + 24, 96, 5);
      g.fillStyle = '#e4e1da'; g.fillRect(x - 8, y + 101, 112, 6);
      const streak = g.createLinearGradient(0, y + 107, 0, y + 128);
      streak.addColorStop(0, 'rgba(50,40,30,.3)'); streak.addColorStop(1, 'rgba(50,40,30,0)');
      g.fillStyle = streak; g.fillRect(x - 6, y + 107, 20 + random() * 60, 21);
      if (random() > .82) { g.fillStyle = '#b9bcb8'; g.fillRect(x + 60, y + 82, 34, 24); g.fillStyle = '#5a5e5e'; g.fillRect(x + 65, y + 87, 16, 14); }
      if (random() > .7) {
        l.fillStyle = ['#ffd590', '#ffc06a', '#fff0cf', '#bfe4ff', '#e8f6ff'][random() * 5 | 0];
        l.fillRect(x, y + 24, 96, 72);
        l.fillStyle = 'rgba(0,0,0,.5)'; l.fillRect(x + 46, y + 24, 4, 72);
        if (blind > .55) l.fillRect(x, y + 24, 96, 30);
      }
    }
  }
  return {map: texture(map, true), lit: texture(lit, true)};
}

/* ---------- materials ---------- */
const VERT = `#include <common>
varying vec3 vWp;
varying vec3 vWn;`;
const VERT_POS = `#include <project_vertex>
{ vec4 wp = modelMatrix * vec4(transformed, 1.0); vWp = wp.xyz; vWn = normalize(mat3(modelMatrix) * objectNormal); }`;
const NOISE = `
float hh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + 1.), f.x), f.y); }`;
// World-space normal detail for surfaces that are close to flat.
const bend = (tex, scale, strength) => `
{ vec3 d = texture2D(${tex}, vWp.xz * ${scale}).xyz * 2.0 - 1.0;
  normal = normalize(normal + (viewMatrix * vec4(d.x * ${strength}, 0.0, -d.y * ${strength}, 0.0)).xyz); }`;

export function terrainMaterial(s) {
  const m = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .96});
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {tG: s.ground.map, tGn: s.ground.normal, uG: s.ground.avg, tR: s.rock.map, uR: s.rock.avg});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <project_vertex>', VERT_POS);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `${VERT}
      uniform sampler2D tG, tGn, tR; uniform float uG, uR;${NOISE}
      float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { float near = lum(texture2D(tG, vWp.xz * .42).rgb) / uG;
        float wide = lum(texture2D(tG, mat2(.8, -.6, .6, .8) * vWp.xz * .061).rgb) / uG;
        float ground = mix(1.0, near, .7) * mix(1.0, wide, .45);
        float steep = smoothstep(.93, .78, normalize(vWn).y);
        vec3 w = abs(normalize(vWn)); w /= w.x + w.y + w.z;
        float stone = lum(texture2D(tR, vWp.zy * .11).rgb * w.x + texture2D(tR, vWp.xz * .11).rgb * w.y + texture2D(tR, vWp.xy * .11).rgb * w.z) / uR;
        diffuseColor.rgb *= mix(ground, stone, steep) * mix(.8, 1.18, vn(vWp.xz * .027) * .65 + vn(vWp.xz * .19) * .35); }`)
      .replace('#include <normal_fragment_maps>', bend('tGn', '.42', '.55'));
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}

// lines: paint the markings of a two-lane road, using the ribbon's u (across) and v (along, per 12 m).
export function roadMaterial(s, lines) {
  const m = new THREE.MeshStandardMaterial({color: 0x58585a, roughness: .88, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: lines ? -2 : -3});
  const wet = {value: 0}, snow = {value: 0};
  m.userData = {wet, snow};
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {tA: s.asphalt.map, tAn: s.asphalt.normal, uA: s.asphalt.avg, uWet: wet, uSnow: snow});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT + '\nvarying vec2 vRoad;')
      .replace('#include <project_vertex>', VERT_POS + '\nvRoad = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `${VERT}
      varying vec2 vRoad; uniform sampler2D tA, tAn; uniform float uA, uWet, uSnow; float gLane, gPaint, gPool;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 grain = texture2D(tA, vWp.xz * .33).rgb;
        float g = dot(grain, vec3(.2126, .7152, .0722)) / uA;
        diffuseColor.rgb *= mix(1.0, g, .85) * mix(.82, 1.16, vn(vWp.xz * .09) * .6 + vn(vWp.xz * .7) * .4);
        diffuseColor.rgb *= 1.0 - .2 * smoothstep(.72, .74, vn(vWp.xz * .05 + 31.0));
        gLane = 0.0; gPaint = 0.0;
        ${lines ? `float u = vRoad.x, x = abs(u - .5);
        gLane = exp(-pow((x - .14) / .045, 2.0)) + exp(-pow((x - .36) / .045, 2.0));
        diffuseColor.rgb *= 1.0 - .2 * min(gLane, 1.0);
        float edge = smoothstep(.006, .0, abs(x - .452) - .009);
        float dash = smoothstep(.006, .0, x - .01) * step(fract(vRoad.y), .55);
        float wear = smoothstep(.22, .62, vn(vWp.xz * 5.0) * .5 + vn(vWp.xz * .8) * .5);
        gPaint = max(edge, dash) * (.35 + .65 * wear);
        diffuseColor.rgb = mix(diffuseColor.rgb, edge > dash ? vec3(.5, .49, .44) : vec3(.62, .36, .04), gPaint);
        float dirt = smoothstep(.43, .5, x + (vn(vWp.xz * 1.7) - .5) * .06);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .105, .075) * g, dirt * .75);` : ''}
        gPool = uWet * smoothstep(.5, .72, vn(vWp.xz * .12) * .7 + vn(vWp.xz * .55) * .3 + gLane * .08);
        diffuseColor.rgb *= 1.0 - .45 * uWet - .25 * gPool;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .6, .68) * g, uSnow * (.45 + .45 * smoothstep(.35, .7, vn(vWp.xz * .4))) * (1.0 - min(gLane, 1.0) * .85)); }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness - .14 * min(gLane, 1.0) - .25 * gPaint - .48 * uWet;
        roughnessFactor = mix(clamp(roughnessFactor, .1, 1.0), .03, gPool);`)
      .replace('#include <normal_fragment_maps>', bend('tAn', '.33', '(.6 * (1.0 - gPool))'));
  };
  m.customProgramCacheKey = () => 'road' + lines;
  return m;
}

// Rain streaks and grime on buildings, walls and roofs.
export function weathered(material) {
  material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <project_vertex>', VERT_POS);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', VERT + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = vec2(vWp.x + vWp.z, vWp.y);
        float grime = vn(p * vec2(.9, .12)) * .6 + vn(p * 2.3) * .4;
        diffuseColor.rgb *= .78 + .4 * grime; }`);
  };
  material.customProgramCacheKey = () => 'weathered';
  return material;
}
