// Instruments and screens: airspeed and altitude tapes, a compass strip,
// objective banner with a steering arrow, fuel and damage gauges, the
// cockpit panel with six lit dials, plus title and debrief screens.

import { clamp, deg, wrapAngle } from './random.js';
import { RUNWAY, SORTIES, groundAt } from './world.js';

const INK = '#f4f1e6';
const PANEL = 'rgba(14,18,28,0.62)';
const GOLD = '#ffc44d';
const TEAL = '#5fd4c8';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.fillStyle = PANEL;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(244,241,230,0.22)'; ctx.lineWidth = 1; ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 600) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function headingDeg(p) {
  return ((deg(p.heading) % 360) + 360) % 360;
}

export function drawHud(ctx, W, H, state) {
  const p = state.plane, m = state.mission;
  const knots = p.speed * 1.944;
  const altFt = Math.max(0, (p.y - RUNWAY.elevation) * 3.281);
  const agl = Math.max(0, p.y - groundAt(p.x, p.z));

  drawCompass(ctx, W, p);
  drawTape(ctx, 26, H / 2 - 150, 92, 300, knots, 10, 'SPD', 'kt', state.stalled ? '#ff6a5c' : INK);
  drawTape(ctx, W - 118, H / 2 - 150, 92, 300, altFt, 200, 'ALT', 'ft', INK);
  // Vertical speed readout under the altimeter tape.
  panel(ctx, W - 118, H / 2 + 162, 92, 44);
  text(ctx, 'V/S', W - 72, H / 2 + 176, 12, TEAL, 'center');
  text(ctx, `${p.vy >= 0 ? '+' : ''}${Math.round(p.vy * 197)}`, W - 72, H / 2 + 194, 17, INK, 'center', 700);
  // Heading box under the compass.
  panel(ctx, W / 2 - 62, 58, 124, 40);
  text(ctx, `HDG ${String(Math.round(headingDeg(p))).padStart(3, '0')}°`, W / 2, 79, 20, INK, 'center', 700);

  drawObjective(ctx, W, state);
  if (state.camera !== 'cockpit') drawGauges(ctx, W, H, state);
  drawWarnings(ctx, W, H, state, agl);
  // Flight-path marker at screen centre.
  ctx.strokeStyle = 'rgba(95,212,200,0.9)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 30, H / 2); ctx.lineTo(W / 2 - 16, H / 2);
  ctx.moveTo(W / 2 + 16, H / 2); ctx.lineTo(W / 2 + 30, H / 2);
  ctx.moveTo(W / 2, H / 2 - 24); ctx.lineTo(W / 2, H / 2 - 16);
  ctx.stroke();
  if (m && m.messageTime > 0 && state.mode === 'flying') {
    ctx.globalAlpha = clamp(m.messageTime / 0.8, 0, 1);
    panel(ctx, W / 2 - 330, H - 118, 660, 46);
    text(ctx, m.message, W / 2, H - 95, 19, GOLD, 'center', 700);
    ctx.globalAlpha = 1;
  }
}

function drawCompass(ctx, W, p) {
  const w = 460, x0 = W / 2 - w / 2, y = 16;
  panel(ctx, x0, y, w, 34);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y, w, 34, 10); ctx.clip();
  const hdg = headingDeg(p);
  const pxPerDeg = w / 120;
  for (let d = -70; d <= 70; d += 5) {
    const heading = ((Math.round(hdg / 5) * 5 + d) % 360 + 360) % 360;
    const x = W / 2 + (heading - hdg + (heading - hdg > 180 ? -360 : heading - hdg < -180 ? 360 : 0)) * pxPerDeg;
    if (x < x0 + 6 || x > x0 + w - 6) continue;
    const major = heading % 30 === 0;
    ctx.strokeStyle = major ? INK : 'rgba(244,241,230,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, y + 33); ctx.lineTo(x, y + (major ? 24 : 28)); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[heading] || String(heading / 10).padStart(2, '0');
      text(ctx, label, x, y + 13, 13.5, heading % 90 === 0 ? GOLD : INK, 'center', 700);
    }
  }
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, y); ctx.lineTo(W / 2 + 7, y); ctx.lineTo(W / 2, y + 10); ctx.closePath(); ctx.fill();
}

function drawTape(ctx, x, y, w, h, value, step, label, unit, color) {
  panel(ctx, x, y, w, h);
  text(ctx, label, x + w / 2, y + 18, 13, TEAL, 'center', 700);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y + 30, w, h - 78, 8); ctx.clip();
  const pxPerUnit = (h - 110) / (step * 6);
  const base = Math.round(value / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = 'rgba(244,241,230,0.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + w - 20, yy); ctx.lineTo(x + w - 8, yy); ctx.stroke();
    text(ctx, String(v), x + w - 26, yy, 14, 'rgba(244,241,230,0.85)', 'right');
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,196,77,0.92)';
  ctx.beginPath(); ctx.roundRect(x + 8, y + h / 2 - 19, w - 16, 38, 7); ctx.fill();
  text(ctx, String(Math.round(value)), x + w / 2, y + h / 2 + 1, 24, '#1c1a14', 'center', 800);
  text(ctx, unit, x + w / 2, y + h - 16, 13, color, 'center');
}

function drawObjective(ctx, W, state) {
  const m = state.mission, p = state.plane;
  if (!m) return;
  const leg = m.legs[m.leg];
  panel(ctx, 26, 16, 392, 86);
  text(ctx, m.sortie.name.toUpperCase(), 44, 38, 14, TEAL, 'left', 800);
  text(ctx, leg ? leg.label : 'Sortie complete', 44, 63, 16.5, INK, 'left', 600);
  const mins = Math.floor(m.time / 60), secs = Math.floor(m.time % 60);
  text(ctx, `Score ${m.score} · ${mins}:${String(secs).padStart(2, '0')} · Rings ${m.ringsHit}/${m.ringsTotal}`,
    44, 88, 14.5, GOLD, 'left', 700);
  if (leg && leg.x !== undefined) {
    const dx = leg.x - p.x, dz = leg.z - p.z;
    const dist = Math.hypot(dx, dz, (leg.y ?? p.y) - p.y);
    const bearing = Math.atan2(dx, -dz);
    const rel = wrapAngle(bearing - p.heading);
    const cx = 386, cy = 59;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10); ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, `${(dist / 1000).toFixed(1)} km`, cx, 88, 13, INK, 'center', 700);
  }
}

function drawGauges(ctx, W, H, state) {
  const p = state.plane;
  const x = 26, y = H - 118;
  panel(ctx, x, y, 252, 92);
  const bar = (label, frac, yy, color) => {
    text(ctx, label, x + 16, yy, 12.5, TEAL, 'left', 700);
    ctx.fillStyle = 'rgba(244,241,230,0.16)';
    ctx.beginPath(); ctx.roundRect(x + 76, yy - 7, 158, 14, 7); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 76, yy - 7, Math.max(8, 158 * clamp(frac, 0, 1)), 14, 7); ctx.fill();
  };
  bar('THR', p.throttle, y + 22, GOLD);
  bar('FUEL', p.fuel / 100, y + 48, p.fuel < 22 ? '#ff6a5c' : '#7ed491');
  bar('HULL', 1 - p.damage / 100, y + 74, p.damage > 55 ? '#ff6a5c' : TEAL);
  // Gear / flap annunciators, right side.
  const gx = W - 196, gy = H - 118;
  panel(ctx, gx, gy, 170, 92);
  const lamp = (label, on, yy, color) => {
    ctx.fillStyle = on ? color : 'rgba(244,241,230,0.18)';
    ctx.beginPath(); ctx.arc(gx + 26, yy, 8, 0, Math.PI * 2); ctx.fill();
    text(ctx, label, gx + 46, yy + 1, 15, on ? INK : 'rgba(244,241,230,0.5)', 'left', 700);
  };
  lamp('GEAR DOWN', p.gear, gy + 24, '#7ed491');
  lamp(`FLAPS ${p.flaps ? 'DOWN' : 'UP'}`, p.flaps > 0, gy + 52, GOLD);
  lamp(state.camera === 'cockpit' ? 'COCKPIT' : state.camera === 'tower' ? 'TOWER' : 'CHASE', true, gy + 80, TEAL);
}

function drawWarnings(ctx, W, H, state, agl) {
  const p = state.plane;
  const warnings = [];
  if (state.stalled) warnings.push(['STALL — nose down, add power', '#ff6a5c']);
  else if (!p.onGround && agl < 55 && p.vy < -7) warnings.push(['SINK RATE', '#ffb04d']);
  else if (!p.onGround && agl < 90 && !p.gear && state.mission?.legs[state.mission.leg]?.kind === 'land') {
    warnings.push(['GEAR UP — press G', '#ffb04d']);
  }
  if (p.fuel < 18 && p.fuel > 0) warnings.push(['LOW FUEL', '#ffb04d']);
  warnings.slice(0, 2).forEach(([msg, color], i) => {
    const flash = Math.floor(state.clock * 2.4) % 2 === 0;
    panel(ctx, W / 2 - 190, 112 + i * 50, 380, 42);
    text(ctx, msg, W / 2, 134 + i * 50, 19, flash ? color : INK, 'center', 800);
  });
}

// ---- cockpit: glareshield, six lit dials and a moving yoke ----

export function drawCockpit(ctx, W, H, state) {
  const p = state.plane;
  const top = H * 0.655;
  // Windshield pillars and nose cowl.
  ctx.fillStyle = '#22262e';
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, H * 0.3); ctx.lineTo(W * 0.085, H * 0.62); ctx.lineTo(W * 0.13, H); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, H); ctx.lineTo(W, H * 0.3); ctx.lineTo(W * 0.915, H * 0.62); ctx.lineTo(W * 0.87, H); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W, 26);
  const cowl = ctx.createLinearGradient(0, top - 70, 0, top + 30);
  cowl.addColorStop(0, '#b8452f'); cowl.addColorStop(1, '#7e2d20');
  ctx.fillStyle = cowl;
  ctx.beginPath();
  ctx.moveTo(W * 0.31, top + 26); ctx.quadraticCurveTo(W / 2, top - 78, W * 0.69, top + 26);
  ctx.lineTo(W * 0.69, top + 44); ctx.lineTo(W * 0.31, top + 44); ctx.closePath(); ctx.fill();
  // Panel slab.
  const slab = ctx.createLinearGradient(0, top, 0, H);
  slab.addColorStop(0, '#2c313c'); slab.addColorStop(0.12, '#1d212b'); slab.addColorStop(1, '#14171f');
  ctx.fillStyle = slab;
  ctx.beginPath();
  ctx.moveTo(W * 0.055, H); ctx.lineTo(W * 0.085, top); ctx.lineTo(W * 0.915, top); ctx.lineTo(W * 0.945, H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3a4150'; ctx.fillRect(W * 0.085, top, W * 0.83, 7);

  const dialY = top + 92, dialR = 56;
  const dialsX = [0.205, 0.335, 0.465, 0.595, 0.725, 0.845].map((f) => W * f);
  dial(ctx, dialsX[0], dialY, dialR, 'AIRSPEED kt', (c) => {
    arcScale(c, dialsX[0], dialY, dialR, 0, 180, p.speed * 1.944, [40, 70, '#7ed491'], [150, 180, '#ff6a5c']);
  });
  dial(ctx, dialsX[1], dialY, dialR, 'ATTITUDE', (c) => attitude(c, dialsX[1], dialY, dialR - 6, p));
  dial(ctx, dialsX[2], dialY, dialR, 'ALTIMETER ft', (c) => {
    const alt = Math.max(0, (p.y - RUNWAY.elevation) * 3.281);
    arcScale(c, dialsX[2], dialY, dialR, 0, 1000, alt % 1000, null, null);
    text(c, String(Math.round(alt)), dialsX[2], dialY + 30, 17, GOLD, 'center', 800);
  });
  dial(ctx, dialsX[3], dialY, dialR, 'HEADING', (c) => compassCard(c, dialsX[3], dialY, dialR - 6, p));
  dial(ctx, dialsX[4], dialY, dialR, 'VERT SPEED', (c) => {
    arcScale(c, dialsX[4], dialY, dialR, -2000, 2000, clamp(p.vy * 197, -2000, 2000), null, null, true);
  });
  dial(ctx, dialsX[5], dialY, dialR, 'FUEL', (c) => {
    arcScale(c, dialsX[5], dialY, dialR, 0, 100, p.fuel, [0, 20, '#ff6a5c'], null);
  });
  // Yoke, rolling and pushing with the pilot's inputs.
  const yokeX = W * 0.335 + p.roll * 26, yokeY = H - 66 - p.pitch * 60;
  ctx.save(); ctx.translate(yokeX, yokeY); ctx.rotate(p.roll * 0.85);
  ctx.strokeStyle = '#0e1016'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-78, -16); ctx.quadraticCurveTo(0, 26, 78, -16); ctx.stroke();
  ctx.strokeStyle = '#454d5e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-78, -19); ctx.quadraticCurveTo(0, 22, 78, -19); ctx.stroke();
  ctx.fillStyle = '#39404f';
  ctx.beginPath(); ctx.roundRect(-27, -8, 54, 34, 9); ctx.fill();
  text(ctx, 'K-2', 0, 10, 15, GOLD, 'center', 800);
  ctx.restore();
  // Throttle quadrant.
  const qx = W * 0.545, qy = H - 34;
  ctx.fillStyle = '#10131b';
  ctx.beginPath(); ctx.roundRect(qx - 74, qy - 16, 148, 30, 9); ctx.fill();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.roundRect(qx - 66, qy - 8, 132 * p.throttle, 14, 7); ctx.fill();
  text(ctx, 'THROTTLE', qx, qy - 30, 12, TEAL, 'center', 800);
}

function dial(ctx, x, y, r, label, drawFace) {
  ctx.fillStyle = '#0b0d13';
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#59637a'; ctx.lineWidth = 3; ctx.stroke();
  const face = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.15, x, y, r);
  face.addColorStop(0, '#232936'); face.addColorStop(1, '#12151e');
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  drawFace(ctx);
  text(ctx, label, x, y + r + 17, 12, 'rgba(244,241,230,0.78)', 'center', 700);
}

function arcScale(ctx, x, y, r, min, max, value, bandA, bandB, centerZero = false) {
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  const angle = (v) => a0 + (clamp(v, min, max) - min) / (max - min) * (a1 - a0);
  for (const band of [bandA, bandB]) {
    if (!band) continue;
    ctx.strokeStyle = band[2]; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x, y, r - 9, angle(band[0]), angle(band[1])); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(244,241,230,0.75)';
  for (let i = 0; i <= 10; i++) {
    const v = min + (max - min) * i / 10, a = angle(v);
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 15), y + Math.sin(a) * (r - 15));
    ctx.lineTo(x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6));
    ctx.stroke();
    if (i % 5 === 0 || centerZero && i === 5) {
      const label = Math.abs(max) >= 1000 ? String(v / 1000) : String(Math.round(v));
      text(ctx, label, x + Math.cos(a) * (r - 27), y + Math.sin(a) * (r - 27), 12.5, INK, 'center', 700);
    }
  }
  const a = angle(value);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * 9, y - Math.sin(a) * 9);
  ctx.lineTo(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13)); ctx.stroke();
  ctx.fillStyle = '#0b0d13';
  ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
}

function attitude(ctx, x, y, r, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-p.roll);
  const pitchPx = clamp(deg(p.pitch) * 1.7, -r, r);
  ctx.fillStyle = '#4d84c4'; ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a6844'; ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = INK; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.22, y); ctx.lineTo(x - r * 0.22, y + 8);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.22, y); ctx.lineTo(x + r * 0.22, y + 8);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
}

function compassCard(ctx, x, y, r, p) {
  const hdg = headingDeg(p);
  for (let d = 0; d < 360; d += 30) {
    const a = (d - hdg) * Math.PI / 180 - Math.PI / 2;
    const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] || String(d / 10);
    text(ctx, label, x + Math.cos(a) * (r - 15), y + Math.sin(a) * (r - 15), 14,
      d % 90 === 0 ? GOLD : INK, 'center', 800);
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.moveTo(x - 7, y - r + 2); ctx.lineTo(x + 7, y - r + 2); ctx.lineTo(x, y - r + 14); ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, x, y + 8, 18, INK, 'center', 800);
}

// ---- title / debrief / pause ----

export function drawTitle(ctx, W, H, state) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, 'rgba(10,14,26,0.30)');
  grad.addColorStop(0.62, 'rgba(10,14,26,0.06)');
  grad.addColorStop(1, 'rgba(10,14,26,0.78)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  text(ctx, 'SALTWIND COURIER', W / 2, 104, 74, INK, 'center', 900);
  text(ctx, 'Fly the mail over the Ember Coast — rings, a harbour drop, and a landing to be proud of.',
    W / 2, 156, 21, 'rgba(244,241,230,0.92)', 'center', 600);
  SORTIES.forEach((sortie, i) => {
    const x = W / 2 - 492 + i * 336, y = H - 252, w = 312, h = 142;
    const selected = state.sortieIndex === i;
    ctx.fillStyle = selected ? 'rgba(255,196,77,0.94)' : 'rgba(14,18,28,0.72)';
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = selected ? '#fff3d6' : 'rgba(244,241,230,0.35)';
    ctx.lineWidth = selected ? 3 : 1.4; ctx.stroke();
    const ink = selected ? '#221c10' : INK;
    text(ctx, sortie.name, x + 20, y + 32, 20, ink, 'left', 800);
    wrapText(ctx, sortie.brief, x + 20, y + 62, w - 40, 16.5, 21, selected ? 'rgba(34,28,16,0.85)' : 'rgba(244,241,230,0.85)');
    text(ctx, `Press ${i + 1}`, x + 20, y + h - 20, 14, selected ? '#7a5410' : TEAL, 'left', 800);
  });
  text(ctx, 'ENTER — start sortie        W/S throttle · ↑/↓ pitch · A/D bank · Q/E rudder · G gear · F flaps · Space drop · C camera · B brake',
    W / 2, H - 62, 17.5, INK, 'center', 700);
  text(ctx, 'Mouse: hold and steer.   M mute · P pause · R restart', W / 2, H - 30, 15, 'rgba(244,241,230,0.75)', 'center');
}

function wrapText(ctx, str, x, y, maxWidth, size, lineHeight, color) {
  ctx.font = `600 ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const words = str.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy); yy += lineHeight; line = word;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

export function drawDebrief(ctx, W, H, state) {
  const m = state.mission;
  ctx.fillStyle = 'rgba(8,11,20,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 340, H / 2 - 218, 680, 436, 18);
  const won = m.finished;
  text(ctx, won ? 'MAIL DELIVERED' : 'SORTIE OVER', W / 2, H / 2 - 162, 46, won ? GOLD : '#ff8a76', 'center', 900);
  text(ctx, won ? m.landingGrade : m.failed, W / 2, H / 2 - 112, 21, INK, 'center', 600);
  const mins = Math.floor(m.time / 60), secs = Math.floor(m.time % 60);
  const rows = [
    ['Rings threaded', `${m.ringsHit} / ${m.ringsTotal}`],
    ['Sortie time', `${mins}:${String(secs).padStart(2, '0')}  (par ${Math.floor(m.sortie.par / 60)}:${String(m.sortie.par % 60).padStart(2, '0')})`],
    ['Fuel remaining', `${Math.round(state.plane.fuel)}%`],
    ['Hull damage', `${Math.round(state.plane.damage)}%`],
    ['Score', String(m.score)],
  ];
  rows.forEach(([label, value], i) => {
    const y = H / 2 - 52 + i * 44;
    text(ctx, label, W / 2 - 250, y, 19, 'rgba(244,241,230,0.8)', 'left');
    text(ctx, value, W / 2 + 250, y, 21, i === rows.length - 1 ? GOLD : INK, 'right', 800);
  });
  text(ctx, won && state.sortieIndex < 2 ? 'ENTER — next sortie · R — fly it again · 1–3 — pick a sortie'
    : 'ENTER / R — fly again · 1–3 — pick a sortie', W / 2, H / 2 + 182, 18, TEAL, 'center', 700);
}

export function drawPause(ctx, W, H) {
  ctx.fillStyle = 'rgba(8,11,20,0.5)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 320, H / 2 - 190, 640, 380, 18);
  text(ctx, 'PAUSED', W / 2, H / 2 - 138, 44, GOLD, 'center', 900);
  const lines = [
    'W / S — throttle up / down        ↑ / ↓ — pitch',
    'A / D — bank left / right            Q / E — rudder',
    'G — landing gear                      F — flaps',
    'Space — drop the crate              B — wheel brake',
    'C — chase / cockpit / tower        M — mute',
    'Mouse: hold the button and steer toward the cursor.',
    'Watch the stall: slow and steep ends in a dropped nose.',
  ];
  lines.forEach((line, i) => text(ctx, line, W / 2, H / 2 - 78 + i * 36, 18.5, INK, 'center', 600));
  text(ctx, 'P or Esc — back to the sky', W / 2, H / 2 + 152, 17, TEAL, 'center', 700);
}
