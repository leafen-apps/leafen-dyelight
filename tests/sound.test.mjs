// The sounds, with a stand-in for the browser's audio: nothing until it is
// turned on, and none louder than it should be.
import assert from "node:assert/strict";
import { test } from "node:test";

const gains = [];
let started = 0;
const param = (loud) => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime(value) { if (loud) gains.push(value); }, exponentialRampToValueAtTime() {} });
const node = () => ({ connect(next) { return next; }, gain: param(true), frequency: param(), Q: param(), threshold: param(), ratio: param(), release: param(), start(when) { assert.ok(Number.isFinite(when)); started++; }, stop() {} });
globalThis.AudioContext = class {
  sampleRate = 8000; currentTime = 0; state = "running"; destination = {};
  createGain = node; createOscillator = node; createBufferSource = node; createBiquadFilter = node; createDynamicsCompressor = node; createConvolver = node;
  createBuffer = (_, length) => ({ getChannelData: () => new Float32Array(length) });
  resume() { this.state = "running"; } suspend() { this.state = "suspended"; }
};
globalThis.document = { hidden: false };
const { openSound } = await import("../ui/sound.js");
const all = [["lift"], ["drop"], ["pour", { count: 3, full: 0.5 }], ["mix", { mix: "G" }], ["seal", { colour: "R", order: 3 }], ["refuse"], ["undo"], ["ring", { colour: "W" }], ["end", { count: 9, best: true }]];

test("nothing sounds until it is turned on, nor once it is off again", () => {
  const sound = openSound();
  for (const [name, told] of all) sound.play(name, told);
  assert.equal(started, 0);
  sound.turn(true); sound.play("lift"); assert.ok(started > 0);
  sound.turn(false); const was = started; sound.play("seal", { colour: "B", order: 1 }); assert.equal(started, was);
});

test("each thing that happens has its sound, and none is louder than a quarter", () => {
  const sound = openSound(); sound.turn(true);
  for (const [name, told] of all) { const was = started; gains.length = 0; sound.play(name, told); assert.ok(started > was, name); assert.ok(Math.max(...gains) <= 0.25, `${name} ${Math.max(...gains)}`); }
  const was = started; sound.play("go"); sound.play("no such"); assert.equal(started, was);
});
