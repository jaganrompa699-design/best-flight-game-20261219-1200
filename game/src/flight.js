// Arcade flight model for the Kestrel K-2 mailplane: throttle, pitch and
// bank trade speed for height, the wing stalls if you haul her too slow,
// and the ground is judged kindly only on the runway, gear down, gentle.

import { clamp, lerp, wrapAngle, rad } from './random.js';
import { RUNWAY, SORTIES, terrainHeight, isOnRunway, groundAt } from './world.js';

export const STALL_SPEED = 26;      // m/s, flaps up
export const MAX_SPEED = 92;

export function newPlane() {
  return {
    x: RUNWAY.x, y: RUNWAY.elevation + 2.2, z: RUNWAY.zSouth - 90,
    heading: 0, pitch: 0, roll: 0, speed: 0, vy: 0,
    throttle: 0, gear: true, flaps: 0, onGround: true,
    fuel: 100, damage: 0, propAngle: 0, airborneTime: 0,
  };
}

export function forwardVector(p) {
  const cp = Math.cos(p.pitch);
  return { x: Math.sin(p.heading) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.heading) * cp };
}

export function newMission(sortieIndex) {
  const sortie = SORTIES[sortieIndex];
  const legs = [];
  legs.push({ kind: 'takeoff', label: 'Take off on runway 36 — full throttle (W), ease back at 70 kt' });
  for (const r of sortie.rings) legs.push({ kind: 'ring', ...r, label: 'Thread the glowing mail ring' });
  if (sortie.drop) legs.push({ kind: 'drop', ...sortie.drop, label: 'Drop the crate (Space) on the cross' });
  for (const r of sortie.ringsAfter || []) legs.push({ kind: 'ring', ...r, label: 'Thread the glowing mail ring' });
  legs.push({ kind: 'land', x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.centerZ, label: 'Land on runway 36 — gear (G), flaps (F)' });
  return {
    sortieIndex, sortie, legs, leg: 0, score: 0, time: 0,
    ringsHit: 0, ringsTotal: legs.filter((l) => l.kind === 'ring').length,
    crate: null, crateResult: null, finished: false, failed: null,
    message: sortie.brief, messageTime: 6, landingGrade: null,
  };
}

export function stepFlight(p, input, dt, wind, events) {
  const stallAt = STALL_SPEED - p.flaps * 5;
  p.propAngle += dt * (4 + p.throttle * 46);

  // Throttle spools; W/S walk it, Shift/Ctrl slam it.
  if (input.throttleUp) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
  if (input.throttleDown) p.throttle = clamp(p.throttle - dt * 0.7, 0, 1);
  if (p.fuel <= 0) p.throttle = 0;
  p.fuel = Math.max(0, p.fuel - dt * (0.22 + p.throttle * 1.05));

  const authority = clamp(p.speed / 42, 0, 1);
  const stalled = !p.onGround && p.speed < stallAt;

  // Pitch and roll answer faster with airflow; a stall drops the nose.
  const pitchRate = rad(38) * authority;
  if (input.pitchUp) p.pitch += pitchRate * dt;
  if (input.pitchDown) p.pitch -= pitchRate * dt;
  if (stalled) p.pitch -= rad(26) * dt;
  if (!input.pitchUp && !input.pitchDown && !p.onGround) {
    p.pitch += (rad(1.5) - p.pitch) * dt * 0.35; // gentle stability
  }
  p.pitch = clamp(p.pitch, rad(-42), rad(34));

  const rollTarget = (input.rollLeft ? -1 : 0) + (input.rollRight ? 1 : 0);
  const maxRoll = rad(62);
  if (rollTarget !== 0) p.roll = clamp(p.roll + rollTarget * rad(95) * Math.max(authority, 0.25) * dt, -maxRoll, maxRoll);
  else p.roll += (0 - p.roll) * dt * 1.9;
  if (input.yawLeft) p.heading -= rad(11) * authority * dt;
  if (input.yawRight) p.heading += rad(11) * authority * dt;

  // Coordinated turn: bank swings the nose, steep bank bleeds speed.
  if (!p.onGround) {
    p.heading += Math.tan(p.roll) * 9.81 / Math.max(p.speed, 18) * dt;
    p.speed -= Math.abs(Math.sin(p.roll)) * 3.4 * dt;
  }
  p.heading = wrapAngle(p.heading);

  // Energy: engine pushes, drag and climb tax, dive pays back.
  const thrust = p.throttle * 15.5;
  const drag = 0.00165 * p.speed * p.speed + p.flaps * 1.5 + (p.gear ? 0.55 : 0);
  p.speed += (thrust - drag - Math.sin(p.pitch) * 9.81) * dt;
  p.speed = clamp(p.speed, 0, MAX_SPEED);

  const f = forwardVector(p);
  const liftSink = stalled ? -9.5 : 0;
  p.vy = f.y * p.speed + liftSink - (p.speed < stallAt && !p.onGround ? (stallAt - p.speed) * 0.22 : 0);

  // Wind: a steady crosswind plus a breathing gust, worse at dusk.
  const gust = Math.sin(performance.now() * 0.0006) * wind * 0.45;
  p.x += (f.x * p.speed + wind * 0.55) * dt;
  p.z += (f.z * p.speed + gust * 0.4) * dt;
  p.y += p.vy * dt;
  if (!p.onGround) p.airborneTime += dt;

  // Ground contact.
  const ground = groundAt(p.x, p.z);
  const gearHeight = p.gear ? 2.2 : 1.1;
  if (p.y <= ground + gearHeight) {
    const onRunway = isOnRunway(p.x, p.z, 4);
    const sink = -p.vy;
    if (!p.onGround) {
      events.push({ type: 'touchdown', sink, onRunway, speed: p.speed, roll: p.roll, gear: p.gear });
      if (sink > 7.5 || Math.abs(p.roll) > rad(24) || (!p.gear && p.speed > 34)) {
        p.damage = clamp(p.damage + (sink > 10 ? 70 : 38), 0, 100);
        events.push({ type: 'hard', sink });
      } else if (!onRunway && p.speed > 30) {
        p.damage = clamp(p.damage + 22, 0, 100);
        events.push({ type: 'rough' });
      }
    }
    p.y = ground + gearHeight;
    p.onGround = true;
    p.pitch = lerp(p.pitch, 0, dt * 6);
    p.roll = lerp(p.roll, 0, dt * 6);
    if (input.brake) p.speed = Math.max(0, p.speed - 13 * dt);
    p.speed = Math.max(0, p.speed - (onRunway ? 0.7 : 4.5) * dt);
    if (terrainHeight(p.x, p.z) < 1.5 && p.speed > 6) { // ditched in the sea
      p.damage = 100; events.push({ type: 'ditched' });
    }
  } else if (p.y > ground + gearHeight + 1.2) {
    if (p.onGround && p.speed > stallAt - 4) events.push({ type: 'liftoff' });
    p.onGround = false;
  }
  if (p.onGround && p.speed > stallAt + 3 && p.pitch > rad(4)) {
    p.onGround = false;
    events.push({ type: 'liftoff' });
  }
  return { stalled, stallAt };
}

export function stepMission(m, p, dt, events) {
  if (m.finished || m.failed) return;
  m.time += dt;
  m.messageTime = Math.max(0, m.messageTime - dt);
  const leg = m.legs[m.leg];
  if (!leg) return;

  if (leg.kind === 'takeoff' && !p.onGround && p.y > RUNWAY.elevation + 45) {
    advance(m, events, 'Airborne. Follow the arrow to the first ring.', 150);
  } else if (leg.kind === 'ring') {
    const d = Math.hypot(p.x - leg.x, p.y - leg.y, p.z - leg.z);
    if (d < 46) {
      m.ringsHit++;
      advance(m, events, `Ring ${m.ringsHit}/${m.ringsTotal} threaded.`, 400);
      events.push({ type: 'ring', x: leg.x, y: leg.y, z: leg.z });
    }
  } else if (leg.kind === 'drop' && m.crateResult) {
    advance(m, events, m.crateResult, m.crateScore || 0);
  } else if (leg.kind === 'land') {
    if (p.onGround && isOnRunway(p.x, p.z, 6) && p.speed < 9 && m.time > 25) {
      const timeBonus = Math.max(0, Math.round((m.sortie.par - m.time) * 4));
      const fuelBonus = Math.round(p.fuel * 3);
      m.score += 600 + timeBonus + fuelBonus;
      m.finished = true;
      m.landingGrade = p.damage === 0 ? 'Silk-smooth' : p.damage < 30 ? 'Firm but fair' : 'She will fly again. Probably.';
      events.push({ type: 'finished' });
    }
  }
  if (p.damage >= 100 && !m.finished) {
    m.failed = p.y <= groundAt(p.x, p.z) + 3 ? 'The Kestrel is down. The coast keeps her.' : 'Too much damage — the sortie is over.';
    events.push({ type: 'failed' });
  }
  if (p.fuel <= 0 && p.onGround && p.speed < 2 && leg.kind !== 'land') {
    m.failed = 'Out of fuel, short of home. The mail waits for tomorrow.';
    events.push({ type: 'failed' });
  }
}

function advance(m, events, message, points) {
  m.score += points;
  m.leg++;
  m.message = message;
  m.messageTime = 4.5;
  events.push({ type: 'leg', message });
}

export function dropCrate(m, p) {
  if (m.crate || m.legs[m.leg]?.kind !== 'drop') return false;
  const f = forwardVector(p);
  m.crate = {
    x: p.x, y: p.y - 2, z: p.z,
    vx: f.x * p.speed, vy: Math.min(p.vy, 0), vz: f.z * p.speed,
    chute: 0, landed: false,
  };
  return true;
}

export function stepCrate(m, dt, wind, events) {
  const c = m.crate;
  if (!c || c.landed) return;
  c.chute = Math.min(1, c.chute + dt * 1.4);
  c.vy = lerp(c.vy - 9.81 * dt, -6.5, c.chute * dt * 2.2);
  c.vx = lerp(c.vx, wind * 0.8, dt * 0.7);
  c.vz = lerp(c.vz, 0, dt * 0.7);
  c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
  const ground = groundAt(c.x, c.z);
  if (c.y <= ground + 1) {
    c.y = ground + 1; c.landed = true;
    const leg = m.legs[m.leg];
    const d = Math.hypot(c.x - leg.x, c.z - leg.z);
    m.crateScore = d < 45 ? 700 : d < 110 ? 450 : d < 220 ? 200 : 40;
    m.crateResult = d < 45 ? 'Bullseye — the crate lands on the harbour cross.'
      : d < 110 ? 'Close enough: the harbour crew has the medicine.'
      : d < 220 ? 'A long swim for someone, but the crate is found.'
      : 'The crate is somewhere out there. The gulls know.';
    events.push({ type: 'crateLanded', d });
  }
}
