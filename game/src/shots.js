// Staged screenshot scenes (?shot=cover|cockpit|landing|cargo). Each one
// places the Kestrel in a real moment of a real sortie — same physics,
// same renderer, no compositing — then freezes the clock for the camera.

import { rad } from './random.js';
import { RUNWAY } from './world.js';

export function applyShot(state, name) {
  const p = state.plane, m = state.mission;
  state.mode = 'flying';
  state.paused = false;
  p.gear = true; p.flaps = 0; p.onGround = false; p.damage = 0;
  if (name === 'cover') {
    // Golden-hour chase over the west cliffs, first ring dead ahead.
    state.sortieIndex = 0; state.timeOfDay = 0.67; state.camera = 'chase';
    Object.assign(p, { x: -300, y: 318, z: 330, heading: rad(-24), pitch: rad(2), roll: rad(-17), speed: 58, throttle: 0.82, fuel: 88 });
    m.leg = 2; m.ringsHit = 1; m.score = 550; m.time = 74; m.messageTime = 0;
  } else if (name === 'cockpit') {
    // Behind the panel on the harbour run, dials lit, ring in the glass.
    state.sortieIndex = 1; state.timeOfDay = 0.52; state.camera = 'cockpit';
    Object.assign(p, { x: 830, y: 302, z: 650, heading: rad(68), pitch: rad(-1), roll: rad(9), speed: 54, throttle: 0.74, fuel: 76 });
    m.leg = 2; m.ringsHit = 1; m.score = 550; m.time = 96; m.messageTime = 0;
  } else if (name === 'landing') {
    // Last-light final approach: runway lights, gear and flaps down.
    state.sortieIndex = 2; state.timeOfDay = 0.9; state.camera = 'chase';
    Object.assign(p, { x: 16, y: RUNWAY.elevation + 62, z: 2190, heading: rad(-2.5), pitch: rad(-4), roll: rad(4), speed: 39, throttle: 0.34, fuel: 41, flaps: 1 });
    m.leg = m.legs.length - 1; m.ringsHit = 6; m.score = 2750; m.time = 264; m.messageTime = 0;
  } else if (name === 'cargo') {
    // The medicine crate under its parachute, harbour target below.
    state.sortieIndex = 1; state.timeOfDay = 0.6; state.camera = 'chase';
    Object.assign(p, { x: 1170, y: 322, z: 1020, heading: rad(42), pitch: rad(3), roll: rad(-21), speed: 52, throttle: 0.78, fuel: 69 });
    m.leg = 3; m.ringsHit = 2; m.score = 950; m.time = 132; m.messageTime = 0;
    m.crate = { x: 1342, y: 234, z: 898, vx: 4, vy: -6.5, vz: 0, chute: 1, landed: false };
  } else if (name === 'title') {
    state.mode = 'title'; state.timeOfDay = 0.72;
  }
  state.clock = 12.35; // fixed blink / pulse phase for repeatable shots
  return name;
}
