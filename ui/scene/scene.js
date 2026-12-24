// The room, the planks and the glasses on them: what stands where, what moves,
// and drawing all of it. It is told what happened (a pour, a refusal, an undo)
// and shows it; the rules are elsewhere and never wait for it.
import { CUP, sealed as isSealed } from "../rules.js";
import { MEASURE, borderOf, leanOf, levelOf, shapeOf } from "./water.js";
import * as shaders from "./shaders.js";

const rgb = (hex) => [16, 8, 0].map((shift) => (hex >> shift & 255) / 255);
export const HUES = { R: 0xf23048, Y: 0xffc21f, B: 0x1f5cff, O: 0xff7416, G: 0x1fc46a, P: 0xa65cff, K: 0xff8cc6, A: 0x43dcee, W: 0xe2dccb };
const hues = Object.fromEntries(Object.entries(HUES).map(([name, hex]) => [name, rgb(hex)]));
const marks = { R: [0, 9], Y: [1, 9], B: [2, 9], O: [0, 1], G: [1, 2], P: [0, 2], K: [6, 9], A: [7, 9], W: [8, 9] };
const order = "RYBOGPKAW";
const black = [0, 0, 0];

const ease = {
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2,
  back: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
};
const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const mixed = (a, b, t) => a + (b - a) * t;

// A glass's water as layers: { colour, amount }, or while two inks turn into
// one { colour, amount, from, into, mixed }.
function layersOf({ water }) {
  const layers = [];
  for (const colour of water) {
    if (layers.at(-1)?.colour === colour) layers.at(-1).amount++;
    else layers.push({ colour, amount: 1 });
  }
  return layers;
}
const amountOf = (layers) => layers.reduce((sum, each) => sum + each.amount, 0);

export function openScene(canvas, { onSound = () => {} } = {}) {
  let gl, programs, quad, sparkBuffer, sparkArray, backdrop = null;
  let calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener?.("change", (event) => { calm = event.matches; });

  // ————— the graphics card
  const pictures = {};       // name: { image, texture, wide, high }
  function compile(kind, text) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  function program(vertex, fragment) {
    const made = gl.createProgram();
    gl.attachShader(made, compile(gl.VERTEX_SHADER, vertex)); gl.attachShader(made, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(made));
    const at = {};
    for (let index = 0; index < gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS); index++) {
      const { name } = gl.getActiveUniform(made, index);
      at[name.replace("[0]", "")] = gl.getUniformLocation(made, name);
    }
    return { made, at };
  }
  function start() {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" });
    if (!gl) return false;
    programs = {
      room: program(shaders.quadVertex, shaders.roomFragment), glass: program(shaders.quadVertex, shaders.glassFragment),
      stream: program(shaders.quadVertex, shaders.streamFragment), soft: program(shaders.quadVertex, shaders.softFragment),
      picture: program(shaders.quadVertex, shaders.pictureFragment), plug: program(shaders.quadVertex, shaders.plugFragment),
      drop: program(shaders.quadVertex, shaders.dropFragment), rose: program(shaders.quadVertex, shaders.roseFragment), plain: program(shaders.quadVertex, shaders.plainFragment), spark: program(shaders.sparkVertex, shaders.sparkFragment),
    };
    backdrop = null;
    quad = gl.createVertexArray(); gl.bindVertexArray(quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    sparkArray = gl.createVertexArray(); gl.bindVertexArray(sparkArray);
    sparkBuffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 700 * 32, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const each of Object.values(pictures)) if (each.image.complete && each.image.naturalWidth) upload(each);
    return true;
  }
  function upload(each) {
    each.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, each.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, each.image);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    each.wide = each.image.naturalWidth; each.high = each.image.naturalHeight;
  }
  /** Reads a picture once; what is drawn waits for none of them. */
  function picture(name) {
    if (pictures[name]) return pictures[name].texture ? pictures[name] : null;
    const image = new Image();
    const each = pictures[name] = { image, texture: null };
    image.crossOrigin = "anonymous";
    image.onload = () => { if (gl && !gl.isContextLost()) upload(each); };
    image.src = `./art/${name}.webp`;
    return null;
  }
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { for (const each of Object.values(pictures)) each.texture = null; start(); });

  // ————— where things stand
  let view = { wide: 1, high: 1, ratio: 1 }, unit = 40, planks = [];
  let glasses = [], ops = [], sparks = [], motes = [], pools = [];
  let time = 0, day = 0, dayTo = 0, patterns = 0, feast = 0, feastTo = 0, feastAt = 9, prism = 0, dim = 0, dimTo = 0, titled = 0, titledTo = 0, rose = 0, roseTo = 0, roseAt = 0, lastSealed = null, glintAt = 5, drift = [0, 0], driftTo = [0, 0];
  let feastHues = [], frameTimes = [], slow = 0, area = null, areaTo = null, shown = 1, hope = 0, shelves = 1, mood = [0, 0, 0, 0], moodTo = [0, 0, 0, 0];

  function resize() {
    const { clientWidth: wide, clientHeight: high } = canvas;
    if (!wide || !high) return;
    const ratio = Math.min(devicePixelRatio || 1, [2, 1.5, 1.15][slow]);
    view = { wide, high, ratio };
    canvas.width = Math.round(wide * ratio); canvas.height = Math.round(high * ratio);
    if (motes.length === 0) motes = Array.from({ length: 34 }, () => ({ x: Math.random(), y: Math.random(), size: 1.5 + Math.random() ** 2 * 6, phase: Math.random() * 9, pace: 0.4 + Math.random() }));
    place();
  }

  // Up to five stand on one plank; more stand on one or two, as they come out larger. The area is what the words and
  // buttons leave free.
  function place() {
    if (!area || glasses.length === 0) return;
    const gap = 0.36, wideOf = (row) => row.reduce((sum, each) => sum + each.shape.half * 2 + gap, gap);
    const highOf = (row) => Math.max(...row.map((each) => each.shape.height));
    const { left, top, width, height } = area;
    const lift = 1.34, below = 0.5, between = 1.42;
    const highsOf = (rows) => rows.reduce((sum, row) => sum + highOf(row), 0) + lift + below + between * (rows.length - 1);
    const unitOf = (rows) => Math.min(width / Math.max(...rows.map(wideOf), 4.4), height / highsOf(rows), area.most ?? 74);
    const half = Math.ceil(glasses.length / 2), one = [glasses], two = [glasses.slice(0, half), glasses.slice(half)];
    const rows = glasses.length <= 5 || unitOf(one) >= unitOf(two) ? one : two, highs = highsOf(rows);
    unit = unitOf(rows); shelves = rows.length;
    const wasted = height - highs * unit;
    let y = top + wasted * 0.5 + lift * unit;
    planks = [];
    for (const row of rows) {
      y += highOf(row) * unit;
      const spare = Math.min((width - wideOf(row) * unit) / (row.length + 1), unit * 0.5);
      let x = left + (width - wideOf(row) * unit - spare * (row.length - 1)) / 2 + gap * unit;
      for (const each of row) {
        each.home = { x: x + each.shape.half * unit, y };
        x += (each.shape.half * 2 + gap) * unit + spare;
        if (each.x === undefined) { each.x = each.home.x; each.y = each.home.y; }
        if (!each.busy) { each.x = each.home.x; each.y = each.home.y - each.raised * unit; }
      }
      planks.push(y);
      y += between * unit;
    }
  }

  function makeGlass(glass, index) {
    return { index, shape: shapeOf(glass.holds), holds: glass.holds, layers: layersOf(glass), x: undefined, y: undefined, angle: 0,
      raised: 0, raisedTo: 0, raisedPace: 0, slope: 0, slopePace: 0, ripple: 0, phase: Math.random() * 6, seed: Math.random() * 20,
      sealed: isSealed(glass), stopper: isSealed(glass) ? 1 : 0, flash: 0, seal: isSealed(glass) ? 1 : 0, cue: 0, cueTo: 0, cueColour: "W", drop: 0, dropTo: 0, dropOf: null, pullX: 0, pullY: 0, pullTo: [0, 0], size: 1, hit: 0, hitTo: 0, hitX: 0, glint: 0, sway: 0, squash: 0, shake: 0, hop: 0, busy: false, wasX: 0 };
  }

  /** Puts a whole puzzle out, with nothing moving but its settling. */
  function set(puzzle, { arrive = true } = {}) {
    ops = []; sparks = []; pools = [];
    if (areaTo) area = { ...areaTo };
    glasses = puzzle.map(makeGlass);
    place();
    if (arrive && !calm) for (const each of glasses) { each.appear = -each.index * 0.035; each.slopePace = (Math.random() - 0.5) * 2; each.ripple = 0.02; }
    rose = roseTo = 0; feastTo = 0; feast = 0; prism = 0; dimTo = 0; lastSealed = null;
  }

  // ————— what happens
  const find = (index) => glasses[index];
  const splash = (each, strength, side = 0) => { each.ripple = Math.min(0.05, each.ripple + 0.022 * strength); each.slopePace += side * strength; };
  function spray(x, y, colour, count, { speed = 90, up = 60, size = 7, life = 0.9, heavy = 160, spread = 6 } = {}) {
    if (calm) count = Math.ceil(count / 4);
    for (let made = 0; made < count && sparks.length < 500; made++) {
      const angle = Math.random() * Math.PI * 2, pace = Math.random() * speed;
      sparks.push({ x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, dx: Math.cos(angle) * pace, dy: Math.sin(angle) * pace - Math.random() * up, size: size * (0.5 + Math.random()), hue: hues[colour] ?? hues.W, life: 0, long: life * (0.6 + 0.6 * Math.random()), heavy });
    }
  }
  const surface = (each) => each.y - (each.layers.length ? levelOf(each.shape, amountOf(each.layers), 0) : 0.1) * unit;

  function lift(index) { const each = find(index); if (!each) return; each.raisedTo = 0.45; each.squash = 0.7; splash(each, 1.3, Math.random() < 0.5 ? 2.2 : -2.2); onSound("lift", index); }
  function drop(index, quiet = false) { const each = find(index); if (!each) return; each.raisedTo = 0; if (!quiet) onSound("drop", index); }
  function cue(list) {
    for (const each of glasses) each.cueTo = each.dropTo = 0;
    for (const { index, colour, soft, mix, from, under } of list) {
      const each = find(index); if (!each) continue;
      each.cueTo = soft ? 0.4 : 1; each.cueColour = colour;
      if (mix) { if (each.dropOf?.colour !== colour) each.drop = 0; each.dropTo = 1; each.dropOf = { colour, from, under }; }      // what the two would turn into
    }
  }
  /** Moves a glass held by a finger along with it. */
  function pull(index, x, y) { const each = find(index); if (each) each.pullTo = [x, y]; }
  function refuse(index) { const each = find(index); if (!each) return; each.shake = 1; splash(each, 0.7, 1); onSound("refuse"); }

  /** Shows a pour the rules have made already: `count` measures of `colour`, into `mix` where two met. */
  function pour({ from, to, count, colour, mix, after, landed }) {
    ops.push({ kind: "pour", landed, from: find(from), to: find(to), count, colour, mix, after, at: 0, step: "", quick: 1 });
  }
  /** Runs a pour backwards. `before` is how the two glasses stood ahead of it. */
  function unpour({ from, to, before, colour, quick = 1, landed, inTurn = false }) {
    ops.push({ kind: "back", landed, inTurn, from: find(from), to: find(to), before, colour, at: 0, quick });
  }

  function runOps(passed) {
    const taken = new Set();
    for (const op of [...ops]) {
      const free = !taken.has(op.from) && !taken.has(op.to) && !(op.inTurn && taken.size);
      if (!free) { for (const other of ops) { if (other === op) break; if ([other.from, other.to].some((each) => each === op.from || each === op.to)) other.quick = Math.max(other.quick, 2.6); } }
      taken.add(op.from); taken.add(op.to);
      if (!free) continue;
      op.from.busy = op.to.busy = true;
      op.at += passed * op.quick * (calm ? 1.6 : 1);
      if (op.kind === "pour") runPour(op); else runBack(op);
      if (op.done) { ops.splice(ops.indexOf(op), 1); op.from.busy = op.to.busy = false; }
    }
  }

  const goTime = 0.25, drawBack = 0.08, backTime = 0.27, fallTime = 0.07;
  const flowOf = (count) => 0.14 + 0.11 * count;
  function runPour(op) {
    const { from, to, count, colour, mix } = op, flow = flowOf(count);
    if (!op.step) {
      op.step = "going";
      from.raisedTo = 0; from.cueTo = to.cueTo = 0;
      op.sx = from.x; op.sy = from.y; op.sa = from.angle; from.pullX = from.pullY = 0; from.pullTo = [0, 0];
      op.held = amountOf(from.layers); op.had = amountOf(to.layers);
      const long = (from.shape.height + 0.12) * unit, spare = (side) => (side > 0 ? to.home.x : view.wide - to.home.x) - 5;
      const fits = (side) => spare(side) > long;
      op.side = from.home.x < to.home.x ? 1 : from.home.x > to.home.x ? -1 : to.home.x > view.wide / 2 ? 1 : -1;
      if (!fits(op.side) && spare(-op.side) > spare(op.side) + unit) op.side *= -1;
      op.small = clamp(spare(op.side) / long, 0.72, 1);          // where there is no room to lie down, it pours from a little farther off
      from.front = true;
      onSound("go");
    }
    const left = op.held - count;
    const leanAt = (poured) => leanOf(from.shape, Math.max(0.02, op.held - poured));
    const poured = clamp((op.at - goTime) / flow) * count;
    const lip = { x: to.home.x, y: to.home.y - (to.shape.height + 0.30) * unit };
    // The glass turns about the lip it pours over.
    const standAt = ({ x, y }, angle) => {
      const sin = Math.sin(angle), cos = Math.cos(angle), px = op.side * from.shape.half * unit * from.size, py = -from.shape.height * unit * from.size;
      return { x: x - (px * cos - py * sin), y: y - (px * sin + py * cos) };
    };
    const stand = (angle) => standAt({ x: lip.x - op.side * 0.10 * unit, y: lip.y }, angle);
    if (op.at < goTime) {
      // Its lip leads, and the rest of it follows.
      const t = ease.inOut(clamp((op.at - drawBack) / (goTime - drawBack))), back = op.at < drawBack * 2 ? Math.sin(op.at / (drawBack * 2) * Math.PI) * 0.055 * -op.side : 0, angle = back + mixed(op.sa, op.side * leanAt(0), t * t), s = { x: mixed(op.sx + op.side * from.shape.half * unit, lip.x - op.side * 0.10 * unit, t), y: mixed(op.sy - from.shape.height * unit, lip.y, t) - Math.sin(t * Math.PI) * unit * 0.25 };
      from.angle = angle; from.size = mixed(1, op.small, t); Object.assign(from, standAt(s, angle));
    } else if (op.at < goTime + flow) {
      from.angle = op.side * leanAt(poured); Object.assign(from, stand(from.angle));
      if (op.step === "going") { op.step = "pouring"; onSound("pour", { count, full: (op.had + count) / to.holds, holds: to.holds }); if (mix) onSound("mix", { colour, mix }); }
    }
    // What left one glass, and what reached the other a moment later.
    if (op.at >= goTime && !op.moved) {
      setTop(from, op.held - poured, colour);
      const come = clamp((op.at - goTime - fallTime) / flow) * count;
      op.come = come;
      if (come > 0 && !op.crowned) { op.crowned = true; to.hit = 0.17; splash(to, 1.5, op.side * 0.8); spray(to.x, surface(to) - unit * 0.05, colour, 6, { speed: 70, up: 150, size: 5.5, life: 0.5, heavy: 560, spread: unit * 0.35 }); }
      if (mix) {
        if (!op.ink && come > 0) {
          const under = to.layers.at(-1);
          under.amount -= count; if (under.amount < 0.01) to.layers.pop();
          op.ink = { colour: mix, amount: count, from: under.colour, into: colour, mixed: 0, grows: true };
          to.layers.push(op.ink);
        }
        if (op.ink) { op.ink.amount = count + come; op.ink.mixed = 0.42 * come / count; }
      } else if (come > 0) {
        if (to.layers.at(-1)?.colour !== colour || to.layers.at(-1).mixed < 1) { if (!op.own) { op.own = { colour, amount: 0 }; to.layers.push(op.own); } }
        op.own ??= to.layers.at(-1); op.start ??= op.own.amount; op.own.amount = op.start + come;
      }
      to.hitTo = come > 0 && come < count ? 0.15 : 0;
      if (come > 0 && come < count && op.at - (op.rung ?? -1) > 0.10) { op.rung = op.at; pools.push({ x: to.x, y: surface(to), colour: "W", size: to.shape.half * 1.68, life: 0, long: 0.34, kind: 3 }); } to.hitX = op.side * -0.02;
      if (come > 0 && come < count) { to.ripple = Math.min(0.034, to.ripple + 0.004); if (Math.random() < 0.5) spray(to.x, surface(to) - unit * 0.04, mix || colour, 1, { speed: 46, up: 95, size: 4.5, life: 0.45, heavy: 420, spread: unit * 0.4 }); }
      if (come >= count) { op.moved = true; if (op.ink) op.ink.grows = false; splash(to, 1.4, op.side * 0.9); to.hitTo = 0; }
    }
    if (op.at >= goTime + flow) {
      if (op.step !== "back") {
        op.step = "back";
        // The last of it falls as two drops.
        for (const wait of [0, 0.07]) sparks.push({ x: lip.x, y: lip.y + 0.1 * unit, dx: op.side * 6, dy: 60, size: unit * (wait ? 0.13 : 0.18), hue: hues[colour], life: -wait, long: 0.20, heavy: 1500 });
        op.ba = from.angle; op.bt = op.at; }
      const t = clamp((op.at - op.bt) / backTime), s = ease.inOut(t);
      from.angle = mixed(op.ba, 0, ease.out(t)); from.size = mixed(op.small, 1, s);
      Object.assign(from, standAt({ x: mixed(lip.x - op.side * 0.10 * unit, from.home.x + op.side * from.shape.half * unit, s), y: mixed(lip.y, from.home.y - from.shape.height * unit, s) - Math.sin(t * Math.PI) * unit * 0.12 }, from.angle));
      if (s > 0.55) from.y = Math.min(from.y, from.home.y);          // its foot never goes through the wood
      if (op.moved && !op.ended) { op.landed?.(); op.ended = true; if (!mix) to.layers = tidy(layersOf(op.after.to)); setTop(from, left, colour); if (op.after.sealed) stop(to); }
      if (t >= 1 && op.moved) { op.done = true; from.front = false; from.angle = 0; from.slopePace += op.side * 1.6; splash(from, 0.9); from.squash = 0.8; from.raisedPace = 0.75;
        for (const step of [-1, 1]) { const other = glasses[from.index + step]; if (other && Math.abs(other.home.y - from.home.y) < 4) splash(other, 0.7, step * 0.7); } onSound("drop"); }
    }
    op.streamed = op.at > goTime && op.at < goTime + flow + fallTime + 0.05
      ? { x: lip.x, top: lip.y + 0.02 * unit, bottom: surface(to), head: clamp((op.at - goTime) / fallTime), tail: clamp((op.at - goTime - flow) / (fallTime + 0.05)), colour, side: op.side, count } : null;
  }
  const tidy = (layers) => layers;
  function setTop(each, amount, colour) {
    let over = amountOf(each.layers) - amount;
    while (over > 0.0001 && each.layers.length) {
      const top = each.layers.at(-1), off = Math.min(over, top.amount);
      top.amount -= off; over -= off;
      if (top.amount < 0.004) each.layers.pop(); else break;
    }
  }
  // Each colour's sparks have a way of their own: embers rise, leaves drift, drops fall.
  const ways = { R: { heavy: -70, life: 1.5, speed: 60 }, G: { heavy: 26, life: 2, speed: 120, up: 60 }, B: { heavy: 330, life: 0.9, up: 210 }, P: { speed: 190, up: 20, heavy: 0, life: 0.6 }, A: { heavy: 240, up: 190 }, K: { heavy: 18, life: 2.1, speed: 80, up: 70 }, Y: { speed: 150, heavy: 0, life: 0.9, up: 40 }, W: { heavy: -20, life: 1.9, speed: 50 } };
  function stop(each) { each.sealed = true; each.stopAt = -0.10; }

  function runBack(op) {
    const { from, to, before } = op, long = 0.36;
    if (!op.step) {
      op.step = "back";
      op.fromWas = from.layers.map((each) => ({ ...each })); op.toWas = to.layers.map((each) => ({ ...each }));
      op.fromTo = amountOf(layersOf(before.from)); op.toTo = amountOf(layersOf(before.to));
      op.fromHad = amountOf(op.fromWas); op.toHad = amountOf(op.toWas);
      from.raisedTo = to.raisedTo = 0; to.sealed = false; to.stopAt = undefined; to.stopper = 0; to.seal = 0;
      from.layers = layersOf(before.from); to.layers = layersOf(before.to);
      onSound("undo");
      for (let made = 0; made < (calm ? 4 : 30); made++) {
        const part = made / 30, y0 = surface(to), y1 = surface(from);
        sparks.push({ arc: [to.x, y0, from.x, y1], x: to.x, y: y0, dx: 0, dy: 0, size: unit * 0.26 * (1.2 - 0.5 * part), hue: hues[op.colour] ?? hues.W, life: -part * 0.16, long: 0.20, heavy: 0 });
      }
    }
    const t = ease.inOut(clamp(op.at / long));
    from.layers = scaled(layersOf(before.from), mixed(op.fromHad, op.fromTo, t));
    to.layers = scaled(layersOf(before.to), op.toTo).length || op.toTo > 0 ? grown(layersOf(before.to), mixed(op.toHad, op.toTo, t)) : grown(op.toWas, mixed(op.toHad, 0, t));
    if (op.at >= long) { from.layers = layersOf(before.from); to.layers = layersOf(before.to); splash(from, 0.8, 0.6); splash(to, 0.8, -0.6); op.done = true; op.landed?.(); }
  }
  // The first so many measures of some layers.
  function scaled(layers, amount) {
    const cut = []; let left = amount;
    for (const each of layers) { if (left <= 0.004) break; cut.push({ ...each, amount: Math.min(each.amount, left) }); left -= each.amount; }
    return cut;
  }
  function grown(layers, amount) {
    const cut = scaled(layers, amount), had = amountOf(cut);
    if (amount > had + 0.004 && cut.length) cut[cut.length - 1] = { ...cut.at(-1), amount: cut.at(-1).amount + amount - had };
    return cut;
  }

  function settle(each, passed) {
    // Being held up, with a little too far and back.
    const heavy = 1 - 0.07 * Math.min(6, amountOf(each.layers));      // a full glass comes up slower than an empty one
    each.raisedPace += ((each.raisedTo - each.raised) * 700 * heavy - each.raisedPace * 34) * passed;
    each.raised += each.raisedPace * passed;
    if (!each.busy) {
      each.pullX += (each.pullTo[0] - each.pullX) * Math.min(1, passed * 22); each.pullY += (each.pullTo[1] - each.pullY) * Math.min(1, passed * 22);
      each.x = (each.home?.x ?? 0) + each.pullX; each.y = (each.home?.y ?? 0) - (each.raised + each.sway * 0.03 * Math.sin(time * 2.6 + 1)) * unit + each.pullY;
    }
    // The water swings as its glass moves, and comes to rest.
    const moved = clamp((each.x - each.wasX) / unit, -0.12, 0.12); each.wasX = each.x;
    each.slopePace += (-each.slope * 150 - each.slopePace * 5.2) * passed - moved * 7;
    each.slope = clamp(each.slope + each.slopePace * passed, -0.30, 0.30);
    each.hit += (each.hitTo - each.hit) * Math.min(1, passed * (each.hitTo ? 16 : 7));
    if (each.glint > 0) { each.glint += passed / (each.flash > 0.02 ? 0.55 : 1.5); if (each.glint > 1) each.glint = 0; }
    // Held up, it isn't quite still.
    each.sway += ((each.raisedTo > 0 && !each.busy && !calm ? 1 : 0) - each.sway) * Math.min(1, passed * 4);
    if (!each.busy) each.angle = each.sway * 0.012 * Math.sin(time * 2.6);
    each.ripple *= Math.exp(-passed * 2.6); each.phase += passed * 15;
    each.flash *= Math.exp(-passed * 4.5); each.squash *= Math.exp(-passed * 11);
    each.shake = Math.max(0, each.shake - passed / 0.30);
    each.cue += (each.cueTo - each.cue) * Math.min(1, passed * 14);
    each.drop += (each.dropTo - each.drop) * Math.min(1, passed * (each.dropTo ? 7 : 16));
    if (each.hop > 0) each.hop = Math.max(0, each.hop - passed / 0.5);
    if (each.appear !== undefined) { each.appear += passed / 0.42; if (each.appear >= 1) each.appear = undefined; }
    for (const layer of each.layers) if (layer.mixed !== undefined && !layer.grows) {
      layer.mixed += passed / (ops.some((op) => !op.step && (op.from === each || op.to === each)) ? 0.15 : 1.2);
      if (layer.mixed >= 1) {
        const at = each.layers.indexOf(layer), under = each.layers[at - 1];
        delete layer.mixed; delete layer.from; delete layer.into;
        if (under?.colour === layer.colour) { under.amount += layer.amount; each.layers.splice(at, 1); }
        each.flash = Math.max(each.flash, 0.9); splash(each, 0.8);
        pools.push({ of: each, x: each.x, y: each.y - 0.02 * unit, colour: layer.colour, size: 2.6, life: 0, long: 0.8, kind: 0 });
        spray(each.x, surface(each), layer.colour, 14, { speed: 44, up: 90, size: 6, heavy: 40, spread: unit * 0.5 });
        break;
      }
    }
    if (each.stopAt !== undefined) {
      if (each.stopAt < 0 && each.layers.some((layer) => layer.mixed !== undefined)) return;
      const was = each.stopAt; each.stopAt += passed;
      if (was < 0.001 && !each.gathered && was >= -0.10) {
        // Motes of its water's light come together above it, and are the stone.
        each.gathered = true; const up = each.y - (each.shape.height + 1.1) * unit, colour = each.layers.at(-1)?.colour;
        if (!calm) for (let made = 0; made < 16; made++) { const way = Math.random() * Math.PI * 2, far = (0.9 + Math.random() * 0.9) * unit; sparks.push({ to: [each.x, up], from: [each.x + Math.cos(way) * far, up + Math.sin(way) * far], x: each.x, y: up, dx: 0, dy: 0, size: 5 + Math.random() * 6, hue: hues[colour], life: -Math.random() * 0.08, long: 0.22, heavy: 0 }); }
      }
      if (was < 0 && each.stopAt >= 0) each.flash = Math.max(each.flash, 0.7);
      each.stopper = each.stopAt < 0 ? 0 : each.stopAt < 0.16 ? 0.001 + 0.20 * each.stopAt / 0.16 : 0.20 + 0.80 * clamp((each.stopAt - 0.16) / 0.15) ** 2;      // it waits a moment, then drops
      if (each.stopAt >= 0.31) {
        each.gathered = false;
        lastSealed = each; each.glint = 0.001;
        each.stopAt = undefined; each.stopper = 1; each.squash = 1; each.flash = 1.15; splash(each, 1.6, 0.6); each.hit = 0.09; each.hitX = 0;
        const colour = each.layers.at(-1)?.colour ?? "W", done = glasses.filter((other) => other.sealed).length, big = each.holds > 4 ? 1.35 : 1;
        pools.push({ of: each, x: each.x, y: each.y, colour, size: (6 + 0.9 * done) * big, life: 0, long: 0.85, kind: 1 }, { of: each, x: each.x, y: each.y, colour, size: 3.4, life: 0, long: 0.7, kind: 0 });
        spray(each.x, each.y - each.shape.height * unit, colour, Math.round((18 + 4 * done) * big), { speed: 95, up: 110 + 8 * done, size: 8, life: 1.1, heavy: 90, spread: unit * 0.6, ...ways[colour] });
        for (const other of glasses) if (other !== each && Math.abs((other.home?.y ?? 0) - each.home.y) < 4) setTimeout(() => { splash(other, 1.2, Math.sign(other.x - each.x) * 1.5); other.squash = Math.max(other.squash, 0.4); other.flash = Math.max(other.flash, 0.14); }, Math.abs(other.x - each.x) / unit * 55);
        onSound("seal", { colour, order: glasses.filter((other) => other.sealed).length });
      }
    }
    each.seal += ((each.sealed && each.stopper >= 1 ? 1 : 0) - each.seal) * Math.min(1, passed * 5);
  }

  /** The end of a puzzle: the glasses ring one after another, and the room answers. */
  function finale({ lights = 1, day: ofDay = false } = {}) {
    const best = lights === 3;
    // A breath of dark, then from the last one outwards.
    const from = lastSealed?.home ?? { x: view.wide / 2, y: 0 }, away = (each) => Math.hypot(each.home.x - from.x, each.home.y - from.y);
    const full = glasses.filter((each) => each.sealed).sort((a, b) => away(a) - away(b));
    dimTo = 1; dim = 1;
    feastHues = [...new Set(full.map((each) => each.layers[0]?.colour).filter(Boolean))];
    const pace = Math.min(90, 560 / Math.max(1, full.length)), hush = calm ? 0 : 180;
    setTimeout(() => { dimTo = 0; feastTo = 1; feastAt = 0; }, hush);
    full.forEach((each, index) => setTimeout(() => {
      const colour = each.layers[0]?.colour ?? "W";
      each.flash = 1.3; each.hop = 1; splash(each, 1.4, index % 2 ? 1 : -1);
      pools.push({ of: each, x: each.x, y: each.y, colour, size: 2.1, life: 0, long: 1.7, kind: 2, high: 4 + 1.6 * lights }, { of: each, x: each.x, y: each.y, colour, size: 3.4, life: 0, long: 1.2, kind: 0 });
      spray(each.x, each.y - each.shape.height * unit, colour, 8 + 8 * lights, { speed: 110, up: 190, size: 8, life: 1.7, heavy: 60, spread: unit * 0.5 });
      onSound("ring", { index, colour });
    }, hush + pace * index));
    // Near the fewest, the row rings once more, backwards.
    if (lights >= 2) [...full].reverse().forEach((each, index) => setTimeout(() => { each.hop = 1; each.flash = 0.9; }, hush + pace * full.length + 220 + 40 * index));
    rose = 0; roseTo = 0; if (best) setTimeout(() => { roseTo = 1; roseAt = 0; }, hush + pace * full.length + 380);
    // The prism's light goes over the room for the fewest pours, and once for every day's puzzle.
    if (best || ofDay) setTimeout(() => { prism = 0.001; }, hush + pace * full.length + 260);
    if (best && ofDay) setTimeout(() => { prism = 0.001; }, hush + pace * full.length + 1200);
    onSound("end", { count: full.length, best, colours: full.map((each) => each.layers[0]?.colour) });
  }

  // ————— drawing
  const use = (name) => { const { made, at } = programs[name]; gl.useProgram(made); gl.uniform2f(at.uView, view.wide, view.high); return at; };
  const box = (at, x, y, wide, high, turn = 0, cx = 0, cy = 0) => { gl.uniform4f(at.uBox, x, y, wide, high); gl.uniform4f(at.uTurn, cx, cy, Math.sin(turn), Math.cos(turn)); };
  const paint = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const bind = (each) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, each?.texture ?? blank()); };
  let blankTexture, blankFor;
  function blank() {
    if (blankFor === gl && blankTexture && gl.isTexture(blankTexture)) return blankTexture;
    blankTexture = gl.createTexture(); blankFor = gl; gl.bindTexture(gl.TEXTURE_2D, blankTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return blankTexture;
  }
  const wideRoom = () => view.wide > view.high * 1.05;
  const roomPicture = () => picture(`room-${dayTo > 0.5 ? "day" : "night"}-${wideRoom() ? "wide" : "tall"}`);
  // Where the window's bars stand across the two pictures.
  const bars = [[-0.12, 0.079, 0.276, 0.503, 0.733, 0.945, 1.15], [-0.06, 0.043, 0.144, 0.246, 0.349, 0.450, 0.551, 0.651, 0.755, 0.858, 0.961, 1.06]].map((each) => new Float32Array(each));
  const glowAt = new Float32Array(48), glowHue = new Float32Array(36);
  function lightRoom(at) {
    let count = 0;
    if (slow < 2) for (const each of glasses) if (each.layers.length && count < 12 && each.appear === undefined) {
      const top = each.layers.at(-1), amount = amountOf(each.layers), size = 0.16 + 0.05 * amount;
      glowAt.set([each.x / view.wide, (each.y - unit * amount * 0.45) / view.high, size * unit * 5.2 / view.high, 0.16 + 0.10 * each.seal + 0.42 * Math.min(1.3, each.flash) + 0.14 * clamp(each.raised * 2)], count * 4);
      glowHue.set(hues[top.colour], count * 3); count++;
    }
    gl.uniform1i(at.uGlowCount, count); if (count) { gl.uniform4fv(at.uGlow, glowAt); gl.uniform3fv(at.uGlowHue, glowHue); }
  }
  function fitOf(each) {
    if (!each) return [1, 1];
    const have = each.wide / each.high, want = view.wide / view.high;
    return want > have ? [1, have / want] : [want / have, 1];
  }

  // On a dense screen the room, which is soft, is drawn with fewer points than the glasses.
  function farRoom() {
    if (view.ratio < 1.4) return null;
    const wide = Math.round(canvas.width * 0.6), high = Math.round(canvas.height * 0.6);
    if (!backdrop || backdrop.wide !== wide || backdrop.high !== high) {
      if (backdrop) { gl.deleteTexture(backdrop.texture); gl.deleteFramebuffer(backdrop.frame); }
      const texture = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
      const frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      backdrop = { texture, frame, wide, high };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, backdrop.frame); gl.viewport(0, 0, backdrop.wide, backdrop.high);
    return backdrop;
  }

  const levels = new Float32Array(8), bases = new Float32Array(24), froms = new Float32Array(24), intos = new Float32Array(24), howMixed = new Float32Array(8), ids = new Int32Array(16);
  function drawGlass(each, at, mirror = 0) {
    const { shape } = each, size = each.appear !== undefined ? ease.back(clamp(each.appear)) : 1;
    if (each.appear !== undefined && each.appear <= 0) return;
    const count = Math.min(8, each.layers.length), angle = each.angle;
    let sum = 0;
    for (let index = 0; index < count; index++) {
      const layer = each.layers[index]; sum += layer.amount;
      bases.set(hues[layer.colour], index * 3); froms.set(hues[layer.from ?? layer.colour], index * 3); intos.set(hues[layer.into ?? layer.colour], index * 3);
      howMixed[index] = layer.mixed ?? 1; ids[index * 2] = marks[layer.colour][0]; ids[index * 2 + 1] = marks[layer.colour][1];
    }
    if (count) {
      const surface = levels[count - 1] = levelOf(shape, sum, -angle);
      let under = 0;
      for (let index = 0; index < count - 1; index++) { under += each.layers[index].amount; levels[index] = Math.abs(angle) < 0.02 ? levelOf(shape, under, -angle) : borderOf(shape, under, -angle, -angle * 0.5, surface); }
    }
    const u = unit * (0.9 + 0.1 * size) * each.size, wideBy = 1 + each.squash * 0.022, highBy = 1 - each.squash * 0.03 + (each.hop > 0 ? Math.sin(each.hop * Math.PI) * 0.02 : 0);
    const pad = 0.62, wide = shape.half * 2 + pad * 2, high = shape.height + pad * 2;
    const shake = each.shake > 0 && !calm ? Math.sin((1 - each.shake) * Math.PI * 4) * each.shake * 0.10 : 0;
    const x = each.x, y = each.y - (each.hop > 0 && !calm ? Math.sin((1 - each.hop) * Math.PI) * unit * 0.14 : 0) + (1 - size) * unit * 0.5;
    if (mirror) box(at, x - wide / 2 * u, y - pad * u * 0.4 + 0.02 * unit, wide * u, high * u * 0.4, 0, x, y);
    else box(at, x - wide / 2 * u * wideBy, y - (shape.height + pad) * u * highBy, wide * u * wideBy, high * u * highBy, angle + shake, x, y);
    gl.uniform4f(at.uSpan, -wide / 2, mirror ? shape.height + pad - 0 : -pad, wide, mirror ? -high : high);
    if (mirror) gl.uniform4f(at.uSpan, -wide / 2, high - pad, wide, -high);
    gl.uniform4f(at.uShape, shape.half, shape.height, shape.round, shape.holds === CUP ? 1 : 0);
    gl.uniform2f(at.uUp, Math.sin(-angle - shake), Math.cos(angle + shake));
    gl.uniform2f(at.uUpIn, Math.sin(-angle * 0.5), Math.cos(angle * 0.5));
    gl.uniform1i(at.uCount, count);
    if (count) { gl.uniform1fv(at.uLevel, levels); gl.uniform3fv(at.uBase, bases); gl.uniform3fv(at.uFrom, froms); gl.uniform3fv(at.uInto, intos); gl.uniform1fv(at.uMixed, howMixed); gl.uniform2iv(at.uMarks, ids); }
    gl.uniform4f(at.uSlosh, calm ? 0 : each.slope, calm ? 0 : each.ripple, each.phase, 0);
    gl.uniform1f(at.uSeed, each.seed); gl.uniform2f(at.uHit, each.hitX, calm ? 0 : each.hit); gl.uniform1f(at.uGlint, each.glint); gl.uniform1f(at.uLift, clamp(each.raised * 2)); gl.uniform1f(at.uFlash, each.flash); gl.uniform1f(at.uSeal, each.seal); gl.uniform1f(at.uMirror, mirror * (each.appear !== undefined ? clamp(each.appear, 0.01) : 1));
    gl.uniform1f(at.uCue, each.cue * (0.72 + 0.28 * Math.sin(time * 4.4 + each.index * 0.6))); gl.uniform3fv(at.uCueColor, hues[each.cueColour] ?? hues.W);
    const beside = (step) => { const other = glasses[each.index + step]; return other && !other.front && !each.front && Math.abs(other.home.y - each.home.y) < 4 && other.layers.length ? hues[other.layers.at(-1).colour].map((part) => part * (0.55 + other.flash + other.seal * 0.5)) : black; };
    gl.uniform3fv(at.uLeft, beside(-1)); gl.uniform3fv(at.uRight, beside(1));
    paint();
  }

  function drawSoft(x, y, wide, high, hue, alpha, kind) {
    const at = use("soft"); box(at, x - wide / 2, y - high / 2, wide, high);
    gl.uniform4f(at.uColor, hue[0] * alpha, hue[1] * alpha, hue[2] * alpha, 0); gl.uniform1f(at.uKind, kind); paint();
  }

  // Where each stopper's stone ends and its peg begins, down the picture.
  const pegs = [0.785, 0.748, 0.794, 0.747, 0.785, 0.776, 0.816, 0.755, 0.757];
  function drawStopper(each) {
    if (!(each.stopper > 0) || each.layers.length === 0) return;
    const colour = each.layers.at(-1).colour, t = each.stopper, fall = t < 0.2 ? 1 : 1 - ((t - 0.2) / 0.8), which = order.indexOf(colour);
    const hop = each.hop > 0 && !calm ? Math.sin((1 - each.hop) * Math.PI) * unit * 0.14 : 0;
    const y = each.y - each.shape.height * unit * (1 - each.squash * 0.03) - fall * unit * (each.home.y > planks[0] + 4 ? 0.42 : 0.85) - hop, alpha = clamp((t - 0.06) * 12);
    const cap = picture("cap");
    let at;
    if (cap) {
      // Old brass over cork. The water's colour comes up through the glass onto it.
      const wide = unit * (1.02 + 0.02 * each.squash), high = wide * cap.high / cap.wide * (1 - 0.08 * each.squash), glow = 0.92 + each.flash * 0.4 + 0.12 * day;
      at = use("picture"); bind(cap); gl.uniform4f(at.uPart, 0, 0, 1, 1); gl.uniform1f(at.uSway, 0); gl.uniform4f(at.uTint, glow, glow, glow, alpha); box(at, each.x - wide / 2, y - high * 0.66, wide, high); paint();
      drawSoft(each.x, y + unit * 0.12, unit * 0.95, unit * 0.34, hues[colour], (0.30 + each.flash * 0.3) * alpha, 0);
    } else {
    at = use("plug"); box(at, each.x - unit * 0.75, y - unit * 0.75, unit * 1.5, unit * 1.5);
    gl.uniform4f(at.uColor, ...hues[colour], alpha); gl.uniform1f(at.uPixel, 0.8 / (unit * view.ratio)); gl.uniform1f(at.uDay, day); gl.uniform1f(at.uFlash, each.flash); paint();
    }
    const drawn = picture(`stopper-${which + 1}`); if (!drawn) return;
    const high = unit * 1.36, wide = high * drawn.wide / drawn.high, shows = pegs[which] + 0.05, glow = 1 + each.flash * 0.45 + each.seal * 0.12;
    at = use("picture"); bind(drawn); gl.uniform4f(at.uPart, 0, 0, 1, shows); gl.uniform1f(at.uSway, 0); gl.uniform4f(at.uTint, glow, glow, glow, alpha);
    const seat = cap ? 0.21 : 0.11;      // the peg goes into the hole in the middle of the brass
    box(at, each.x - wide / 2, y - unit * seat - high * shows, wide, high * shows); paint();
    drawSoft(each.x, y - unit * (seat - 0.01), wide * 0.95, unit * 0.13, hues[colour], (0.55 + each.flash * 0.5) * alpha, 0);
  }

  const sparkData = new Float32Array(700 * 8);
  function drawSparks() {
    let count = 0;
    const add = (x, y, size, hue, alpha) => { if (count >= 700) return; sparkData.set([x, y, size, 0, hue[0], hue[1], hue[2], alpha], count * 8); count++; };
    const dust = (day > 0.5 ? [1, 0.98, 0.9] : [1, 0.82, 0.55]).map((part, index) => mixed(part, [0.72, 1, 0.42][index], mood[3]));
    if (!calm) for (const each of motes) add(((each.x + Math.sin(time * 0.11 * each.pace + each.phase) * 0.05 + time * 0.004 * each.pace) % 1) * view.wide, ((each.y + Math.cos(time * 0.09 * each.pace + each.phase) * 0.05 - time * 0.006 * each.pace) % 1 + 1) % 1 * view.high, each.size * 1.7, dust, (0.13 + 0.13 * Math.sin(time * each.pace + each.phase)) * (1 + feast + mood[3] * 1.8));
    for (const each of sparks) if (each.life >= 0) add(each.x, each.y, each.size * (1 - 0.5 * each.life / each.long), each.hue, 0.9 * (1 - (each.life / each.long) ** 2));
    if (!count) return;
    const at = use("spark"); gl.uniform1f(at.uScale, view.ratio * 1.5);
    gl.bindVertexArray(sparkArray); gl.bindBuffer(gl.ARRAY_BUFFER, sparkBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sparkData.subarray(0, count * 8));
    gl.drawArrays(gl.POINTS, 0, count); gl.bindVertexArray(quad);
  }

  function draw() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindVertexArray(quad);
    const room = roomPicture(), fit = fitOf(room), far = farRoom();
    let at = use("room"); bind(room); box(at, 0, 0, view.wide, view.high);
    gl.uniform1f(at.uHas, room ? 1 : 0); gl.uniform1f(at.uTime, time); gl.uniform1f(at.uDay, day); gl.uniform2f(at.uFeast, feastAt, feast); gl.uniform1f(at.uPrism, prism); gl.uniform1f(at.uDim, dim); gl.uniform1f(at.uTitle, titled);
    gl.uniform1fv(at.uBars, bars[wideRoom() ? 1 : 0]); gl.uniform1i(at.uBarCount, bars[wideRoom() ? 1 : 0].length); gl.uniform2f(at.uArch, ...(wideRoom() ? [0.047, 0.056] : [0.050, 0.086])); lightRoom(at); gl.uniform1f(at.uHope, hope); gl.uniform4fv(at.uMood, mood);
    gl.uniform2f(at.uFit, ...fit); gl.uniform2f(at.uDrift, drift[0] * 0.004, drift[1] * 0.004);
    const lights = new Float32Array(27); feastHues.forEach((colour, index) => lights.set(hues[colour], index * 3)); gl.uniform3fv(at.uLights, lights); gl.uniform1i(at.uLightCount, feastHues.length); paint();
    if (far) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); at = use("plain"); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, far.texture); box(at, 0, 0, view.wide, view.high); paint(); }

    drawUnder(); drawRose(false); drawLeaves(leaves.slice(2));
    if (glasses.length && area) {
      const plank = picture("plank");
      for (const y of planks) {
        if (!plank) continue;
        // As long as the screen is wide, never pulled out of shape; its left end is by the lantern.
        const tall = Math.max(1.05 * unit, view.wide * plank.high / plank.wide), tone = mixed(0.95, 1.12, day);
        at = use("picture"); bind(plank); gl.uniform1f(at.uSway, 0); gl.uniform4f(at.uPart, 0, 0, view.wide / (plank.wide / plank.high * tall), 1);
        gl.uniform4f(at.uTint, tone, tone, tone, 1); box(at, 0, y - 0.30 * unit, view.wide, tall); paint();
        // Its shade on the wall below, and the windows' colours lying on it at the end.
        at = use("soft"); box(at, -view.wide * 0.2, y - 0.30 * unit + tall - unit * 0.22, view.wide * 1.4, unit * 0.5); gl.uniform4f(at.uColor, 0, 0, 0, 0.55); gl.uniform1f(at.uKind, 0); paint();
        if (feast > 0.01) feastHues.forEach((colour, index) => { const part = view.wide / feastHues.length; drawSoft((index + 0.62 + (calm ? 0 : 0.10 * Math.sin(time * 0.78))) * part, y - 0.02 * unit, part * 1.25, unit * 0.52, hues[colour], 0.50 * feast * clamp(feastAt * 1.4 - 0.4), 3); });
      }
      for (const each of glasses) {
        const near = clamp(1 - each.raised * 0.9) * (each.front ? 0.25 : 1) * (each.appear !== undefined ? clamp(each.appear) : 1);
        // Its shadow, small and dark where it stands and wide and faint as it is lifted; the light its water
        // lets through onto the wood, longer by day; and what of it runs down the plank's face.
        const off = clamp(each.raised * 1.8), wideBy = 1.35 + off * 0.9;
        at = use("soft"); box(at, each.home.x - unit * wideBy / 2, each.home.y - unit * 0.085, unit * wideBy, unit * 0.20); gl.uniform4f(at.uColor, 0, 0, 0, mixed(0.85, 0.25, off) * (each.front ? 0.2 : 1)); gl.uniform1f(at.uKind, 0); paint();
        if (each.layers.length) {
          const hue = hues[each.layers[0].colour], upper = hues[each.layers.at(-1).colour], strong = (0.42 + each.seal * 0.28 + each.flash * 0.6) * near, sway = calm ? 0 : Math.sin(time * 0.6 + each.seed) * 0.05;
          drawSoft(each.home.x + unit * (0.22 + 0.42 * day + sway), each.home.y + unit * (0.05 + 0.03 * day), unit * (2.4 + 1.5 * day), unit * 0.46, hue, strong * mixed(1, 0.80, day), 0);
          if (day > 0.3) { at = use("soft"); box(at, each.home.x - unit * 0.1, each.home.y - unit * 0.12, unit * 2.7, unit * 0.34); gl.uniform4f(at.uColor, 0, 0, 0, 0.62 * day * near); gl.uniform1f(at.uKind, 0); paint(); }
          if (day > 0.3) drawSoft(each.home.x + unit * (1.05 + sway), each.home.y + unit * 0.05, unit * 1.9, unit * 0.26, upper, 0.62 * day * near, 0);
          drawSoft(each.home.x + unit * sway, each.home.y + unit * 0.42, unit * 1.15, unit * 0.86, hue, strong * 0.34, 0);
        }
      }
      if (feast > 0.01) for (const each of glasses) if (each.layers.length) { at = use("soft"); box(at, each.x - unit * 1.15, each.y - (each.shape.height + 1.2) * unit, unit * 2.3, (each.shape.height + 1.7) * unit); gl.uniform4f(at.uColor, 0, 0, 0, 0.46 * feast); gl.uniform1f(at.uKind, 0); paint(); }
      at = use("glass"); bind(room); gl.uniform1f(at.uHas, room ? 1 : 0); gl.uniform2f(at.uFit, ...fit); gl.uniform1f(at.uTime, time); gl.uniform1f(at.uDay, day); gl.uniform1f(at.uMarksOn, patterns); gl.uniform1f(at.uPixel, 0.8 / (unit * view.ratio));
      if (slow < 2) for (const each of glasses) if (!each.front && each.raised < 0.55) drawGlass(each, at, 0.30 * clamp(1 - each.raised * 1.6));
    }
    const late = [];
    for (const each of pools) {
      const t = each.life / each.long, fade = (1 - t) ** 1.5, hue = hues[each.colour];
      if (each.kind === 1) {      // the ring stays on the wood's face, and runs along its edge
        const wide = mixed(0.8, each.size, ease.out(t)) * unit;
        drawSoft(each.x, each.y - 0.06 * unit, wide, Math.min(wide * 0.22, unit * 0.50), hue, 0.85 * fade, 1);
        drawSoft(each.x, each.y + 0.135 * unit, wide * 1.05, unit * 0.075, hue, 1.1 * fade, 0);
      }
      else if (each.kind === 3) { const wide = mixed(0.15, each.size, ease.out(t)) * unit; late.push([each.x, each.y, wide, wide * 0.20, hue, 0.5 * fade, 1]); }
      else if (each.kind === 2) { const high = each.high * unit * ease.out(clamp(t * 3)); drawSoft(each.x, each.y - high / 2, each.size * unit, high, hue, 0.42 * Math.sin(clamp(t) * Math.PI) ** 0.8, 2); }
      else drawSoft(each.x, each.y, each.size * unit * 1.5, each.size * unit * 0.5, hue, 0.7 * fade, 0);
    }
    const draws = (some) => {
      at = use("glass"); bind(room); gl.uniform1f(at.uHas, room ? 1 : 0); gl.uniform2f(at.uFit, ...fit); gl.uniform1f(at.uTime, time); gl.uniform1f(at.uDay, day); gl.uniform1f(at.uMarksOn, patterns); gl.uniform1f(at.uPixel, 0.8 / (unit * view.ratio));
      for (const each of some) drawGlass(each, at);
    };
    draws(glasses.filter((each) => !each.front && !(each.raised > 0.05)));
    for (const each of glasses) drawStopper(each);
    draws(glasses.filter((each) => !each.front && each.raised > 0.05));
    for (const op of ops) if (op.streamed) {
      const { x, top, bottom, head: headAt, tail, colour, side, count } = op.streamed, long = Math.max(4, bottom - top);
      at = use("stream"); box(at, x - unit * 0.45, top, unit * 0.9, long); gl.uniform3fv(at.uBase, hues[colour]); gl.uniform1f(at.uTime, time); gl.uniform1f(at.uHeadAt, headAt * 1.05); gl.uniform1f(at.uTailAt, tail * 1.05); gl.uniform1f(at.uLong, long / unit); gl.uniform1f(at.uThick, 0.27 + 0.03 * Math.min(count, 3)); gl.uniform1f(at.uSide, side * 0.4); paint();
    }
    for (const each of late) drawSoft(...each);
    draws(glasses.filter((each) => each.front));
    for (const each of glasses) if (each.drop > 0.02 && each.dropOf) {
      const size = unit * 0.62 * ease.back(clamp(each.drop)), y = each.y - (each.shape.height + 0.42 + (calm ? 0 : 0.05 * Math.sin(time * 3 + each.index))) * unit;
      at = use("drop"); box(at, each.x - size, y - size * 1.25, size * 2, size * 2); gl.uniform3fv(at.uBase, hues[each.dropOf.colour]); gl.uniform3fv(at.uFrom, hues[each.dropOf.from]); gl.uniform3fv(at.uInto, hues[each.dropOf.under]); gl.uniform1f(at.uTime, time); gl.uniform1f(at.uShown, clamp(each.drop * 1.5)); gl.uniform1f(at.uPixel, 2 / size / view.ratio); paint();
    }
    drawRose(true);
    drawSparks();
    drawLeaves(leaves.slice(0, 2));
  }
  // What the coloured windows add to things that stand in the room.
  const festive = (across) => { if (feast < 0.01 || !feastHues.length) return black; const hue = hues[feastHues[Math.floor(clamp(across, 0, 0.99) * feastHues.length)]]; return hue.map((part) => part * feast * 0.55); };
  // A rose window that opens over the shelves for the fewest pours, and for nothing else.
  // It opens before everything, and then goes back behind the glasses.
  function drawRose(front) {
    if (!(rose > 0.01)) return;
    const near = clamp((1.95 - roseAt) / 0.55); if (front && near <= 0) return;
    const window_ = picture("rose"), size = Math.min(view.wide * 0.94, view.high * 0.62) * (0.92 + 0.08 * ease.out(clamp(rose))), x = view.wide / 2, y = Math.min(view.high * 0.36, size * 0.56 + 40);
    drawSoft(x, y, size * 2.1, size * 2.1, [1, 0.82, 0.55], 0.24 * clamp(roseAt - 0.2) * rose, 0);
    if (!window_) return;
    const at = use("rose"); bind(window_); gl.uniform1f(at.uSince, roseAt - 0.12); gl.uniform1f(at.uShown, clamp(rose * 1.2) * (front ? near * 0.92 : 0.95)); gl.uniform1f(at.uTime, time); box(at, x - size / 2, y - size / 2, size, size); paint();
  }
  // Pots and empty bottles on the floor, in the dark below the planks.
  function drawUnder() {
    const row = picture("under"); if (!row) return;
    const high = Math.min(view.wide * row.high / row.wide, view.high * 0.19), wide = high * row.wide / row.high, tone = mixed(0.80, 1.0, day);
    const at = use("picture"); bind(row); gl.uniform1f(at.uSway, 0); 
    for (let x = 0, turned = false; x < view.wide; x += wide, turned = !turned) {
      const lit = festive((x + wide * 0.5) / view.wide); gl.uniform4f(at.uTint, tone * 0.82 + lit[0], tone + lit[1], tone * 0.94 + lit[2], 1);
      gl.uniform4f(at.uPart, turned ? 1 : 0, 0, turned ? -1 : 1, 1); box(at, x, view.high - high, wide, high); paint(); }
  }
  // Leaves close by, out of focus, that the air moves.
  const leaves = [["leaf-1", 0, 1, 1.0, 0.9, 0.10, -0.12], ["leaf-2", 1, 1, 1.05, 1.1, -0.10, -0.14], ["leaf-3", 1, 0, 0.9, 0.7, -0.12, 0.12]];
  function drawLeaves(some) {
    const small = Math.min(view.wide, view.high) * (view.wide > view.high ? 0.42 : 0.74);
    for (const [name, x, y, size, pace, outX, outY] of some) {
      const leaf = picture(name); if (!leaf) continue;
      const wide = small * size * leaf.wide / Math.max(leaf.wide, leaf.high), high = small * size * leaf.high / Math.max(leaf.wide, leaf.high);
      const cx = x * view.wide + outX * wide - drift[0] * 9, cy = y * view.high + outY * high - drift[1] * 6;
      const turn = calm ? 0 : Math.sin(time * 0.95 * pace + x * 3 + y) * 0.036 + Math.sin(time * 1.9 * pace + y) * 0.011;
      const at = use("picture"); bind(leaf); gl.uniform4f(at.uPart, 0, 0, 1, 1); gl.uniform1f(at.uSway, 0); const tone = mixed(0.42, 0.95, day); const lit = festive(cx / view.wide); gl.uniform4f(at.uTint, tone * 0.72 + lit[0], tone + lit[1], tone * 0.86 + lit[2], shown);
      box(at, cx - wide / 2, cy - high / 2, wide, high, turn, x * view.wide, y * view.high); paint();
    }
  }

  let last = 0, running = false, watch = null;
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!gl || gl.isContextLost()) return;
    if (canvas.clientWidth !== view.wide || canvas.clientHeight !== view.high) resize();
    const gone = (now - last) / 1000; last = now;
    const passed = Math.min(gone, 0.05);
    frameTimes.push(gone); if (frameTimes.length > 90) { const middle = frameTimes.sort((a, b) => a - b)[45]; frameTimes = [];
      // Where it can't keep up it draws fewer points, and then goes without the finest light.
      if (middle > 0.021 && slow < 2) { slow++; resize(); } }
    step(passed); draw(); watch?.(now);
  }
  function step(passed) {
    time += passed;
    day += (dayTo - day) * Math.min(1, passed * 6);
    // The room brightens a little with every stopper.
    const full = glasses.filter((each) => each.seal > 0.5).length;
    hope += ((area && glasses.length ? full / glasses.length : 0) - hope) * Math.min(1, passed * 2);
    feast += (feastTo - feast) * Math.min(1, passed * (feastTo ? 9 : 1.6)); feastAt += passed;
    if (!feastTo) roseTo = 0; rose += (roseTo - rose) * Math.min(1, passed * (roseTo ? 6 : 5)); roseAt += passed;
    dim += (dimTo - dim) * Math.min(1, passed * 9); titled += (titledTo - titled) * Math.min(1, passed * 3);
    glintAt -= passed; if (glintAt < 0 && glasses.length) { glintAt = feastTo ? 0.9 + Math.random() * 0.9 : 4 + Math.random() * 5; glasses[Math.floor(Math.random() * glasses.length)].glint = 0.001; }
    for (let index = 0; index < 4; index++) mood[index] += (moodTo[index] - mood[index]) * Math.min(1, passed * 1.2);
    if (prism > 0) { prism += passed / 1.5; if (prism > 1) prism = 0; }
    for (const axis of [0, 1]) drift[axis] += ((calm ? 0 : driftTo[axis]) - drift[axis]) * Math.min(1, passed * 3);
    if (area && areaTo && ["left", "top", "width", "height", "most"].some((name) => Math.abs(area[name] - areaTo[name]) > 0.2)) {
      for (const name of ["left", "top", "width", "height", "most"]) area[name] += (areaTo[name] - area[name]) * Math.min(1, passed * 9);
      place();
    }
    runOps(passed);
    // Springs in small steps, so that a slow frame doesn't throw anything about.
    for (let left = passed; left > 1e-5; left -= 0.008) for (const each of glasses) settle(each, Math.min(left, 0.008));
    for (const each of sparks) {
      each.life += passed;
      if (each.to) { const t = ease.inOut(clamp(each.life / each.long)); each.x = mixed(each.from[0], each.to[0], t); each.y = mixed(each.from[1], each.to[1], t); }
      else if (each.arc) { const t = clamp(each.life / each.long), [x0, y0, x1, y1] = each.arc; each.x = mixed(x0, x1, t); each.y = mixed(y0, y1, t) - Math.sin(t * Math.PI) * unit * (1.6 + 0.12 * each.size); }
      else { each.dy += each.heavy * passed; each.x += each.dx * passed; each.y += each.dy * passed; each.dx *= Math.exp(-passed * 1.6); each.dy *= Math.exp(-passed * 1.2); }
    }
    sparks = sparks.filter((each) => each.life < each.long);
    for (const each of pools) { each.life += passed; if (each.of && !each.of.busy) { each.x = each.of.home.x; each.y = each.of.home.y; } }
    pools = pools.filter((each) => each.life < each.long);
  }

  addEventListener("pointermove", (event) => { if (event.pointerType === "mouse") driftTo = [event.clientX / innerWidth * 2 - 1, event.clientY / innerHeight * 2 - 1]; });

  const boxesNow = () => glasses.map((each) => ({ x: each.home?.x ?? 0, y: each.home?.y ?? 0, wide: each.shape.half * 2 * unit, high: each.shape.height * unit, unit }));

  // The pictures a screen begins with, or as many as came in time.
  const ready = (most) => new Promise((done) => {
    setTimeout(done, most);
    const wanted = [`room-${dayTo > 0.5 ? "day" : "night"}-${innerWidth > innerHeight * 1.05 ? "wide" : "tall"}`, "plank", "cap", "under", ...Array.from("123456789", (each) => `stopper-${each}`), ...Array.from("123", (each) => `leaf-${each}`)];
    const look = () => { if (wanted.map(picture).every(Boolean)) done(); else setTimeout(look, 40); };
    look();
  });

  return {
    ready,
    works: start(),
    start() { if (running) return; running = true; last = performance.now(); resize(); requestAnimationFrame(frame); },
    stop() { running = false; },
    set, lift, drop, cue, pull, refuse, pour, unpour, finale,
    calmDown() { feastTo = 0; },
    /** Where the glasses may stand, in pixels: { left, top, width, height, most }. */
    room(free) { areaTo = free; if (!area || calm || glasses.length === 0) { area = { ...free }; } place(); },
    theme(dark, at_once = false) { dayTo = dark ? 0 : 1; if (at_once) day = dayTo; },
    /** Reads a picture that is wanted soon. */
    expect: (name) => void picture(name),
    /** Dims the upper window behind the name. */
    title(on) { titledTo = on ? 1 : 0; },
    /** Sends a light from a finished glass to a place on the screen. */
    send(which, x, y, wait = 0) {
      const full = glasses.filter((each) => each.sealed), each = full[which % Math.max(1, full.length)];
      if (!each || calm) return;
      setTimeout(() => { for (let made = 0; made < 9; made++) sparks.push({ arc: [each.x, each.y - (each.shape.height + 0.7) * unit, x, y], x: each.x, y: each.y, dx: 0, dy: 0, size: 15 - made * 1.2, hue: [1, 0.78, 0.36], life: -made * 0.018, long: 0.42, heavy: 0 }); }, wait);
    },
    /** What the weather is outside: 0 still, 1 rain, 2 mist, 3 moonlight, 4 fireflies. */
    mood(which) { moodTo = [1, 2, 3, 4].map((each) => (each === which ? 1 : 0)); },
    patterns(on) { patterns = on ? 1 : 0; },
    /** Where each glass is pressed: a box around its place. */
    spots: () => { const was = area, held = glasses.map((each) => [each.x, each.y]), wasUnit = unit; if (areaTo) area = areaTo; place(); const boxes = boxesNow(); area = was; place(); unit = wasUnit; glasses.forEach((each, index) => { [each.x, each.y] = held[index]; }); return boxes; },
    busy: () => ops.length > 0 || glasses.some((each) => each.stopAt !== undefined || each.layers.some((layer) => layer.mixed !== undefined)),
    hop(index) { const each = find(index); if (each) { each.hop = 1; } },
    onFrame(does) { watch = does; },
    rows: () => shelves,
    measure: MEASURE,
  };
}
