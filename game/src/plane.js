// The Kestrel K-2 mailplane as shaded polygons: cream fuselage with a
// teal cheatline, high wing with red tips, glass canopy, fixed gear with
// wheel pants, and a spinning prop. Local axes: x right, y up, z aft.

import { clamp } from './random.js';
import { forwardVector } from './flight.js';

const CREAM = [246, 238, 220];
const TEAL = [24, 118, 128];
const RED = [206, 62, 48];
const DARK = [38, 42, 52];
const GLASS = [120, 196, 224];

export function planeBasis(p) {
  const f = forwardVector(p);
  let right = norm(cross(f, { x: 0, y: 1, z: 0 }));
  if (Math.hypot(right.x, right.y, right.z) < 0.01) right = { x: 1, y: 0, z: 0 };
  const up0 = cross(right, f);
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll);
  const r = { x: right.x * cr - up0.x * sr, y: right.y * cr - up0.y * sr, z: right.z * cr - up0.z * sr };
  const u = { x: right.x * sr + up0.x * cr, y: right.y * sr + up0.y * cr, z: right.z * sr + up0.z * cr };
  return { f, r, u };
}

export function planePolygons(p, state) {
  const { f, r, u } = planeBasis(p);
  const at = (x, y, z) => ({
    x: p.x + r.x * x + u.x * y - f.x * z,
    y: p.y + r.y * x + u.y * y - f.y * z,
    z: p.z + r.z * x + u.z * y - f.z * z,
  });
  const polys = [];
  const quad = (a, b, c, d, rgb, alpha = 1) => polys.push({ pts: [at(...a), at(...b), at(...c), at(...d)], rgb, alpha });
  const tri = (a, b, c, rgb, alpha = 1) => polys.push({ pts: [at(...a), at(...b), at(...c)], rgb, alpha });

  // Fuselage: octagonal rings from spinner to tail post.
  const rings = [
    [-3.55, 0.34], [-3.1, 0.72], [-2.2, 0.92], [-0.8, 1.0],
    [0.9, 0.94], [2.4, 0.72], [3.8, 0.44], [4.85, 0.16],
  ];
  const ringPt = (ring, k) => {
    const a = k / 8 * Math.PI * 2 + Math.PI / 8;
    return [Math.cos(a) * ring[1], Math.sin(a) * ring[1] * 0.94 + 0.08, ring[0]];
  };
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < 8; k++) {
      const a = ringPt(rings[i], k), b = ringPt(rings[i], (k + 1) % 8);
      const c = ringPt(rings[i + 1], (k + 1) % 8), d = ringPt(rings[i + 1], k);
      const side = Math.abs(Math.cos(k / 8 * Math.PI * 2 + Math.PI / 8));
      const top = Math.sin(k / 8 * Math.PI * 2 + Math.PI / 8) > 0.4;
      const rgb = i === 0 ? RED : (side > 0.75 && !top ? TEAL : CREAM);
      quad(a, b, c, d, shade(rgb, 0.8 + 0.28 * Math.max(0, Math.sin(k / 8 * Math.PI * 2))));
    }
  }
  // Canopy glasshouse over the cabin.
  const canopy = [[-1.55, 0.62], [-0.9, 1.06], [0.15, 1.12], [0.95, 0.8]];
  for (let i = 0; i < canopy.length - 1; i++) {
    for (let k = 0; k < 5; k++) {
      const a0 = Math.PI * (0.08 + k * 0.21), a1 = Math.PI * (0.08 + (k + 1) * 0.21);
      const pt = (ring, ang) => [Math.cos(ang) * 0.78, ring[1] * Math.sin(ang) + 0.34, ring[0]];
      quad(pt(canopy[i], a0), pt(canopy[i], a1), pt(canopy[i + 1], a1), pt(canopy[i + 1], a0),
        shade(GLASS, 0.85 + 0.3 * Math.sin(a0)), 0.92);
    }
  }
  // High wing with red tips and a teal centre section; slight dihedral.
  const wing = (x0, x1, rgb) => {
    const y0 = 0.98 + Math.abs(x0) * 0.045, y1 = 0.98 + Math.abs(x1) * 0.045;
    quad([x0, y0, -1.25], [x1, y1, -1.25], [x1, y1, 0.55], [x0, y0, 0.55], rgb);            // top
    quad([x0, y0 - 0.17, 0.55], [x1, y1 - 0.17, 0.55], [x1, y1 - 0.17, -1.25], [x0, y0 - 0.17, -1.25], shade(rgb, 0.72)); // underside
    quad([x0, y0, -1.25], [x0, y0 - 0.17, -1.25], [x1, y1 - 0.17, -1.25], [x1, y1, -1.25], shade(rgb, 0.9)); // leading edge
  };
  wing(-5.9, -4.55, RED); wing(-4.55, -0.9, CREAM); wing(-0.9, 0.9, TEAL);
  wing(0.9, 4.55, CREAM); wing(4.55, 5.9, RED);
  // Wing struts down to the lower longerons.
  for (const s of [-1, 1]) {
    quad([s * 0.72, -0.55, -0.55], [s * 0.8, -0.55, -0.4], [s * 2.9, 0.98, -0.5], [s * 2.82, 0.98, -0.65], DARK);
    quad([s * 0.72, -0.55, 0.35], [s * 0.8, -0.55, 0.5], [s * 2.9, 0.98, 0.1], [s * 2.82, 0.98, -0.05], DARK);
  }
  // Tailplane and fin, red with a cream flash.
  quad([-1.95, 0.32, 4.15], [1.95, 0.32, 4.15], [1.7, 0.32, 5.05], [-1.7, 0.32, 5.05], CREAM);
  quad([-1.95, 0.2, 5.05], [1.7, 0.2, 5.05], [1.95, 0.2, 4.15], [-1.7, 0.2, 4.15], shade(CREAM, 0.72));
  tri([0, 0.3, 3.55], [0, 1.95, 4.55], [0, 0.3, 5.1], RED);
  tri([0.02, 0.95, 4.05], [0.02, 1.95, 4.55], [0.02, 0.95, 4.95], CREAM);
  tri([-0.02, 0.95, 4.95], [-0.02, 1.95, 4.55], [-0.02, 0.95, 4.05], shade(CREAM, 0.85));
  // Propeller: blurred disc plus two blades at the current angle.
  const propZ = -3.72;
  const disc = [];
  for (let k = 0; k < 20; k++) {
    const a = k / 20 * Math.PI * 2;
    disc.push(at(Math.cos(a) * 1.62, Math.sin(a) * 1.62 + 0.08, propZ));
  }
  polys.push({ pts: disc, rgb: [52, 50, 54], alpha: 0.34 });
  for (const s of [0, Math.PI]) {
    const a = p.propAngle + s;
    const tip = [Math.cos(a) * 1.58, Math.sin(a) * 1.58 + 0.08, propZ - 0.03];
    const root = [Math.cos(a) * 0.22, Math.sin(a) * 0.22 + 0.08, propZ - 0.03];
    const side = [-Math.sin(a) * 0.13, Math.cos(a) * 0.13, 0];
    quad(
      [root[0] - side[0], root[1] - side[1], root[2]],
      [root[0] + side[0], root[1] + side[1], root[2]],
      [tip[0] + side[0] * 0.5, tip[1] + side[1] * 0.5, tip[2]],
      [tip[0] - side[0] * 0.5, tip[1] - side[1] * 0.5, tip[2]],
      [64, 48, 36],
    );
  }
  // Landing gear: legs, spats and wheels; tailwheel at the back.
  if (p.gear) {
    for (const s of [-1, 1]) {
      quad([s * 0.62, -0.62, -0.72], [s * 0.74, -0.62, -0.6], [s * 1.28, -1.95, -0.62], [s * 1.16, -1.95, -0.74], DARK);
      const wheel = [];
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * Math.PI * 2;
        wheel.push(at(s * 1.3, -2.05 + Math.sin(a) * 0.42, -0.68 + Math.cos(a) * 0.42));
      }
      polys.push({ pts: wheel, rgb: [30, 30, 34] });
      quad([s * 1.12, -1.62, -1.24], [s * 1.5, -1.62, -1.24], [s * 1.5, -2.0, -0.1], [s * 1.12, -2.0, -0.1], TEAL);
    }
    quad([-0.06, -0.1, 4.7], [0.06, -0.1, 4.7], [0.06, -0.72, 4.85], [-0.06, -0.72, 4.85], DARK);
  }
  // Medicine crate slung under the belly until the drop.
  if (state.mission?.legs[state.mission.leg]?.kind === 'drop' && !state.mission.crate) {
    quad([-0.85, -1.05, -0.5], [0.85, -1.05, -0.5], [0.85, -1.05, 0.9], [-0.85, -1.05, 0.9], [176, 128, 78]);
    quad([-0.85, -1.85, 0.9], [0.85, -1.85, 0.9], [0.85, -1.05, 0.9], [-0.85, -1.05, 0.9], [150, 106, 62]);
    quad([0.85, -1.85, -0.5], [0.85, -1.85, 0.9], [0.85, -1.05, 0.9], [0.85, -1.05, -0.5], [162, 118, 70]);
    quad([-0.3, -1.87, -0.52], [0.3, -1.87, -0.52], [0.3, -1.87, 0.92], [-0.3, -1.87, 0.92], RED);
  }
  // Navigation lights: red port, green starboard, white tail — blinking.
  const blink = (state.clock % 1.4) < 0.16;
  const lightQuad = (x, y, z, rgb, on) => {
    if (!on) return;
    const s = 0.17;
    quad([x - s, y - s, z], [x + s, y - s, z], [x + s, y + s, z], [x - s, y + s, z], rgb);
  };
  lightQuad(-5.92, 1.28, -0.35, [255, 70, 60], true);
  lightQuad(5.92, 1.28, -0.35, [70, 255, 130], true);
  lightQuad(0, 0.35, 5.12, [255, 255, 240], blink);
  return polys;
}

// Cockpit prop blur: a translucent arc sweeping the lower windshield.
export function drawPropBlur(ctx, W, H, state) {
  const p = state.plane;
  const cx = W / 2, cy = H * 0.7, r = H * 0.34;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H * 0.78); ctx.clip();
  const g = ctx.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
  g.addColorStop(0, 'rgba(40,38,42,0)');
  g.addColorStop(0.82, `rgba(40,38,42,${0.015 + p.throttle * 0.04})`);
  g.addColorStop(0.97, `rgba(40,38,42,${0.03 + p.throttle * 0.07})`);
  g.addColorStop(1, 'rgba(40,38,42,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(30,28,32,${0.25 + p.throttle * 0.4})`;
  ctx.lineWidth = 9;
  for (const s of [0, Math.PI]) {
    const a = p.propAngle + s;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.18, cy + Math.sin(a) * r * 0.18);
    ctx.lineTo(cx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97);
    ctx.stroke();
  }
  ctx.restore();
}

const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
function norm(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}
const shade = (rgb, f) => [clamp(rgb[0] * f, 0, 255), clamp(rgb[1] * f, 0, 255), clamp(rgb[2] * f, 0, 255)];
