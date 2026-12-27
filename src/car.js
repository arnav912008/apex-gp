// Player car: model and arcade drift physics.
import * as THREE from '../vendor/three.module.min.js';
import {height, onPavement, inBounds, collide} from './world.js';

export const PAINTS = [['Crimson', 0xc41226], ['Pearl', 0xeeeae4], ['Midnight', 0x1b2a6b], ['Sakura', 0xff6fa5], ['Lime', 0x86d11c], ['Black', 0x121216]];

function profile(points, width, bevel, material) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, {depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3});
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // shape x runs along the car's length
  return new THREE.Mesh(g, material);
}

export function createCar() {
  const group = new THREE.Group(), body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshStandardMaterial({color: PAINTS[0][1], roughness: .22, metalness: .55});
  const glass = new THREE.MeshStandardMaterial({color: 0x0b1420, roughness: .05, metalness: .9});
  const dark = new THREE.MeshStandardMaterial({color: 0x111114, roughness: .7});
  const chrome = new THREE.MeshStandardMaterial({color: 0xc9ced6, roughness: .25, metalness: .9});
  const head = new THREE.MeshBasicMaterial({color: 0xfff6d8});
  const tail = new THREE.MeshBasicMaterial({color: 0x8a0a10});
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); body.add(m);
  };
  body.add(profile([[-2.15,.42],[2.05,.38],[2.22,.55],[2.12,.74],[1.0,.92],[-1.45,1.0],[-2.18,.95],[-2.24,.6]], 1.86, .12, paint));
  body.add(profile([[-1.3,.95],[.95,.9],[.2,1.36],[-.65,1.38]], 1.56, .08, glass));
  body.add(profile([[-.8,1.34],[.18,1.33],[.05,1.43],[-.62,1.45]], 1.5, .04, paint));
  box(1.9, .14, 4.1, dark, 0, .36, 0);
  box(1.75, .06, .42, paint, 0, 1.28, -2.0);
  for (const s of [-1, 1]) {
    box(.1, .3, .25, dark, s * .6, 1.1, -1.98);
    box(.46, .13, .1, head, s * .58, .66, 2.25);
    box(.52, .14, .08, tail, s * .55, .82, -2.33);
    box(.22, .14, .2, paint, s * 1.0, 1.05, .72);
    box(.16, .16, .22, chrome, s * .55, .42, -2.3);
  }
  box(1.0, .18, .08, dark, 0, .55, 2.32);
  const tire = new THREE.CylinderGeometry(.4, .4, .32, 22).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(.27, .27, .34, 18).rotateZ(Math.PI / 2);
  const wheels = [];
  for (const z of [1.38, -1.38]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(s * .93, .4, z);
    spin.add(new THREE.Mesh(tire, dark), new THREE.Mesh(rim, dark));
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(.36, .5, .06), chrome);
      spoke.rotation.x = k * Math.PI / 5; spin.add(spoke);
    }
    pivot.add(spin); group.add(pivot);
    wheels.push({pivot, spin, front: z > 0});
  }
  group.traverse(o => { if (o.isMesh) o.castShadow = true; });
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
  const pitch = Math.atan2(at(1.4, 0) - at(-1.4, 0), 2.8), roll = Math.atan2(at(0, 1) - at(0, -1), 2);
  model.group.position.set(c.x, (at(1.4, 0) + at(-1.4, 0)) / 2 + .14, c.z);
  model.group.rotation.set(-pitch, c.h, roll, 'YXZ');
  // Body lean and squat.
  model.body.rotation.z += (Math.max(-.07, Math.min(.07, -c.w * c.u * .0016)) - model.body.rotation.z) * Math.min(1, dt * 6);
  model.body.rotation.x += ((c.braking ? .03 : 0) - model.body.rotation.x) * Math.min(1, dt * 6);
  for (const w of model.wheels) {
    w.spin.rotation.x += c.u * dt / .4;
    if (w.front) w.pivot.rotation.y = c.drifting ? Math.max(-.6, Math.min(.6, -c.slip * .9)) : -c.steer * .45;
  }
  model.tail.color.set(c.braking ? 0xff2b30 : night > .5 ? 0xc0141c : 0x8a0a10);
  model.beam.intensity = night * 90;
}
