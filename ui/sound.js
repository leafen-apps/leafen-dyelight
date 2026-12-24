// Every sound is made here as it plays: glass, water, bells. Nothing sounds
// until its person turns it on, and nothing is told by sound alone.
const notes = { R: 0, O: 1, Y: 2, G: 3, A: 4, B: 5, P: 6, K: 7, W: 8 };
const scale = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3, 784.0];   // five notes to the octave, so that any two agree

export function openSound() {
  let ctx, out, room, hiss, on = false;
  function begin() {
    if (ctx) return;
    ctx = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)();
    const press = ctx.createDynamicsCompressor(); press.threshold.value = -14; press.ratio.value = 6; press.release.value = 0.2;
    out = ctx.createGain(); out.gain.value = 0.55; out.connect(press).connect(ctx.destination);
    // The glasshouse answers a little.
    const long = ctx.sampleRate * 1.6, echo = ctx.createBuffer(2, long, ctx.sampleRate);
    for (const side of [0, 1]) { const data = echo.getChannelData(side); for (let at = 0; at < long; at++) data[at] = (Math.random() * 2 - 1) * (1 - at / long) ** 3.4; }
    room = ctx.createConvolver(); room.buffer = echo; const wet = ctx.createGain(); wet.gain.value = 0.16; room.connect(wet).connect(out);
    hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = hiss.getChannelData(0); for (let at = 0; at < data.length; at++) data[at] = Math.random() * 2 - 1;
  }
  const send = (node) => { node.connect(out); node.connect(room); };
  function tone(pitch, loud, { at = 0, long = 0.4, rise = 0.004, kind = "sine", to = pitch, slide = long } = {}) {
    const when = ctx.currentTime + at, wave = ctx.createOscillator(), level = ctx.createGain();
    wave.type = kind; wave.frequency.setValueAtTime(pitch, when); if (to !== pitch) wave.frequency.exponentialRampToValueAtTime(to, when + slide);
    level.gain.setValueAtTime(0, when); level.gain.linearRampToValueAtTime(loud, when + rise); level.gain.exponentialRampToValueAtTime(0.0004, when + long);
    wave.connect(level); send(level); wave.start(when); wave.stop(when + long + 0.02);
  }
  // Struck glass: a few partials that are no exact multiples.
  const glass = (pitch, loud, long, at = 0) => { for (const [times, part, last] of [[1, 1, 1], [2.76, 0.34, 0.6], [5.4, 0.16, 0.35], [8.9, 0.06, 0.2]]) tone(pitch * times, loud * part, { at, long: long * last, rise: 0.002 }); };
  function water(long, full, loud) {
    const when = ctx.currentTime + 0.10, source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), low = ctx.createBiquadFilter(), level = ctx.createGain();
    source.buffer = hiss; source.loop = true; band.type = "bandpass"; band.Q.value = 2.2; low.type = "lowpass"; low.frequency.value = 2600;
    band.frequency.setValueAtTime(420 + 300 * full, when); band.frequency.linearRampToValueAtTime(700 + 900 * full, when + long);   // a filling glass sings higher
    level.gain.setValueAtTime(0, when); level.gain.linearRampToValueAtTime(loud, when + 0.05); level.gain.setValueAtTime(loud, when + long); level.gain.linearRampToValueAtTime(0, when + long + 0.12);
    source.connect(band).connect(low).connect(level); send(level); source.start(when, Math.random()); source.stop(when + long + 0.2);
    for (let at = 0; at < long * 26; at++) { const pitch = (380 + 520 * full) * (0.8 + Math.random() * 0.8); tone(pitch, loud * 0.16 * Math.random(), { at: 0.1 + Math.random() * long, long: 0.07, to: pitch * 1.5, slide: 0.05 }); }
  }
  const plays = {
    lift: () => glass(1180 + Math.random() * 90, 0.035, 0.22),
    drop: () => { glass(620 + Math.random() * 40, 0.05, 0.14); tone(150, 0.10, { long: 0.09, to: 90 }); },
    pour: ({ count, full }) => water(0.10 + 0.15 * count, full, 0.20),
    mix: ({ mix }) => { const end = scale[notes[mix]]; tone(end * 0.75, 0.09, { at: 0.12, long: 0.9, rise: 0.05, to: end, slide: 0.5 }); tone(end * 1.5, 0.07, { at: 0.12, long: 0.9, rise: 0.05, to: end, slide: 0.5 }); },
    seal: ({ colour, order }) => { const pitch = scale[notes[colour] ?? 0]; glass(pitch * 2, 0.17, 1.5); if (order > 1) glass(pitch * 3, 0.05, 1.1, 0.09); tone(120, 0.12, { long: 0.12, to: 70 }); },
    refuse: () => { tone(196, 0.07, { long: 0.14, kind: "triangle" }); tone(175, 0.07, { at: 0.11, long: 0.18, kind: "triangle" }); },
    undo: () => tone(520, 0.05, { long: 0.24, to: 260, rise: 0.02 }),
    ring: ({ colour }) => glass(scale[notes[colour] ?? 0] * 2, 0.10, 1.6),
    end: ({ count, best }) => { const at = 0.07 * count + 0.12; [1, 1.25, 1.5, 2].forEach((times, index) => glass(261.6 * times, 0.09, 2.6, at + index * 0.05)); if (best) [2.5, 3, 4, 5].forEach((times, index) => glass(261.6 * times, 0.05, 1.8, at + 0.35 + index * 0.09)); },
  };
  return {
    turn(yes) { on = yes; if (yes) { begin(); void ctx.resume(); } else void ctx?.suspend(); },
    play(name, told = {}) { if (on && ctx?.state === "running" && !document.hidden) plays[name]?.(told); },
    hush(yes) { if (ctx && on) void (yes ? ctx.suspend() : ctx.resume()); },
  };
}
