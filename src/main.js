import * as THREE from '../vendor/three.module.min.js';
import {buildWorld, height, roadPaths, nearestRoadPoint, PLACES, SEASONS} from './world.js';
import {createCar, car, place, drive, animateCar, PAINTS} from './car.js';
import {initAudio, suspendAudio, updateSound, burst, chime} from './audio.js';
import {initInput, readInput, releaseAll, enableTilt} from './input.js';
import {createFilm} from './post.js';
import {loadSky} from './textures.js';
import {wind} from './nature.js';
import {HDRLoader} from '../vendor/three.module.min.js';

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('jpdrift.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('jpdrift.' + k, JSON.stringify(v)); } catch (e) {} },
};
const coarse = matchMedia('(pointer:coarse)').matches;
const opt = {
  season: store.get('season', 'spring'), time: store.get('time', 'day'), tilt: store.get('tilt', false),
  autoGas: store.get('autoGas', true), paint: store.get('paint', 0), quality: store.get('quality', 'medium'), sound: store.get('sound', true),
};
const found = new Set(store.get('found', []));
let total = store.get('score', 0), bestCombo = store.get('combo', 0);

/* ---------- renderer and scene ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({canvas: $('gl'), antialias: true, powerPreference: 'high-performance'});
} catch (e) {
  $('note').textContent = 'Sorry, this browser does not support WebGL 2.';
  throw e;
}
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbcd4ea, 150, 1500);
const camera = new THREE.PerspectiveCamera(65, 1, .5, 8000);
const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x5a5040, 1);
const sun = new THREE.DirectionalLight(0xfff2dd, 2);
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 400});
sun.shadow.bias = -.0008; sun.shadow.normalBias = .05;
scene.add(hemi, sun, sun.target);

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {top: {value: new THREE.Color()}, horizon: {value: new THREE.Color()}, sunDir: {value: new THREE.Vector3()},
    sunColor: {value: new THREE.Color()}, night: {value: 0}, time: {value: 0}},
  vertexShader: `varying vec3 dir; void main(){ dir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `
    uniform vec3 top, horizon, sunDir, sunColor; uniform float night, time; varying vec3 dir;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
    void main(){
      vec3 d = normalize(dir);
      vec3 col = mix(horizon, top, pow(max(d.y, 0.), .55));
      float s = max(dot(d, sunDir), 0.);
      col += sunColor * (pow(s, 900.) * 2.5 + pow(s, 12.) * .28);
      if (d.y > 0.) {
        vec2 p = d.xz / (d.y + .12) * 1.6 + vec2(time * .006, 0.);
        float c = noise(p) * .5 + noise(p * 2.3) * .27 + noise(p * 5.1) * .14 + noise(p * 11.) * .06 + noise(p * 23.) * .03;
        col = mix(col, horizon * .5 + sunColor * .35 + vec3(.35) * (1. - night), smoothstep(.52, .78, c) * smoothstep(0., .25, d.y) * (.85 - night * .7));
        col += night * step(.997, hash(floor(d.xz / (d.y + .3) * 230.))) * d.y;
      }
      gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const film = createFilm(renderer, scene, camera);
const sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), skyMat);
sky.frustumCulled = false;
sky.renderOrder = -1;
scene.add(sky);

const world = buildWorld(scene);
const model = createCar();
scene.add(model.group);

const TIMES = {
  day: {name: 'Day', top: 0x3d6ea8, horizon: 0xb4c6d6, sun: 0xffedd0, power: 3.4, hemi: .75, dir: [.5, .68, .42], night: 0, haze: .14, exposure: 1},
  sunset: {name: 'Sunset', top: 0x374270, horizon: 0xd9956c, sun: 0xff9c52, power: 3.2, hemi: .6, dir: [-.75, .22, -.35], night: .35, haze: .28, exposure: 1.08},
  night: {name: 'Night', top: 0x03061a, horizon: 0x18233f, sun: 0x8fa8ff, power: 1.3, hemi: 1.3, dir: [.3, .55, -.6], night: 1, haze: .55, exposure: 1.4},
};
const light = () => TIMES[opt.time];
const pmrem = new THREE.PMREMGenerator(renderer);
let envTarget = null;

/* ---------- weather particles ---------- */
const COUNT = 700;
const flakes = new Float32Array(COUNT * 3).map(() => Math.random() * 60 - 30);
const flakeGeo = new THREE.BufferGeometry();
flakeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
const dot = document.createElement('canvas');
dot.width = dot.height = 32;
{ const g = dot.getContext('2d'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 16, 15, 10, .6, 0, 7); g.fill(); }
const flakeMat = new THREE.PointsMaterial({map: new THREE.CanvasTexture(dot), size: .22, transparent: true, alphaTest: .1, depthWrite: false});
const weather = new THREE.Points(flakeGeo, flakeMat);
weather.frustumCulled = false;
scene.add(weather);
function updateWeather(dt, t) {
  const fall = {spring: 1.1, summer: 0, autumn: 1.5, winter: 2.4}[opt.season];
  const p = flakeGeo.attributes.position, wrap = (v, c) => c + ((((v - c + 30) % 60) + 60) % 60) - 30;
  for (let i = 0; i < COUNT; i++) {
    const k = i * 3;
    flakes[k] += Math.sin(t * .9 + i) * dt * .8 + (fall ? dt * .7 : 0);
    flakes[k + 1] -= fall * dt * (.7 + (i % 7) * .09) + (fall ? 0 : Math.sin(t * 1.7 + i) * dt * .5);
    flakes[k + 2] += Math.cos(t * .7 + i * 2) * dt * .8;
    const x = flakes[k] = wrap(flakes[k], car.x), z = flakes[k + 2] = wrap(flakes[k + 2], car.z);
    if (flakes[k + 1] < car.y - .5 || flakes[k + 1] > car.y + 20) flakes[k + 1] = car.y + (fall ? Math.random() * 18 : .5 + Math.random() * 3);
    p.setXYZ(i, x, flakes[k + 1], z);
  }
  p.needsUpdate = true;
  // Summer only has fireflies, and only after dark.
  weather.visible = opt.season !== 'summer' || light().night > .2;
  flakeGeo.setDrawRange(0, opt.season === 'summer' ? 120 : opt.quality === 'low' ? 250 : COUNT);
}

/* ---------- settings ---------- */
const QUALITY = {low: {ratio: 1, shadows: false, far: 600, grass: 0, film: false}, medium: {ratio: 1.25, shadows: true, far: 750, grass: .6, film: false}, high: {ratio: 1.5, shadows: true, far: 1500, grass: 1, film: true}};
// Steps the picture down on its own when a phone can't keep up.
let ease = 0, frames = 0, spent = 0;
const pixelRatio = () => Math.min(devicePixelRatio || 1, QUALITY[opt.quality].ratio) * [1, .8, .7, .6][ease];
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  film.resize(innerWidth, innerHeight, pixelRatio());
}
function applyDetail() {
  const q = QUALITY[opt.quality];
  renderer.setPixelRatio(pixelRatio());
  world.setDetail(ease > 1 ? 0 : q.grass);
  film.enable(q.film && !ease);
  const shadows = q.shadows && ease < 2;
  if (renderer.shadowMap.enabled !== shadows) {
    renderer.shadowMap.enabled = sun.castShadow = shadows;
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  }
  resize();
}
function watchSpeed(dt) {
  if (state !== 'play' || document.hidden) return;
  frames++; spent += dt;
  if (spent < 2) return;
  if (frames / spent < 45 && ease < 3) { ease++; applyDetail(); }
  frames = spent = 0;
}
function applyQuality() {
  const q = QUALITY[opt.quality];
  ease = frames = spent = 0;
  scene.fog.near = q.far * .12; scene.fog.far = q.far;
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
  applyDetail();
}
function applyLook() {
  const t = light(), s = SEASONS[opt.season];
  const top = new THREE.Color(t.top), horizon = new THREE.Color(t.horizon);
  if (opt.season === 'winter') { top.lerp(new THREE.Color(0x8c9bb0), .35 * (1 - t.night)); horizon.lerp(new THREE.Color(0xdde4ee), .4 * (1 - t.night)); }
  skyMat.uniforms.top.value.copy(top);
  skyMat.uniforms.horizon.value.copy(horizon);
  skyMat.uniforms.sunDir.value.set(...t.dir).normalize();
  skyMat.uniforms.sunColor.value.set(t.sun).multiplyScalar(t.night > .5 ? .5 : 1);
  skyMat.uniforms.night.value = t.night > .5 ? 1 : 0;
  scene.fog.color.copy(horizon);
  sun.color.set(t.sun); sun.intensity = t.power;
  hemi.intensity = t.hemi;
  hemi.color.copy(top).lerp(new THREE.Color(0xffffff), .55);
  hemi.groundColor.set(opt.season === 'winter' ? 0xaab4c4 : 0x5a5040);
  renderer.toneMappingExposure = t.exposure;
  flakeMat.color.set(t.night > .5 && opt.season === 'summer' ? 0xd8ff6a : s.particle);
  flakeMat.size = opt.season === 'winter' ? .1 : opt.season === 'summer' ? .14 : .13;
  world.setSeason(opt.season);
  world.setLight(t.night, opt.season, horizon, t.haze);
  film.bloom(t.night > .5 ? .28 : .1 + t.night * .35);
  sunDir.set(...t.dir).normalize();
  sky.visible = true;
  scene.background = null;
  // Reflections on the car and water come from the sky itself.
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(sky.geometry, skyMat));
  const next = pmrem.fromScene(envScene, 0, 1, 10000);
  scene.environment = next.texture;
  scene.environmentIntensity = t.night > .5 ? .5 : .6;
  if (envTarget) envTarget.dispose();
  envTarget = next;
  usePhotoSky(++lookId);
}
const sunDir = new THREE.Vector3(), skyLoader = new HDRLoader();
let lookId = 0;
async function usePhotoSky(id) {
  const t = light();
  const photo = await loadSky(opt.season === 'winter' && opt.time === 'day' ? 'overcast' : opt.time, skyLoader);
  if (!photo || id !== lookId) return;
  sky.visible = false;
  scene.background = photo.texture;
  scene.backgroundIntensity = photo.scale * (t.night > .5 ? .35 : 1);
  const next = pmrem.fromEquirectangular(photo.texture);
  scene.environment = next.texture;
  scene.environmentIntensity = photo.scale * (t.night > .5 ? .5 : .65);
  envTarget.dispose();
  envTarget = next;
  if (t.night < .5) {
    sunDir.copy(photo.dir);
    scene.fog.color.copy(photo.horizon);
    world.setLight(t.night, opt.season, photo.horizon, t.haze);
  }
}

/* ---------- effects ---------- */
const MAX_SKID = 800;
const skidGeo = new THREE.BufferGeometry();
skidGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_SKID * 18), 3));
skidGeo.setDrawRange(0, 0);
const skids = new THREE.Mesh(skidGeo, new THREE.MeshBasicMaterial({color: 0x08080a, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6}));
skids.frustumCulled = false;
scene.add(skids);
let skidNext = 0, skidCount = 0, lastRear = null;
function addSkid(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  if (l < .02 || l > 5) return;
  const ox = -dz / l * .16, oz = dx / l * .16;
  const q = [[a[0]+ox, a[1]+oz], [a[0]-ox, a[1]-oz], [b[0]-ox, b[1]-oz], [b[0]+ox, b[1]+oz]];
  const p = skidGeo.attributes.position;
  [0, 1, 2, 0, 2, 3].forEach((n, i) => p.setXYZ(skidNext * 6 + i, q[n][0], height(...q[n]) + .2, q[n][1]));
  p.needsUpdate = true;
  skidNext = (skidNext + 1) % MAX_SKID;
  skidCount = Math.min(MAX_SKID, skidCount + 1);
  skidGeo.setDrawRange(0, skidCount * 6);
}
const puff = document.createElement('canvas');
puff.width = puff.height = 64;
{ const g = puff.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
const smokeMap = new THREE.CanvasTexture(puff);
const smoke = Array.from({length: 40}, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: smokeMap, transparent: true, depthWrite: false, opacity: 0}));
  s.visible = false; scene.add(s);
  return {s, age: 9};
});
let smokeNext = 0, smokeTimer = 0;
function effects(dt) {
  const sliding = car.drifting && Math.abs(car.slip) > .15;
  const fx = Math.sin(car.h), fz = Math.cos(car.h);
  const rear = [-1, 1].map(s => [car.x - fx * 1.38 - fz * s * .9, car.z - fz * 1.38 + fx * s * .9]);
  if (sliding && lastRear) rear.forEach((p, i) => addSkid(lastRear[i], p));
  lastRear = sliding ? rear : null;
  if (sliding && (smokeTimer -= dt) <= 0) {
    smokeTimer = .045;
    for (const [x, z] of rear) {
      const p = smoke[smokeNext = (smokeNext + 1) % smoke.length];
      p.age = 0; p.s.position.set(x, height(x, z) + .4, z);
      p.s.material.color.set(car.offroad ? (opt.season === 'winter' ? 0xffffff : 0xb09a72) : 0xd8dade);
    }
  }
  for (const p of smoke) {
    p.age += dt;
    p.s.visible = p.age < .8;
    if (!p.s.visible) continue;
    p.s.position.y += dt * .9;
    p.s.scale.setScalar(.8 + p.age * 3.2);
    p.s.material.opacity = .42 * (1 - p.age / .8) * (light().night > .5 ? .55 : 1);
  }
}

/* ---------- drift score ---------- */
let combo = 0, mult = 1, driftTime = 0, grace = 0;
function resetCombo() { combo = 0; mult = 1; driftTime = 0; $('combo').textContent = ''; }
function bank() {
  if (combo > 50) {
    const points = Math.round(combo * mult);
    total += points; bestCombo = Math.max(bestCombo, points);
    store.set('score', total); store.set('combo', bestCombo);
    toast(`+${points.toLocaleString()} DRIFT`);
    chime([660, 990]);
  }
  resetCombo();
}
function score(dt) {
  const speed = Math.hypot(car.vx, car.vz);
  if (car.drifting && Math.abs(car.slip) > .2 && speed > 10) {
    combo += speed * Math.abs(car.slip) * dt * 10;
    driftTime += dt; mult = Math.min(5, 1 + (driftTime / 2.5 | 0)); grace = 1.6;
  } else if (combo && (grace -= dt) <= 0) bank();
  if (car.hit > 7 && combo) { resetCombo(); toast('COMBO LOST'); }
  $('combo').textContent = combo > 20 ? `${Math.round(combo).toLocaleString()} ×${mult}` : '';
}

/* ---------- UI ---------- */
let state = 'menu', toastTimer = 0, crashTimer = 0, camMode = 0, camH = 0, camPos = null, started = false;
function toast(text, sub = '', time = 2.2) {
  $('toast').textContent = text;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; $('toast').append(s); }
  toastTimer = time;
}
const cap = s => s[0].toUpperCase() + s.slice(1);
function labels() {
  $('optSeason').textContent = 'Season: ' + SEASONS[opt.season].name;
  $('optTime').textContent = 'Time: ' + light().name;
  $('optSteer').textContent = 'Steering: ' + (opt.tilt ? 'Tilt' : 'Buttons');
  $('optGas').textContent = 'Throttle: ' + (opt.autoGas ? 'Auto' : 'Manual');
  $('optPaint').textContent = 'Paint: ' + PAINTS[opt.paint][0];
  $('optQuality').textContent = 'Graphics: ' + cap(opt.quality);
  $('optSound').textContent = 'Sound: ' + (opt.sound ? 'On' : 'Off');
  $('stats').textContent = `${found.size}/${PLACES.length} places found · ${total.toLocaleString()} drift points · best ${bestCombo.toLocaleString()}`;
  document.body.classList.toggle('auto', opt.autoGas);
  document.body.classList.toggle('tilt', opt.tilt);
}
function cycle(key, values) {
  opt[key] = values[(values.indexOf(opt[key]) + 1) % values.length];
  store.set(key, opt[key]); labels();
}
const tiltFail = why => { opt.tilt = false; labels(); $('note').textContent = why; };
$('optSeason').onclick = () => { cycle('season', Object.keys(SEASONS)); applyLook(); };
$('optTime').onclick = () => { cycle('time', Object.keys(TIMES)); applyLook(); };
$('optSteer').onclick = () => { cycle('tilt', [false, true]); if (opt.tilt) enableTilt(tiltFail); };
$('optGas').onclick = () => cycle('autoGas', [true, false]);
$('optPaint').onclick = () => { cycle('paint', PAINTS.map((_, i) => i)); model.paint.color.set(PAINTS[opt.paint][1]); };
$('optQuality').onclick = () => { cycle('quality', Object.keys(QUALITY)); applyQuality(); };
$('optSound').onclick = () => cycle('sound', [true, false]);
function play() {
  if (opt.sound) initAudio();
  if (opt.tilt) enableTilt(tiltFail);
  const el = document.documentElement;
  if (coarse && el.requestFullscreen && !document.fullscreenElement)
    el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  releaseAll(); state = 'play'; document.body.classList.add('playing');
  $('note').textContent = '';
  if (!started) { started = true; toast('日本 · Explore the island', 'Drive anywhere. Tap the minimap to fast travel.', 4); }
}
function menu() {
  if (state !== 'play') return;
  state = 'menu'; releaseAll(); labels();
  document.body.classList.remove('playing');
  $('start').textContent = 'Resume drive';
}
function teleport(x, z, h) {
  bank(); place(x, z, h); camPos = null; lastRear = null;
}
function reset() {
  const p = nearestRoadPoint(car.x, car.z);
  teleport(p.x, p.z, Math.atan2(p.tx, p.tz));
}
const nextCam = () => camMode = (camMode + 1) % 3;
$('start').onclick = e => { e.currentTarget.blur(); play(); };
$('bMenu').onclick = e => { e.currentTarget.blur(); menu(); };
$('bCam').onclick = e => { e.currentTarget.blur(); nextCam(); };
$('bReset').onclick = e => { e.currentTarget.blur(); reset(); };

/* ---------- maps ---------- */
const MAP_SIZE = 900, SPAN = 2600;
const toMap = (x, z) => [(x + SPAN / 2) / SPAN * MAP_SIZE, (z + SPAN / 2) / SPAN * MAP_SIZE];
const base = document.createElement('canvas');
base.width = base.height = MAP_SIZE;
{
  const g = base.getContext('2d');
  g.fillStyle = '#17344a'; g.fillRect(0, 0, MAP_SIZE, MAP_SIZE);
  for (let x = 0; x < MAP_SIZE; x += 6) for (let z = 0; z < MAP_SIZE; z += 6) {
    const h = height(x / MAP_SIZE * SPAN - SPAN / 2, z / MAP_SIZE * SPAN - SPAN / 2);
    if (h > 0) { g.fillStyle = `hsl(110,22%,${22 + Math.min(40, h * .3)}%)`; g.fillRect(x, z, 6, 6); }
  }
  g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#e8e8ee'; g.lineWidth = 5;
  for (const r of roadPaths) {
    g.beginPath();
    r.pts.forEach((p, i) => i ? g.lineTo(...toMap(p.x, p.z)) : g.moveTo(...toMap(p.x, p.z)));
    g.stroke();
  }
}
const mini = $('mini').getContext('2d');
function drawMini() {
  const [x, y] = toMap(car.x, car.z), zoom = 1.7;
  mini.clearRect(0, 0, 240, 240);
  mini.save();
  mini.beginPath(); mini.arc(120, 120, 118, 0, 7); mini.clip();
  mini.fillStyle = '#17344a'; mini.fillRect(0, 0, 240, 240);
  mini.translate(120, 120); mini.rotate(car.h - Math.PI); mini.scale(zoom, zoom); mini.translate(-x, -y);
  mini.drawImage(base, 0, 0);
  for (const p of PLACES) {
    mini.fillStyle = found.has(p.id) ? '#ffd23f' : '#ff4f87';
    mini.beginPath(); mini.arc(...toMap(p.x, p.z), 5, 0, 7); mini.fill();
  }
  mini.restore();
  mini.fillStyle = '#fff'; mini.strokeStyle = '#e10650'; mini.lineWidth = 3;
  mini.beginPath(); mini.moveTo(120, 106); mini.lineTo(130, 132); mini.lineTo(120, 126); mini.lineTo(110, 132); mini.closePath(); mini.fill(); mini.stroke();
}
function openMap() {
  if (state !== 'play') return;
  releaseAll();
  const c = $('bigmap'), g = c.getContext('2d');
  c.width = c.height = MAP_SIZE;
  g.drawImage(base, 0, 0);
  g.textAlign = 'center'; g.font = 'bold 26px sans-serif'; g.lineWidth = 6; g.strokeStyle = '#000';
  for (const p of PLACES) {
    const [x, y] = toMap(p.x, p.z);
    g.fillStyle = found.has(p.id) ? '#ffd23f' : '#ff4f87';
    g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill();
    g.strokeText(p.name, x, y - 20); g.fillStyle = '#fff'; g.fillText(p.name, x, y - 20);
  }
  const [x, y] = toMap(car.x, car.z);
  g.fillStyle = '#20e0ff'; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill();
  state = 'map'; $('mapview').style.display = 'flex';
}
function closeMap() { $('mapview').style.display = 'none'; if (state === 'map') state = 'play'; }
$('mini').onclick = openMap;
$('closeMap').onclick = closeMap;
$('bigmap').onclick = e => {
  const r = e.target.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * SPAN - SPAN / 2, z = (e.clientY - r.top) / r.height * SPAN - SPAN / 2;
  const dist = p => Math.hypot(p.x - x, p.z - z);
  const p = PLACES.reduce((a, b) => dist(a) < dist(b) ? a : b);
  if (dist(p) > 180) return;
  teleport(p.x, p.z, p.h); closeMap(); toast(p.name, p.jp);
};
addEventListener('keydown', e => {
  if (e.code === 'Escape' || e.code === 'KeyP') state === 'map' ? closeMap() : state === 'play' ? menu() : play();
  if (e.code === 'KeyM') state === 'map' ? closeMap() : openMap();
  if (e.code === 'KeyC') nextCam();
  if (e.code === 'KeyR' && state === 'play') reset();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { menu(); suspendAudio(); } else if (state === 'map' && opt.sound) initAudio(); });

/* ---------- loop ---------- */
initInput(() => state === 'play');
addEventListener('resize', resize);

function step(dt) {
  const input = readInput(opt);
  // Fixed sub-steps keep the handling the same at any frame rate.
  const n = Math.max(1, Math.ceil(dt * 120));
  let hit = 0;
  for (let i = 0; i < n; i++) { drive(dt / n, input, opt.season === 'winter'); hit = Math.max(hit, car.hit); if (car.splash) break; }
  car.hit = hit;
  crashTimer -= dt;
  if (hit > 4 && crashTimer <= 0) {
    crashTimer = .4;
    if (opt.sound) burst(1300, 80, .35, Math.min(.6, hit / 30));
    navigator.vibrate?.(Math.min(80, hit * 3));
  }
  if (car.splash) {
    if (opt.sound) burst(3000, 200, .7, .4);
    resetCombo(); reset(); toast('SPLASH!', 'Back to the road');
  }
  score(dt);
  effects(dt);
  for (const p of PLACES) if (!found.has(p.id) && Math.hypot(car.x - p.x, car.z - p.z) < 60) {
    found.add(p.id); store.set('found', [...found]);
    toast(`Discovered: ${p.name}`, `${p.jp} · ${found.size}/${PLACES.length}`, 3.5);
    if (opt.sound) chime([523, 659, 784, 1047]);
  }
  return input;
}

const look = new THREE.Vector3(), eye = new THREE.Vector3();
function updateCamera(dt) {
  const speed = Math.hypot(car.vx, car.vz);
  // Follow a blend of nose and travel direction, so drifts show the car's angle.
  let heading = car.h;
  if (speed > 6 && car.u > 0) {
    const travel = Math.atan2(car.vx, car.vz);
    heading += Math.atan2(Math.sin(travel - car.h), Math.cos(travel - car.h)) * .7;
  }
  camH += Math.atan2(Math.sin(heading - camH), Math.cos(heading - camH)) * Math.min(1, dt * 4.5);
  if (!camPos) camH = car.h;
  const portrait = camera.aspect < 1;
  if (!started) {
    const t = performance.now() / 9000;
    eye.set(car.x + Math.sin(t) * 9, car.y + 3, car.z + Math.cos(t) * 9);
    look.set(car.x, car.y + .8, car.z);
  } else if (camMode === 2) {
    const fx = Math.sin(car.h), fz = Math.cos(car.h);
    eye.set(car.x + fx * .4, model.group.position.y + 1.65, car.z + fz * .4);
    look.set(car.x + fx * 20, model.group.position.y + 1.2, car.z + fz * 20);
  } else {
    const scale = portrait ? 1.35 : 1, back = (camMode ? 13 : 7.6) * scale, up = (camMode ? 5.5 : 2.8) * scale;
    eye.set(car.x - Math.sin(camH) * back, car.y + up, car.z - Math.cos(camH) * back);
    eye.y = Math.max(eye.y, height(eye.x, eye.z) + 1.4, 1.2);
    look.set(car.x + Math.sin(camH) * 4, car.y + 1.1, car.z + Math.cos(camH) * 4);
  }
  // Smooth the offset from the car, not the position, so the car stays steady on screen at any frame rate.
  eye.x -= car.x; eye.y -= car.y; eye.z -= car.z;
  if (!camPos || camMode === 2) camPos = (camPos || new THREE.Vector3()).copy(eye);
  else camPos.lerp(eye, 1 - Math.exp(-dt * 10));
  camera.position.set(car.x + camPos.x, car.y + camPos.y, car.z + camPos.z);
  camera.lookAt(look);
  camera.fov = (portrait ? 78 : 62) + Math.min(14, speed * .22);
  camera.updateProjectionMatrix();
}

let last = performance.now(), elapsed = 0, hudTimer = 0;
function frame(now) {
  const dt = Math.max(0, Math.min(.05, (now - last) / 1000));
  last = now; elapsed += dt;
  let input = null;
  if (state === 'play') input = step(dt);
  animateCar(model, dt, light().night);
  updateCamera(dt);
  world.update(state === 'play' ? dt : 0, car.x, car.z, QUALITY[opt.quality].far, car);
  updateWeather(dt, elapsed);
  skyMat.uniforms.time.value = elapsed;
  sky.position.copy(camera.position);
  wind.value = elapsed;
  watchSpeed(dt);
  const {x: sx, y: sy, z: sz} = sunDir;
  sun.position.set(car.x + sx * 180, car.y + sy * 180, car.z + sz * 180);
  sun.target.position.set(car.x, car.y, car.z);
  if (state === 'play') {
    if (toastTimer > 0 && (toastTimer -= dt) <= 0) $('toast').textContent = '';
    if ((hudTimer -= dt) <= 0) {
      hudTimer = .08;
      $('speed').textContent = Math.round(Math.hypot(car.vx, car.vz) * 3.6);
      $('score').textContent = total.toLocaleString();
      drawMini();
    }
  }
  updateSound(opt.sound && state === 'play', car, !!input?.gas, opt.season, light().night);
  film.render(elapsed, state === 'play' ? Math.hypot(car.vx, car.vz) : 0);
}

place(PLACES[0].x, PLACES[0].z, PLACES[0].h);
model.paint.color.set(PAINTS[opt.paint][1]);
labels();
applyQuality();
applyLook();
$('start').disabled = false;
$('start').textContent = 'Start driving';
renderer.setAnimationLoop(frame);
// Hook for automated tests.
window.game = {car, place, step, frame, opt, renderer, found, applyLook, snapCamera: () => camPos = null, get state() { return state; }};
