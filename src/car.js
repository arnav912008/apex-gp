// Player car: model and arcade drift physics.
import * as THREE from '../vendor/three.module.min.js';
import {height, onPavement, inBounds, collide} from './world.js';

export const PAINTS = [['Crimson', 0xc41226], ['Pearl', 0xeeeae4], ['Midnight', 0x1b2a6b], ['Sakura', 0xff6fa5], ['Lime', 0x86d11c], ['Black', 0x121216]];

// Smooth shading across gentle curves, hard edges where panels meet at an angle.
function creased(indexed) {
  const g = indexed.toNonIndexed(), p = g.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const faces = [], shared = new Map(), key = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = c.sub(b).cross(a.sub(b)).clone(), unit = n.clone().normalize();
    faces.push(unit);
    for (let k = i; k < i + 3; k++) {
      const id = key(k);
      if (!shared.has(id)) shared.set(id, []);
      shared.get(id).push({n, unit});
    }
  }
  const normals = [], sum = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const face = faces[i / 3 | 0];
    sum.set(0, 0, 0);
    for (const o of shared.get(key(i))) if (o.unit.dot(face) > .8) sum.add(o.n);
    sum.normalize();
    normals.push(sum.x, sum.y, sum.z);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}
// Skins a series of cross-sections (left-right mirrored) into one smooth shell.
function loft(stations, material, caps = true) {
  const rings = stations.map(([z, half]) => [...half.map(([x, y]) => [x, y, z]), ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y, z])]);
  const n = rings[0].length, pos = rings.flat(2), idx = [];
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n;
    idx.push(a, b, d, a, d, c);
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setIndex(idx);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(creased(shell), material));
  if (caps) for (const [ring, front] of [[rings[0], false], [rings[rings.length - 1], true]]) {
    const mid = ring.reduce((m, p) => [0, m[1] + p[1] / n, p[2]], [0, 0, 0]), flat = [];
    for (let j = 0; j < n; j++) {
      const a = ring[j], b = ring[(j + 1) % n];
      flat.push(...mid, ...(front ? a : b), ...(front ? b : a));
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    cap.computeVertexNormals();
    g.add(new THREE.Mesh(cap, material));
  }
  return g;
}
// Piecewise-linear value along the car's length.
const along = (keys, z) => {
  const i = Math.max(1, keys.findIndex(k => k[0] >= z));
  const [a, b] = [keys[i - 1], keys[i]];
  return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
};
const WIDTH = [[-2.22, .84], [-1.9, .93], [-1.38, .98], [-.6, .89], [.4, .89], [1.38, .96], [1.9, .89], [2.22, .68]];
const DECK = [[-2.22, .9], [-1.9, .99], [-1.38, .98], [-.6, .94], [.6, .93], [1.38, .91], [1.9, .75], [2.22, .55]];
const ROOF = [[-1.55, .97], [-.75, 1.34], [-.25, 1.4], [.2, 1.34], [1.0, .91]];
const AXLE = 1.38, ARCH = .48;

function shellBody(paint) {
  const stations = [];
  for (let i = 0; i <= 72; i++) {
    const z = -2.22 + i / 72 * 4.44, w = along(WIDTH, z), top = along(DECK, z);
    const dz = Math.min(Math.abs(z - AXLE), Math.abs(z + AXLE));
    const arch = dz < ARCH ? .4 + Math.sqrt(ARCH * ARCH - dz * dz) : 0;
    const low = Math.max(.27, arch), belt = Math.max(top - .03, arch + .07);
    stations.push([z, [[0, .27], [arch ? .6 : w * .84, .27], [w * .97, low], [w, Math.max(low + .03, .58)], [w * .975, Math.max(low + .05, belt - .14)],
      [w * .9, belt - .02], [w * .68, belt], [w * .36, Math.max(top, belt - .04) + .015], [0, Math.max(top, belt - .04) + .025]]]);
  }
  return loft(stations, paint);
}
function cabin(glass, paint) {
  const stations = [], roof = [];
  for (let i = 0; i <= 32; i++) {
    const z = -1.55 + i / 32 * 2.55, y = along(ROOF, z), base = along(DECK, z) - .06, rise = Math.max(0, y - base);
    const half = .76 - rise * .38;
    stations.push([z, [[0, base], [.76, base], [half + .03, y - rise * .12], [half * .82, y], [0, y + .025]]]);
    if (z >= -.8 && z <= .24) roof.push([z, [[0, y + .01], [half * .83, y + .008], [half * .72, y + .024], [0, y + .045]]]);
  }
  const g = new THREE.Group();
  g.add(loft(stations, glass), loft(roof, paint));
  return g;
}

function contactShade() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.filter = 'blur(7px)';
  g.fillStyle = 'rgba(0,0,0,.75)';
  g.beginPath(); g.roundRect(13, 14, 38, 100, 14); g.fill();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 5.8).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5}));
  m.position.y = .02;
  return m;
}

export function createCar() {
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshPhysicalMaterial({color: PAINTS[0][1], roughness: .34, metalness: .55, clearcoat: 1, clearcoatRoughness: .04, side: THREE.DoubleSide});
  const glass = new THREE.MeshPhysicalMaterial({color: 0x0a1016, roughness: .04, metalness: .9, side: THREE.DoubleSide});
  const dark = new THREE.MeshStandardMaterial({color: 0x101012, roughness: .65});
  const rubber = new THREE.MeshStandardMaterial({color: 0x151516, roughness: .92});
  const chrome = new THREE.MeshStandardMaterial({color: 0xaeb3ba, roughness: .22, metalness: 1});
  const caliper = new THREE.MeshStandardMaterial({color: 0x9c1f1a, roughness: .4, metalness: .3});
  const head = new THREE.MeshBasicMaterial({color: 0xfff6d8});
  const tail = new THREE.MeshBasicMaterial({color: 0x8a0a10});
  const plate = new THREE.MeshStandardMaterial({color: 0xd8d8d0, roughness: .5});
  const add = (parent, geo, mat, x, y, z, ry = 0, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); parent.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, ry, rx) => add(body, new THREE.BoxGeometry(w, h, d), mat, x, y, z, ry, rx);
  body.add(shellBody(paint), cabin(glass, paint));
  box(1.2, .22, 4.0, dark, 0, .37, 0);       // floor, closes the wheel wells
  box(1.5, .09, .3, dark, 0, .27, 2.16);     // front splitter
  box(1.55, .18, .22, dark, 0, .34, -2.17);  // diffuser
  box(1.52, .05, .2, paint, 0, .935, -2.13, 0, -.12); // lip spoiler
  box(.9, .2, .04, dark, 0, .46, 2.225);
  box(1.66, .3, .05, dark, 0, .42, -2.22);    // rear bumper
  box(1.5, .14, .03, dark, 0, .74, -2.228);   // light housing
  box(.46, .13, .02, plate, 0, .52, -2.252);
  for (const s of [-1, 1]) {
    box(.34, .07, .14, head, s * .45, .57, 2.18, s * .25);
    box(.44, .055, .02, tail, s * .48, .74, -2.248);
    box(.2, .11, .16, paint, s * .93, 1.01, .78);
    box(.12, .05, .06, dark, s * .83, .99, .8);
    box(.06, .1, 1.7, dark, s * .89, .34, 0);
    add(body, new THREE.CylinderGeometry(.065, .065, .1, 12).rotateX(Math.PI / 2), chrome, s * .56, .36, -2.23);
  }
  const tyre = new THREE.LatheGeometry([[.27, -.15], [.36, -.16], [.395, -.12], [.405, 0], [.395, .12], [.36, .16], [.27, .15]].map(p => new THREE.Vector2(...p)), 32).rotateZ(Math.PI / 2);
  const lip = new THREE.TorusGeometry(.275, .022, 8, 32).rotateY(Math.PI / 2);
  const disc = new THREE.CylinderGeometry(.22, .22, .04, 24).rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(.07, .07, .08, 12).rotateZ(Math.PI / 2);
  const spoke = new THREE.BoxGeometry(.04, .24, .045).translate(0, .15, 0);
  const wheels = [];
  for (const z of [AXLE, -AXLE]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(s * .85, .4, z);
    add(spin, tyre, rubber, 0, 0, 0);
    add(spin, lip, chrome, s * .155, 0, 0);
    add(spin, disc, chrome, s * .03, 0, 0);
    add(spin, hub, chrome, s * .14, 0, 0);
    for (let k = 0; k < 5; k++) for (const twin of [-.13, .13]) add(spin, spoke, chrome, s * .135, 0, 0).rotation.x = k * Math.PI * .4 + twin;
    add(pivot, new THREE.BoxGeometry(.07, .15, .1), caliper, s * .08, .1, -.15);
    pivot.add(spin); group.add(pivot);
    wheels.push({pivot, spin, front: z > 0});
  }
  group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  group.add(contactShade());
  const beam = new THREE.SpotLight(0xfff0cc, 0, 90, .5, .6, 1);
  beam.position.set(0, 1, 2); beam.target.position.set(0, -.5, 20);
  group.add(beam, beam.target);
  return {group, body, wheels, paint, tail, beam};
}

export const car = {x: 0, z: 0, h: 0, vx: 0, vz: 0, u: 0, slip: 0, w: 0, steer: 0, drifting: false, y: 0, offroad: false, braking: false, hit: 0, splash: false};

export function place(x, z, h) {
  Object.assign(car, {x, z, h, vx: 0, vz: 0, u: 0, slip: 0, w: 0, steer: 0, drifting: false, braking: false, y: height(x, z)});
}

export function drive(dt, input, winter) {
  const c = car;
  c.steer += (input.steer - c.steer) * Math.min(1, dt * 8);
  let fx = Math.sin(c.h), fz = Math.cos(c.h);
  let u = c.vx * fx + c.vz * fz, v = -c.vx * fz + c.vz * fx; // forward and rightward speed
  const speed = Math.hypot(u, v);
  c.offroad = !onPavement(c.x, c.z);

  if (!c.drifting && u > 10 && ((input.drift && Math.abs(c.steer) > .15) || (input.brake && u > 22 && Math.abs(c.steer) > .7))) c.drifting = true;
  if (c.drifting && (u < 6 || (!input.drift && Math.abs(c.slip) < .12))) c.drifting = false;

  const reversing = input.brake && u < .6;
  c.braking = input.brake && u > .6;
  let a = 0;
  if (reversing) a = u > -9 ? -7 : 0;
  else if (c.braking) a = c.drifting ? -6 : -24;
  else if (input.gas) a = u < -.5 ? 16 : 15 * Math.max(-.2, 1 - (u / (c.offroad ? 30 : 62)) ** 2);
  a -= Math.sign(u) * (.5 + u * u * .0012 + (c.offroad ? Math.abs(u) * .12 : 0));
  // Gravity along the slope.
  const slope = (height(c.x + fx * 2, c.z + fz * 2) - height(c.x - fx * 2, c.z - fz * 2)) / 4;
  a -= 7 * slope;
  u += a * dt;
  if (!input.gas && !input.brake && Math.abs(u) < .6 && Math.abs(slope) < .12) u = 0;

  const loose = (winter ? .55 : 1) * (c.offroad ? .7 : 1);
  let target, grip;
  if (c.drifting) {
    // Steering sets the angle; the car self-aligns when you let go or counter-steer.
    target = -c.steer * 1.9 - c.slip * 1.25;
    grip = (input.drift ? 1.5 : 2.3) * (winter ? .8 : 1);
  } else {
    target = -c.steer * Math.min(Math.abs(u) / 7, 1) * 2.1 / (1 + Math.abs(u) / 34) * Math.sign(u || 1) * (winter ? .85 : 1);
    grip = 10 * loose;
  }
  c.w += (target - c.w) * Math.min(1, dt * 9);

  const before = Math.hypot(u, v);
  v *= Math.exp(-grip * dt);
  const after = Math.hypot(u, v);
  if (after > .01) { // keep most momentum through corners
    const k = (after + (before - after) * (c.drifting ? .88 : .7)) / after;
    u *= k; v *= k;
  }
  c.vx = u * fx - v * fz; c.vz = u * fz + v * fx;
  c.h += c.w * dt;
  c.x += c.vx * dt; c.z += c.vz * dt;

  fx = Math.sin(c.h); fz = Math.cos(c.h);
  c.u = c.vx * fx + c.vz * fz;
  c.slip = speed > 3 ? Math.atan2(-c.vx * fz + c.vz * fx, Math.abs(c.u)) : 0;

  // Two probes, nose and tail, so walls stop the whole car.
  c.hit = 0;
  for (const off of [1.3, -1.3]) {
    const push = collide(c.x + Math.sin(c.h) * off, c.z + Math.cos(c.h) * off, 1.0);
    if (!push) continue;
    c.x += push.x; c.z += push.z;
    const into = c.vx * push.nx + c.vz * push.nz;
    if (into < 0) {
      c.vx -= push.nx * into * 1.3; c.vz -= push.nz * into * 1.3;
      c.vx *= .96; c.vz *= .96;
      c.hit = Math.max(c.hit, -into);
    }
  }
  c.y = height(c.x, c.z);
  c.splash = c.y < -.4 || !inBounds(c.x, c.z);
}

export function animateCar(model, dt, night) {
  const c = car, fx = Math.sin(c.h), fz = Math.cos(c.h);
  const at = (f, r) => Math.max(height(c.x + fx * f - fz * r, c.z + fz * f + fx * r), -.4);
  const pitch = Math.atan2(at(1.4, 0) - at(-1.4, 0), 2.8), roll = Math.atan2(at(0, -1) - at(0, 1), 2);
  model.group.position.set(c.x, (at(1.4, 0) + at(-1.4, 0)) / 2 + .14, c.z);
  model.group.rotation.set(-pitch, c.h, roll, 'YXZ');
  // Body lean and squat.
  model.body.rotation.z += (Math.max(-.07, Math.min(.07, -c.w * c.u * .0016)) - model.body.rotation.z) * Math.min(1, dt * 6);
  model.body.rotation.x += ((c.braking ? .03 : 0) - model.body.rotation.x) * Math.min(1, dt * 6);
  for (const w of model.wheels) {
    w.spin.rotation.x += c.u * dt / .4;
    if (w.front) w.pivot.rotation.y = c.drifting ? Math.max(-.6, Math.min(.6, -c.slip * .9)) : -c.steer * .45;
  }
  model.tail.color.set(c.braking ? 0xff2b30 : night > .5 ? 0xc0141c : 0x8a0a10).multiplyScalar(c.braking ? 2.4 : 1 + night);
  model.beam.intensity = night * 90;
}
