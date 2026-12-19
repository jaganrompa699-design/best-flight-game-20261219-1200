// Saltwind Courier: glue between input, flight model, renderer, HUD and
// sound. Three sorties over the Ember Coast — thread the mail rings,
// parachute the medicine crate onto the harbour cross, and land her home
// on runway 36 with the fuel and hull you have left.

import { Input } from './input.js';
import { Renderer } from './render.js';
import { FlightAudio } from './audio.js';
import { newPlane, newMission, stepFlight, stepMission, dropCrate, stepCrate } from './flight.js';
import { drawHud, drawCockpit, drawTitle, drawDebrief, drawPause } from './hud.js';
import { applyShot } from './shots.js';
import { SORTIES } from './world.js';
import { clamp } from './random.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const audio = new FlightAudio();
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');

const state = {
  mode: 'title', // title | flying
  paused: false,
  sortieIndex: 0,
  plane: newPlane(),
  mission: newMission(0),
  camera: 'chase',
  timeOfDay: SORTIES[0].time,
  clock: 0,
  particles: [],
  stalled: false,
  ended: false,
};

function startSortie(index) {
  state.sortieIndex = index;
  state.plane = newPlane();
  state.mission = newMission(index);
  state.timeOfDay = SORTIES[index].time;
  state.mode = 'flying';
  state.paused = false;
  state.ended = false;
  state.particles = [];
  state.camera = 'chase';
  audio.ensure();
  audio.click();
}

if (shotName) {
  // Rebuild the mission for the shot's sortie before staging it.
  const sortieForShot = { cover: 0, cockpit: 1, landing: 2, cargo: 1, title: 0 }[shotName] ?? 0;
  state.mission = newMission(sortieForShot);
  applyShot(state, shotName);
}

function spawnParticle(p) {
  if (state.particles.length < 420) state.particles.push(p);
}
function burst(x, y, z, color, count, speed, size, life) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * 1.6;
    spawnParticle({
      x, y, z,
      vx: Math.cos(a) * Math.cos(e) * speed, vy: Math.sin(e) * speed + 3, vz: Math.sin(a) * Math.cos(e) * speed,
      size: size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.7),
      maxLife: life, color, alpha: 0.9,
    });
  }
}

function handleEvents(events) {
  const p = state.plane, m = state.mission;
  for (const ev of events) {
    if (ev.type === 'ring') { burst(ev.x, ev.y, ev.z, '#ffc44d', 42, 26, 2.6, 0.9); audio.ring(); }
    if (ev.type === 'leg') audio.leg();
    if (ev.type === 'liftoff') { m.message = 'She flies. Gear up (G) when you are ready.'; m.messageTime = 4; }
    if (ev.type === 'touchdown') {
      burst(p.x, p.y - 2, p.z, 'rgba(214,200,170,0.9)', ev.sink > 4 ? 30 : 14, 9, 3.4, 0.8);
      audio.thump(0.12 + ev.sink * 0.05);
      if (m.legs[m.leg]?.kind === 'land' && ev.onRunway) {
        m.message = ev.sink < 2.2 ? 'Greased it. Roll out and brake (B).' : 'Down. Roll out and brake (B).';
        m.messageTime = 4;
      }
    }
    if (ev.type === 'hard') {
      burst(p.x, p.y, p.z, '#ff8a5c', 46, 20, 3.2, 1.1);
      audio.thump(0.55);
      m.message = 'That arrival hurt. Check the hull gauge.';
      m.messageTime = 4.5;
    }
    if (ev.type === 'rough') { m.message = 'Rough ground — the Kestrel prefers the runway.'; m.messageTime = 4; }
    if (ev.type === 'crateLanded') { audio.crate(); burst(m.crate.x, m.crate.y + 2, m.crate.z, '#7ed491', 26, 12, 2.4, 0.9); }
    if (ev.type === 'finished') { audio.fanfare(); state.ended = true; }
    if (ev.type === 'failed') { audio.fail(); state.ended = true; }
  }
}

function handleActions() {
  for (const action of input.drain()) {
    if (action.startsWith('sortie')) {
      const index = Number(action.slice(6)) - 1;
      if (state.mode === 'title' || state.ended) { state.sortieIndex = index; state.timeOfDay = SORTIES[index].time; audio.ensure(); audio.click(); }
      continue;
    }
    if (action === 'confirm' || (action === 'click' && state.mode === 'title')) {
      if (state.mode === 'title') startSortie(state.sortieIndex);
      else if (state.ended) startSortie(state.mission.finished && state.sortieIndex < 2 ? state.sortieIndex + 1 : state.sortieIndex);
      continue;
    }
    if (state.mode !== 'flying') continue;
    if (action === 'restart') startSortie(state.sortieIndex);
    if (action === 'pause' && !state.ended) state.paused = !state.paused;
    if (action === 'mute') { audio.ensure(); audio.toggleMute(); }
    if (state.paused || state.ended) continue;
    const p = state.plane;
    if (action === 'gear' && !p.onGround) { p.gear = !p.gear; audio.click(); }
    if (action === 'flaps') { p.flaps = p.flaps ? 0 : 1; audio.click(); }
    if (action === 'camera') {
      state.camera = state.camera === 'chase' ? 'cockpit' : state.camera === 'cockpit' ? 'tower' : 'chase';
      audio.click();
    }
    if (action === 'drop' && dropCrate(state.mission, p)) {
      state.mission.message = 'Crate away — watch the parachute.';
      state.mission.messageTime = 3.5;
      audio.click();
    }
  }
}

let last = performance.now();
let exhaustTimer = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  handleActions();

  if (!shotName) state.clock += dt;
  if (state.mode === 'flying' && !state.paused && !state.ended && !shotName) {
    const events = [];
    const wind = state.mission.sortie.wind;
    const result = stepFlight(state.plane, input.read(), dt, wind, events);
    state.stalled = result.stalled;
    stepCrate(state.mission, dt, wind, events);
    stepMission(state.mission, state.plane, dt, events);
    handleEvents(events);
    audio.update(state.plane, state.stalled);
    // Exhaust puffs and wingtip vapour when she is working hard.
    exhaustTimer -= dt;
    const p = state.plane;
    if (exhaustTimer <= 0 && p.throttle > 0.12) {
      exhaustTimer = 0.05;
      spawnParticle({
        x: p.x + Math.sin(p.heading) * -3.4, y: p.y - 0.6, z: p.z - Math.cos(p.heading) * 3.4,
        vx: -Math.sin(p.heading) * p.speed * 0.32, vy: 1.2, vz: Math.cos(p.heading) * p.speed * 0.32,
        size: 1.5 + p.throttle * 1.6, life: 0.85, maxLife: 0.85,
        color: 'rgba(226,222,214,0.9)', alpha: 0.3,
      });
    }
    if (Math.abs(p.roll) > 0.72 && p.speed > 44) {
      for (const s of [-1, 1]) {
        spawnParticle({
          x: p.x + Math.cos(p.heading) * s * 5.8, y: p.y + 1.1, z: p.z + Math.sin(p.heading) * s * 5.8,
          vx: 0, vy: -0.6, vz: 0, size: 1.15, life: 0.7, maxLife: 0.7,
          color: 'rgba(244,248,252,0.95)', alpha: 0.5,
        });
      }
    }
  }
  // Particles drift and fade even on the title orbit.
  for (const pt of state.particles) {
    pt.life -= dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= dt * 2.2;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);

  renderer.draw(state);
  const ctx = renderer.ctx;
  if (state.mode === 'title') drawTitle(ctx, renderer.W, renderer.H, state);
  else {
    if (state.camera === 'cockpit') drawCockpit(ctx, renderer.W, renderer.H, state);
    drawHud(ctx, renderer.W, renderer.H, state);
    if (state.paused) drawPause(ctx, renderer.W, renderer.H);
    else if (state.ended) drawDebrief(ctx, renderer.W, renderer.H, state);
  }
}
requestAnimationFrame(frame);
