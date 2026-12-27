// Touch buttons, keyboard and tilt steering.
const BTNS = ['bL', 'bR', 'bGas', 'bBrake', 'bDrift'];
const keys = {}, pointers = new Map(), held = {};
const tilt = {value: 0, seen: false, listening: false};
const $ = id => document.getElementById(id);

function scan() {
  BTNS.forEach(id => held[id] = false);
  // Hit-test positions so a thumb can slide between buttons.
  for (const [x, y] of pointers.values()) {
    const el = document.elementFromPoint(x, y);
    if (el && BTNS.includes(el.id)) held[el.id] = true;
  }
  BTNS.forEach(id => $(id).classList.toggle('on', held[id]));
}
export function releaseAll() { pointers.clear(); for (const k in keys) keys[k] = false; scan(); }

export function initInput(isPlaying) {
  addEventListener('pointerdown', e => {
    if (!isPlaying() || !BTNS.includes(e.target.id)) return;
    e.preventDefault();
    if (e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]); scan();
  }, {passive: false});
  addEventListener('pointermove', e => { if (pointers.has(e.pointerId)) { pointers.set(e.pointerId, [e.clientX, e.clientY]); scan(); } });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { pointers.delete(e.pointerId); scan(); });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (isPlaying() && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
  });
  addEventListener('keyup', e => keys[e.code] = false);
}

function onTilt(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
  // Gravity's component along the screen's right-hand edge.
  const x = Math.cos(b) * Math.sin(g), y = -Math.sin(b);
  const a = (((screen.orientation ? screen.orientation.angle : window.orientation) || 0) + 360) % 360;
  const right = a === 90 ? -y : a === 270 ? y : a === 180 ? -x : x;
  const deg = Math.asin(Math.max(-1, Math.min(1, right))) * 180 / Math.PI;
  tilt.value = Math.sign(deg) * Math.max(0, Math.min(1, (Math.abs(deg) - 2.5) / 22));
  // On-screen arrows stay until the sensor actually reports.
  if (!tilt.seen) { tilt.seen = true; document.body.classList.add('tilt-ready'); }
}
// Call from a tap: iOS only shows the motion permission prompt then.
export function enableTilt(fail) {
  const D = window.DeviceOrientationEvent;
  if (!D) return fail('Tilt is not supported on this device.');
  const listen = () => { if (!tilt.listening) { addEventListener('deviceorientation', onTilt); tilt.listening = true; } };
  if (!D.requestPermission) return listen();
  const denied = () => fail('Motion access was denied, using buttons.');
  D.requestPermission().then(r => r === 'granted' ? listen() : denied()).catch(denied);
}

export function readInput(opt) {
  const digital = ((held.bR || keys.ArrowRight || keys.KeyD) ? 1 : 0) - ((held.bL || keys.ArrowLeft || keys.KeyA) ? 1 : 0);
  const brake = !!(held.bBrake || keys.ArrowDown || keys.KeyS);
  return {
    steer: digital || (opt.tilt ? tilt.value : 0),
    brake,
    gas: !brake && !!(opt.autoGas || held.bGas || keys.ArrowUp || keys.KeyW),
    drift: !!(held.bDrift || keys.Space || keys.ShiftLeft || keys.ShiftRight),
  };
}
