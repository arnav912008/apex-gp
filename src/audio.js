// All sound is synthesised, so there are no audio files to download.
let a = null;

export function initAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!a) {
    const ctx = new AC();
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noise; src.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(ctx.destination); src.start();
      return {f, g};
    };
    const engine = ctx.createGain(), filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900; engine.gain.value = 0;
    filter.connect(engine); engine.connect(ctx.destination);
    const oscs = [['sawtooth', 1], ['square', .5], ['sawtooth', 1.51]].map(([type, mult]) => {
      const o = ctx.createOscillator(); o.type = type; o.connect(filter); o.start(); return {o, mult};
    });
    a = {ctx, noise, engine, filter, oscs, squeal: loop('bandpass', 1200, 8), wind: loop('lowpass', 450, .7),
      rumble: loop('lowpass', 300, 1), insects: loop('bandpass', 5200, 12), gear: 0};
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  }
  a.ctx.resume();
}

export function suspendAudio() { if (a) a.ctx.suspend(); }

export function burst(from, to, dur, vol) {
  if (!a) return;
  const {ctx, noise} = a, t = ctx.currentTime;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = noise; f.type = 'lowpass';
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  src.connect(f); f.connect(g); g.connect(ctx.destination); src.start(t); src.stop(t + dur);
}

export function chime(notes) {
  if (!a) return;
  notes.forEach((freq, i) => {
    const o = a.ctx.createOscillator(), g = a.ctx.createGain(), t = a.ctx.currentTime + i * .14;
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, a.ctx.currentTime); g.gain.setValueAtTime(.14, t); g.gain.exponentialRampToValueAtTime(.001, t + .7);
    o.connect(g); g.connect(a.ctx.destination); o.start(t); o.stop(t + .7);
  });
}

export function updateSound(on, car, gas, season, night) {
  if (!a) return;
  const set = (p, v) => p.setTargetAtTime(v, a.ctx.currentTime, .06);
  const speed = Math.abs(car.u), top = [0, 14, 24, 34, 45, 56, 80];
  let gear = 1;
  while (gear < 6 && speed > top[gear]) gear++;
  const rpm = Math.max(0, Math.min(1, speed < 1 ? .05 : (speed - top[gear - 1] * .6) / (top[gear] - top[gear - 1] * .6)));
  for (const {o, mult} of a.oscs) set(o.frequency, (48 + rpm * 120 + gear * 6 + (car.drifting && gas ? 22 : 0)) * mult);
  set(a.filter.frequency, 500 + rpm * 1500 + (gas ? 500 : 0));
  set(a.engine.gain, on ? (gas ? .06 : .035) : 0);
  const slide = car.drifting ? Math.min(.14, Math.abs(car.slip) * .2) : car.braking && speed > 25 ? .05 : 0;
  set(a.squeal.g.gain, on && !car.offroad && season !== 'winter' ? slide : 0);
  set(a.squeal.f.frequency, 900 + speed * 8 + Math.random() * 200);
  set(a.wind.g.gain, on ? (speed / 62) ** 2 * .13 : 0);
  set(a.rumble.g.gain, on && speed > 3 ? (car.offroad ? .22 : season === 'winter' && car.drifting ? .15 : 0) : 0);
  // Cicadas on summer days, crickets on warm nights.
  const cicada = season === 'summer' && night < .5, cricket = night > .5 && season !== 'winter';
  const pulse = cicada ? .5 + .5 * Math.sin(a.ctx.currentTime * 3) : cricket ? (Math.sin(a.ctx.currentTime * 22) > .3 ? 1 : 0) : 0;
  set(a.insects.g.gain, on ? pulse * .02 : 0);
  set(a.insects.f.frequency, cicada ? 5200 : 4200);
  if (on && gear > a.gear && speed > 8) burst(2000, 250, .1, .1);
  a.gear = gear;
}
