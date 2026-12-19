// Software 3D renderer on a 2D canvas: a painter-sorted polygon world
// (terrain mesh, sea, village, pines, runway, rings, clouds) lit by a
// time-of-day palette, so morning mail and last light feel different.

import { clamp, lerp, smoothstep, hash2, wrapAngle } from './random.js';
import {
  terrainHeight, RUNWAY, TREES, HOUSES, CLOUDS, BOATS, LIGHTHOUSE, HARBOUR,
} from './world.js';
import { planePolygons, drawPropBlur } from './plane.js';

const PALETTES = [
  { t: 0.0, skyTop: [58, 92, 158], skyMid: [126, 168, 214], horizon: [255, 205, 150], fog: [240, 205, 168], sun: [255, 214, 150], water: [38, 102, 138], light: [1.02, 0.94, 0.82], sunEl: 0.22 },
  { t: 0.45, skyTop: [44, 104, 196], skyMid: [110, 172, 228], horizon: [205, 232, 244], fog: [198, 224, 238], sun: [255, 244, 214], water: [30, 110, 158], light: [1.05, 1.03, 0.98], sunEl: 0.85 },
  { t: 0.72, skyTop: [52, 78, 150], skyMid: [128, 150, 205], horizon: [255, 178, 106], fog: [238, 190, 150], sun: [255, 190, 110], water: [36, 96, 140], light: [1.06, 0.9, 0.74], sunEl: 0.34 },
  { t: 1.0, skyTop: [30, 36, 78], skyMid: [92, 84, 138], horizon: [255, 128, 84], fog: [196, 132, 122], sun: [255, 140, 84], water: [30, 66, 104], light: [0.82, 0.7, 0.66], sunEl: 0.07 },
];

export function paletteFor(t) {
  let a = PALETTES[0], b = PALETTES[PALETTES.length - 1];
  for (let i = 0; i < PALETTES.length - 1; i++) {
    if (t >= PALETTES[i].t && t <= PALETTES[i + 1].t) { a = PALETTES[i]; b = PALETTES[i + 1]; break; }
  }
  const f = clamp((t - a.t) / Math.max(0.0001, b.t - a.t), 0, 1);
  const mix = (ca, cb) => ca.map((v, i) => lerp(v, cb[i], f));
  return {
    skyTop: mix(a.skyTop, b.skyTop), skyMid: mix(a.skyMid, b.skyMid),
    horizon: mix(a.horizon, b.horizon), fog: mix(a.fog, b.fog),
    sun: mix(a.sun, b.sun), water: mix(a.water, b.water),
    light: mix(a.light, b.light), sunEl: lerp(a.sunEl, b.sunEl, f),
    sunAz: lerp(1.15, -1.25, t), dusk: smoothstep(0.68, 0.95, t),
  };
}

const css = (c, alpha = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
function shade(rgb, light, fogColor, fogF) {
  return [
    lerp(rgb[0] * light[0], fogColor[0], fogF),
    lerp(rgb[1] * light[1], fogColor[1], fogF),
    lerp(rgb[2] * light[2], fogColor[2], fogF),
  ];
}

// Terrain mesh, built once: vertices on a 75 m grid, each triangle with
// a base colour from height, slope and a little seeded variation.
const GRID_STEP = 90, GRID_EXT = 3420;
const terrainTris = [];
{
  const n = Math.floor(GRID_EXT * 2 / GRID_STEP) + 1;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    heights[j * n + i] = terrainHeight(-GRID_EXT + i * GRID_STEP, -GRID_EXT + j * GRID_STEP);
  }
  const at = (i, j) => ({ x: -GRID_EXT + i * GRID_STEP, y: heights[j * n + i], z: -GRID_EXT + j * GRID_STEP });
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    terrainTris.push(makeTri(a, b, c, i, j), makeTri(b, d, c, i + 7, j + 3));
  }
}
function terrainColor(h, slope, vary) {
  let c;
  if (h < 1.2) c = [230, 208, 156];
  else if (h < 24) c = [140, 188, 96];
  else if (h < 72) c = [104, 164, 84];
  else if (h < 138) c = [76, 138, 80];
  else if (h < 205) c = [116, 132, 92];
  else c = [166, 156, 142];
  if (slope > 0.85) c = [128, 112, 94];
  const v = 0.9 + vary * 0.2;
  return [c[0] * v, c[1] * v, c[2] * v];
}
function makeTri(a, b, c, i, j) {
  const h = (a.y + b.y + c.y) / 3;
  const slope = Math.max(Math.abs(b.y - a.y), Math.abs(c.y - a.y)) / GRID_STEP;
  return { pts: [a, b, c], rgb: terrainColor(h, slope, hash2(i * 3, j * 5)), cx: (a.x + b.x + c.x) / 3, cz: (a.z + b.z + c.z) / 3 };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height;
    this.focal = this.H * 0.92;
  }

  cameraFor(state) {
    const p = state.plane;
    if (state.mode === 'title') {
      const a = state.clock * 0.045 + 2.4;
      return {
        pos: { x: Math.sin(a) * 780, y: 330, z: RUNWAY.centerZ + Math.cos(a) * 780 },
        heading: -a, pitch: -0.24, roll: 0,
      };
    }
    if (state.camera === 'cockpit') {
      return { pos: { x: p.x, y: p.y + 1.7, z: p.z }, heading: p.heading, pitch: p.pitch, roll: p.roll };
    }
    if (state.camera === 'tower') {
      return { pos: { x: 150, y: 92, z: 1380 }, heading: Math.atan2(p.x - 150, -(p.z - 1380)), pitch: clamp(Math.atan2(p.y - 92, Math.hypot(p.x - 150, p.z - 1380)), -0.3, 0.6), roll: 0 };
    }
    // Chase: behind and above, lagging the bank so she rolls inside frame.
    const back = 29, up = 9.5;
    const sh = Math.sin(p.heading), ch = Math.cos(p.heading);
    return {
      pos: { x: p.x - sh * back, y: p.y + up - Math.sin(p.pitch) * 8, z: p.z + ch * back },
      heading: p.heading, pitch: p.pitch * 0.55 - 0.155, roll: p.roll * 0.42,
    };
  }

  draw(state) {
    const { ctx, W, H } = this;
    const pal = paletteFor(state.timeOfDay);
    this.pal = pal;
    const cam = this.cameraFor(state);
    this.cam = cam;
    const cp = Math.cos(cam.pitch);
    this.fwd = { x: Math.sin(cam.heading) * cp, y: Math.sin(cam.pitch), z: -Math.cos(cam.heading) * cp };
    let right = norm(cross(this.fwd, { x: 0, y: 1, z: 0 }));
    let up = cross(right, this.fwd);
    const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
    this.right = { x: right.x * cr - up.x * sr, y: right.y * cr - up.y * sr, z: right.z * cr - up.z * sr };
    this.up = { x: right.x * sr + up.x * cr, y: right.y * sr + up.y * cr, z: right.z * sr + up.z * cr };
    this.sunDir = norm({ x: Math.sin(pal.sunAz), y: pal.sunEl, z: -Math.cos(pal.sunAz) * 0.55 });

    this.drawSky(state, pal);
    const items = [];
    this.collectSea(items, pal); // sea plane first: land always paints over it
    this.collectTerrain(items, pal);
    this.collectRunway(items, pal, state);
    this.collectScenery(items, pal, state);
    this.collectRings(items, pal, state);
    if (state.camera !== 'cockpit' && state.mode !== 'title') {
      for (const poly of planePolygons(state.plane, state)) this.pushPoly(items, poly.pts, poly.rgb, pal, poly.alpha ?? 1);
    }
    if (state.mode === 'title') {
      for (const poly of planePolygons(state.plane, state)) this.pushPoly(items, poly.pts, poly.rgb, pal, 1);
    }
    this.collectCrate(items, pal, state);
    this.collectClouds(items, pal, state);
    this.collectParticles(items, state);

    items.sort((a, b) => b.depth - a.depth);
    for (const item of items) {
      if (item.fn) item.fn(ctx);
      else {
        ctx.fillStyle = item.fill;
        ctx.beginPath();
        ctx.moveTo(item.pts[0].x, item.pts[0].y);
        for (let i = 1; i < item.pts.length; i++) ctx.lineTo(item.pts[i].x, item.pts[i].y);
        ctx.closePath(); ctx.fill();
        if (item.stroke) { ctx.strokeStyle = item.stroke; ctx.lineWidth = item.lineWidth || 1; ctx.stroke(); }
      }
    }
    if (state.camera === 'cockpit' && state.mode !== 'title') drawPropBlur(ctx, W, H, state);
    this.drawBirds(state);
    if (pal.dusk > 0.25) { // gentle vignette as the light goes
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(10,10,30,0)');
      g.addColorStop(1, `rgba(10,10,34,${0.34 * pal.dusk})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
  }

  // World point -> camera space {x right, y up, z forward} or null behind.
  toCam(p) {
    const dx = p.x - this.cam.pos.x, dy = p.y - this.cam.pos.y, dz = p.z - this.cam.pos.z;
    return {
      x: dx * this.right.x + dy * this.right.y + dz * this.right.z,
      y: dx * this.up.x + dy * this.up.y + dz * this.up.z,
      z: dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z,
    };
  }
  project(c) {
    return { x: this.W / 2 + c.x / c.z * this.focal, y: this.H / 2 - c.y / c.z * this.focal, z: c.z };
  }
  projectWorld(p) {
    const c = this.toCam(p);
    if (c.z < 2) return null;
    return this.project(c);
  }

  pushPoly(items, worldPts, rgb, pal, alpha = 1, opts = {}) {
    let camPts = worldPts.map((p) => this.toCam(p));
    camPts = clipNear(camPts, 2.5);
    if (camPts.length < 3) return;
    const depth = camPts.reduce((s, p) => s + p.z, 0) / camPts.length;
    if (depth > 8200) return;
    let pts = camPts.map((c) => this.project(c));
    if (opts.expand) { // close hairline gaps between mesh neighbours
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      pts = pts.map((p) => ({ x: cx + (p.x - cx) * opts.expand, y: cy + (p.y - cy) * opts.expand, z: p.z }));
    }
    // Cheap off-screen reject.
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    if (maxX < -80 || minX > this.W + 80 || maxY < -80 || minY > this.H + 80) return;
    const fogF = opts.noFog ? 0 : smoothstep(900, 6400, depth) * 0.88;
    const lit = opts.flat ? [1, 1, 1] : pal.light;
    const col = shade(rgb, lit, pal.fog, fogF);
    items.push({ pts, depth: depth + (opts.bias || 0), fill: css(col, alpha), stroke: opts.stroke, lineWidth: opts.lineWidth });
  }

  pushSprite(items, worldPos, fn, bias = 0) {
    const c = this.toCam(worldPos);
    if (c.z < 3 || c.z > 8200) return;
    const s = this.project(c);
    if (s.x < -260 || s.x > this.W + 260 || s.y < -260 || s.y > this.H + 260) return;
    items.push({ depth: c.z + bias, fn: (ctx) => fn(ctx, s, c.z) });
  }

  drawSky(state, pal) {
    const { ctx, W, H } = this;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, css(pal.skyTop));
    g.addColorStop(0.52, css(pal.skyMid));
    g.addColorStop(0.78, css(pal.horizon));
    g.addColorStop(1, css(pal.horizon));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Sun: disc plus a warm halo, placed by azimuth/elevation.
    const sunWorld = {
      x: this.cam.pos.x + this.sunDir.x * 6000,
      y: this.cam.pos.y + this.sunDir.y * 6000,
      z: this.cam.pos.z + this.sunDir.z * 6000,
    };
    const s = this.projectWorld(sunWorld);
    if (s) {
      const halo = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 340);
      halo.addColorStop(0, css(pal.sun, 0.95));
      halo.addColorStop(0.14, css(pal.sun, 0.5));
      halo.addColorStop(1, css(pal.sun, 0));
      ctx.fillStyle = halo; ctx.fillRect(s.x - 340, s.y - 340, 680, 680);
      ctx.fillStyle = css([255, 250, 235]);
      ctx.beginPath(); ctx.arc(s.x, s.y, 30, 0, Math.PI * 2); ctx.fill();
    }
    if (pal.dusk > 0.35) { // first stars
      ctx.fillStyle = `rgba(255,255,255,${0.75 * pal.dusk})`;
      for (let i = 0; i < 130; i++) {
        const x = hash2(i, 77) * W, y = hash2(i, 131) * H * 0.5;
        const tw = 0.6 + hash2(i, 9) * 1.4;
        ctx.globalAlpha = (0.35 + 0.65 * hash2(i, 55)) * pal.dusk;
        ctx.fillRect(x, y, tw, tw);
      }
      ctx.globalAlpha = 1;
    }
  }

  collectSea(items, pal) {
    // One vast sea plane under everything, shaded as a screen gradient
    // from the foggy horizon to deep water below the camera.
    const c = this.cam.pos, ext = 9500;
    const sh = Math.sin(this.cam.heading), ch = Math.cos(this.cam.heading);
    const corner = (side, ahead) => ({
      x: c.x + ch * side * ext + sh * ahead * ext,
      y: 0,
      z: c.z + sh * side * ext - ch * ahead * ext,
    });
    const world = [corner(-1, -0.25), corner(1, -0.25), corner(1, 1), corner(-1, 1)];
    let camPts = world.map((p) => this.toCam(p));
    camPts = clipNear(camPts, 2.5);
    if (camPts.length < 3) return;
    const pts = camPts.map((p) => this.project(p));
    const horizon = shade(pal.water, [1, 1, 1], pal.fog, 0.72);
    items.push({
      depth: 1e7,
      fn: (ctx) => {
        const g = ctx.createLinearGradient(0, this.H * 0.34, 0, this.H);
        g.addColorStop(0, css(horizon));
        g.addColorStop(0.45, css(pal.water));
        g.addColorStop(1, css(scale(pal.water, 0.72)));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath(); ctx.fill();
      },
    });
  }

  collectTerrain(items, pal) {
    const cam = this.cam.pos;
    for (const tri of terrainTris) {
      if (tri.pts[0].y < 0.4 && tri.pts[1].y < 0.4 && tri.pts[2].y < 0.4) continue; // seabed stays under the sea
      const dx = tri.cx - cam.x, dz = tri.cz - cam.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > 6800 * 6800) continue;
      if (dx * this.fwd.x + dz * this.fwd.z < -260) continue;
      // Sun shading from the triangle normal.
      const [a, b, c] = tri.pts;
      const n = norm(cross(sub(b, a), sub(c, a)));
      const lit = 0.7 + 0.48 * Math.max(0, dot(n, this.sunDir));
      const rgb = [tri.rgb[0] * lit, tri.rgb[1] * lit, tri.rgb[2] * lit];
      this.pushPoly(items, tri.pts, rgb, pal, 1, { expand: 1.02 });
    }
  }

  collectRunway(items, pal, state) {
    const y = RUNWAY.elevation + 0.45;
    const hw = RUNWAY.width / 2;
    const quad = (x0, z0, x1, z1, rgb, yy = y, alpha = 1) => this.pushPoly(items, [
      { x: x0, y: yy, z: z0 }, { x: x1, y: yy, z: z0 }, { x: x1, y: yy, z: z1 }, { x: x0, y: yy, z: z1 },
    ], rgb, pal, alpha, { bias: -55 });
    quad(-hw, RUNWAY.zNorth, hw, RUNWAY.zSouth, [52, 54, 62]);                    // asphalt
    quad(-hw - 46, 1400, -hw, 1830, [96, 98, 104]);                              // apron
    quad(-hw - 46, 1560, -hw, 1600, [80, 82, 88]);                               // taxiway link
    for (let i = 0; i < 8; i++) {                                               // threshold bars
      const x = -hw + 4 + i * 5.2;
      quad(x, RUNWAY.zSouth - 46, x + 3, RUNWAY.zSouth - 12, [238, 240, 242], y + 0.06);
      quad(x, RUNWAY.zNorth + 12, x + 3, RUNWAY.zNorth + 46, [238, 240, 242], y + 0.06);
    }
    for (let z = RUNWAY.zNorth + 80; z < RUNWAY.zSouth - 70; z += 62) {          // centreline
      quad(-1.1, z, 1.1, z + 34, [244, 246, 248], y + 0.06);
    }
    quad(-hw + 1, RUNWAY.zNorth, -hw + 2.4, RUNWAY.zSouth, [230, 232, 236], y + 0.05);
    quad(hw - 2.4, RUNWAY.zNorth, hw - 1, RUNWAY.zSouth, [230, 232, 236], y + 0.05);
    // Edge + threshold lights, brighter as the light fades.
    const glow = 0.35 + pal.dusk * 0.65;
    for (let z = RUNWAY.zNorth; z <= RUNWAY.zSouth; z += 90) {
      for (const sx of [-hw - 3, hw + 3]) {
        this.pushSprite(items, { x: sx, y: y + 1, z }, (ctx, s, depth) => {
          const r = clamp(260 / depth, 1.2, 6);
          ctx.fillStyle = `rgba(255,214,120,${glow})`;
          ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = `rgba(255,190,90,${glow * 0.28})`;
          ctx.beginPath(); ctx.arc(s.x, s.y, r * 3.1, 0, Math.PI * 2); ctx.fill();
        }, -4);
      }
    }
    // Harbour drop target: painted cross inside two rings.
    const ty = Math.max(2, terrainHeight(HARBOUR.x, HARBOUR.z)) + 0.7;
    const ringPts = (r) => Array.from({ length: 30 }, (_, i) => {
      const a = i / 30 * Math.PI * 2;
      return { x: HARBOUR.x + Math.cos(a) * r, y: ty, z: HARBOUR.z + Math.sin(a) * r };
    });
    this.pushPoly(items, ringPts(52), [232, 120, 70], pal, 0.5, { bias: -2 });
    this.pushPoly(items, ringPts(30), [250, 240, 220], pal, 0.55, { bias: -3 });
    quad(HARBOUR.x - 34, HARBOUR.z - 4, HARBOUR.x + 34, HARBOUR.z + 4, [214, 64, 48], ty + 0.1);
    quad(HARBOUR.x - 4, HARBOUR.z - 34, HARBOUR.x + 4, HARBOUR.z + 34, [214, 64, 48], ty + 0.1);
    // Windsock by the tower, streaming with the sortie wind.
    const wx = 92, wz = 1500, wy = RUNWAY.elevation;
    const wind = state.mission?.sortie.wind ?? 3;
    const flap = Math.sin(state.clock * 6) * 0.16;
    this.pushPoly(items, [
      { x: wx, y: wy + 13, z: wz }, { x: wx + 11 + wind, y: wy + 12.2 + flap * 4, z: wz + 2 },
      { x: wx + 11 + wind, y: wy + 10.6 + flap * 4, z: wz + 2 }, { x: wx, y: wy + 11.4, z: wz },
    ], [240, 128, 48], pal, 1, { bias: -3 });
  }

  collectScenery(items, pal, state) {
    const cam = this.cam.pos;
    // Pines: two-tone billboards, culled by distance.
    for (const t of TREES) {
      const dx = t.x - cam.x, dz = t.z - cam.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1950) continue;
      const h = 23 * t.s, w = 8.6 * t.s;
      const rx = -dz / (dist || 1), rz = dx / (dist || 1);
      const base = { x: t.x, y: t.y, z: t.z };
      const apex = { x: t.x, y: t.y + h, z: t.z };
      const left = { x: t.x - rx * w, y: t.y + h * 0.16, z: t.z - rz * w };
      const right = { x: t.x + rx * w, y: t.y + h * 0.16, z: t.z + rz * w };
      const tone = 0.82 + t.tone * 0.4;
      this.pushPoly(items, [left, apex, base], [34 * tone, 84 * tone, 52 * tone], pal);
      this.pushPoly(items, [base, apex, right], [26 * tone, 68 * tone, 44 * tone], pal);
    }
    // Houses, hangar and tower as shaded boxes with pitched roofs.
    const walls = [[238, 228, 208], [232, 196, 168], [196, 214, 226], [244, 238, 226], [222, 182, 160]];
    const roofs = [[168, 74, 54], [120, 84, 70], [84, 96, 112], [178, 96, 60]];
    for (const hs of HOUSES) {
      if (Math.hypot(hs.x - cam.x, hs.z - cam.z) > 3000) continue;
      const wall = hs.hangar ? [150, 164, 168] : walls[Math.floor(hs.wall * walls.length) % walls.length];
      const roof = hs.hangar ? [96, 110, 118] : roofs[Math.floor(hs.roof * roofs.length) % roofs.length];
      boxPolys(hs).forEach((face, i) => {
        const rgb = i < 4 ? scale(wall, [0.78, 0.92, 1.0, 0.86][i]) : scale(roof, i === 4 ? 1.0 : 0.8);
        this.pushPoly(items, face, rgb, pal);
      });
      if (hs.tower) { // lit cab
        this.pushSprite(items, { x: hs.x, y: hs.y + hs.hgt + 3, z: hs.z }, (ctx, s, depth) => {
          const r = clamp(1500 / depth, 2, 15);
          ctx.fillStyle = `rgba(170,225,245,${0.55 + pal.dusk * 0.4})`;
          ctx.fillRect(s.x - r, s.y - r * 0.55, r * 2, r * 1.1);
        }, -6);
      }
    }
    // Lighthouse: striped stack, lamp, and a rotating beam at dusk.
    const lh = LIGHTHOUSE;
    for (let i = 0; i < 5; i++) {
      const y0 = lh.y + i * 11, r = 9 - i * 0.9;
      const seg = (yy, rr) => Array.from({ length: 8 }, (_, k) => {
        const a = k / 8 * Math.PI * 2;
        return { x: lh.x + Math.cos(a) * rr, y: yy, z: lh.z + Math.sin(a) * rr };
      });
      const lo = seg(y0, r), hi = seg(y0 + 11, r - 0.9);
      for (let k = 0; k < 8; k++) {
        this.pushPoly(items, [lo[k], lo[(k + 1) % 8], hi[(k + 1) % 8], hi[k]],
          i % 2 ? [206, 64, 52] : [242, 240, 234], pal);
      }
    }
    this.pushSprite(items, { x: lh.x, y: lh.y + 58, z: lh.z }, (ctx, s, depth) => {
      const r = clamp(900 / depth, 2, 12);
      ctx.fillStyle = `rgba(255,236,170,${0.5 + pal.dusk * 0.5})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
      if (pal.dusk > 0.3) {
        const a = state.clock * 0.55;
        ctx.fillStyle = `rgba(255,240,190,${0.16 * pal.dusk})`;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + Math.cos(a) * 330, s.y + Math.sin(a) * 60 - 26);
        ctx.lineTo(s.x + Math.cos(a) * 330, s.y + Math.sin(a) * 60 + 26);
        ctx.closePath(); ctx.fill();
      }
    }, -8);
    // Fishing boats with white sails on the harbour water.
    for (const b of BOATS) {
      if (Math.hypot(b.x - cam.x, b.z - cam.z) > 3400) continue;
      const bob = Math.sin(state.clock * 0.9 + b.x * 0.01) * 0.5;
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const pt = (lx, ly, lz) => ({ x: b.x + (lx * c - lz * s) * b.s, y: ly * b.s + bob, z: b.z + (lx * s + lz * c) * b.s });
      this.pushPoly(items, [pt(-7, 0.4, -2.2), pt(7, 0.4, -2.2), pt(5, 2.6, 0), pt(-5, 2.6, 0)],
        b.tone > 0.5 ? [176, 84, 60] : [70, 110, 140], pal);
      this.pushPoly(items, [pt(0, 3, 0), pt(0, 15, 0), pt(6.4, 3.4, 0)], [248, 246, 238], pal);
      this.pushPoly(items, [pt(0, 3, 0), pt(-5.4, 3.4, 0), pt(0, 12.5, 0)], [238, 232, 218], pal);
    }
  }

  collectRings(items, pal, state) {
    const m = state.mission;
    if (!m || state.mode === 'title') return;
    m.legs.forEach((leg, idx) => {
      if (leg.kind !== 'ring' || idx < m.leg) return;
      const active = idx === m.leg;
      const prev = m.legs[idx - 1];
      const from = prev && prev.x !== undefined ? prev : { x: 0, y: 120, z: RUNWAY.centerZ };
      let nx = leg.x - from.x, nz = leg.z - from.z;
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const rx = -nz, rz = nx; // ring plane axes: horizontal + vertical
      const R = 34;
      const pulse = active ? 1 + Math.sin(state.clock * 4.2) * 0.035 : 1;
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const a = i / 36 * Math.PI * 2;
        pts.push({
          x: leg.x + rx * Math.cos(a) * R * pulse,
          y: leg.y + Math.sin(a) * R * pulse,
          z: leg.z + rz * Math.cos(a) * R * pulse,
        });
      }
      const center = { x: leg.x, y: leg.y, z: leg.z };
      // Beacon column so the next gate reads from across the island.
      if (active) {
        this.pushPoly(items, [
          { x: leg.x - 3, y: terrainHeight(leg.x, leg.z), z: leg.z },
          { x: leg.x + 3, y: terrainHeight(leg.x, leg.z), z: leg.z },
          { x: leg.x + 3, y: leg.y, z: leg.z }, { x: leg.x - 3, y: leg.y, z: leg.z },
        ], [255, 196, 84], pal, 0.13, { flat: true, noFog: true, bias: -6 });
      }
      this.pushSprite(items, center, (ctx, s, depth) => {
        const screen = pts.map((p) => this.projectWorld(p)).filter(Boolean);
        if (screen.length < 10) return;
        const width = clamp(2400 / depth, 2.2, 17);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = active ? 'rgba(255,176,64,0.34)' : 'rgba(94,200,196,0.20)';
        ctx.lineWidth = width * 2.7;
        tracePath(ctx, screen); ctx.stroke();
        ctx.strokeStyle = active ? '#ffc44d' : 'rgba(120,220,214,0.85)';
        ctx.lineWidth = width;
        tracePath(ctx, screen); ctx.stroke();
        ctx.strokeStyle = active ? 'rgba(255,246,220,0.95)' : 'rgba(220,250,248,0.7)';
        ctx.lineWidth = Math.max(1, width * 0.34);
        tracePath(ctx, screen); ctx.stroke();
        if (active) { // chevrons pointing through the gate
          ctx.fillStyle = 'rgba(255,220,150,0.95)';
          const bob = Math.sin(state.clock * 4.2) * 4;
          ctx.beginPath();
          ctx.moveTo(s.x - 13, s.y - 8 + bob); ctx.lineTo(s.x + 13, s.y - 8 + bob); ctx.lineTo(s.x, s.y + 9 + bob);
          ctx.closePath(); ctx.fill();
        }
      }, -10);
    });
  }

  collectCrate(items, pal, state) {
    const c = state.mission?.crate;
    if (!c) return;
    const s = 2.1;
    const corners = [];
    for (const dy of [-s, s]) for (const dz of [-s, s]) for (const dx of [-s, s]) {
      corners.push({ x: c.x + dx, y: c.y + dy, z: c.z + dz });
    }
    const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
    faces.forEach((f, i) => this.pushPoly(items, f.map((k) => corners[k]),
      i === 1 ? [196, 64, 52] : [176, 128, 78], pal, 1, { bias: -4 }));
    if (!c.landed && c.chute > 0.15) { // parachute canopy + lines
      const top = { x: c.x, y: c.y + 11 * c.chute, z: c.z };
      this.pushSprite(items, top, (ctx, sPos, depth) => {
        const r = clamp(5200 / depth, 4, 64) * c.chute;
        ctx.fillStyle = 'rgba(238,92,64,0.94)';
        ctx.beginPath(); ctx.arc(sPos.x, sPos.y, r, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(250,240,222,0.94)';
        ctx.beginPath(); ctx.arc(sPos.x, sPos.y, r * 0.55, Math.PI, 0); ctx.closePath(); ctx.fill();
        const cratePos = this.projectWorld({ x: c.x, y: c.y + 2, z: c.z });
        if (cratePos) {
          ctx.strokeStyle = 'rgba(40,36,32,0.75)'; ctx.lineWidth = 1.2;
          for (const fx of [-0.92, -0.35, 0.35, 0.92]) {
            ctx.beginPath(); ctx.moveTo(sPos.x + fx * r, sPos.y); ctx.lineTo(cratePos.x, cratePos.y); ctx.stroke();
          }
        }
      }, -6);
    }
  }

  collectClouds(items, pal, state) {
    for (const cloud of CLOUDS) {
      const drift = (state.clock * 3.2) % 9000;
      const pos = { x: cloud.x + drift * 0.12, y: cloud.y, z: cloud.z };
      if (Math.hypot(pos.x - this.cam.pos.x, pos.z - this.cam.pos.z) > 6800) continue;
      this.pushSprite(items, pos, (ctx, s, depth) => {
        const base = clamp(cloud.s * 520 / depth, 5, 260);
        const warm = pal.dusk;
        for (let i = 0; i < cloud.puffs + 3; i++) {
          const ox = (hash2(cloud.seed * 10 + i, 3) - 0.5) * base * 2.1;
          const oy = (hash2(cloud.seed * 10 + i, 8) - 0.5) * base * 0.3;
          const r = base * (0.26 + hash2(cloud.seed * 10 + i, 5) * 0.26);
          const g = ctx.createRadialGradient(s.x + ox, s.y + oy - r * 0.35, r * 0.1, s.x + ox, s.y + oy, r);
          g.addColorStop(0, `rgba(${255 - warm * 30},${246 - warm * 58},${238 - warm * 70},0.62)`);
          g.addColorStop(0.72, `rgba(${238 - warm * 44},${228 - warm * 66},${230 - warm * 62},0.34)`);
          g.addColorStop(1, 'rgba(230,225,235,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.ellipse(s.x + ox, s.y + oy, r * 1.35, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
        }
      }, 60);
    }
  }

  collectParticles(items, state) {
    for (const pt of state.particles) {
      this.pushSprite(items, pt, (ctx, s, depth) => {
        const r = clamp(pt.size * 620 / depth, 0.8, 42);
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1) * (pt.alpha ?? 0.8);
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }, -5);
    }
    // Plane shadow: a soft ellipse that keeps height honest on approach.
    const p = state.plane;
    if (state.mode !== 'title' && state.camera !== 'cockpit') {
      const gy = Math.max(0, terrainHeight(p.x, p.z)) + 0.7;
      const agl = p.y - gy;
      if (agl < 420) {
        this.pushSprite(items, { x: p.x + agl * 0.24, y: gy, z: p.z + agl * 0.1 }, (ctx, s, depth) => {
          const r = clamp(5200 / depth, 3, 90) * (1 + agl / 380);
          ctx.fillStyle = `rgba(18,26,22,${clamp(0.42 - agl / 1100, 0.05, 0.42)})`;
          ctx.beginPath(); ctx.ellipse(s.x, s.y, r, r * 0.34, -p.heading * 0.4, 0, Math.PI * 2); ctx.fill();
        }, 4);
      }
    }
  }

  drawBirds(state) {
    const { ctx } = this;
    ctx.strokeStyle = 'rgba(30,34,48,0.8)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const a = state.clock * 0.14 + i * 0.9;
      const pos = { x: -900 + Math.cos(a) * (260 + i * 36), y: 390 + Math.sin(state.clock * 0.7 + i) * 16, z: -500 + Math.sin(a) * (260 + i * 36) };
      const s = this.projectWorld(pos);
      if (!s || s.z > 2600) continue;
      const flap = Math.sin(state.clock * 7 + i * 1.7) * 5;
      const w = clamp(900 / s.z, 2, 13);
      ctx.beginPath();
      ctx.moveTo(s.x - w, s.y + flap); ctx.quadraticCurveTo(s.x - w * 0.4, s.y - 3, s.x, s.y);
      ctx.quadraticCurveTo(s.x + w * 0.4, s.y - 3, s.x + w, s.y + flap);
      ctx.stroke();
    }
  }
}

function tracePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
function norm(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}
const scale = (rgb, f) => [rgb[0] * f, rgb[1] * f, rgb[2] * f];

function clipNear(pts, near) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (a.z >= near) out.push(a);
    if ((a.z >= near) !== (b.z >= near)) {
      const t = (near - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: near });
    }
  }
  return out;
}

// Box walls (4) then roof slopes (2), rotated about the house centre.
function boxPolys(hs) {
  const c = Math.cos(hs.rot), s = Math.sin(hs.rot);
  const pt = (lx, ly, lz) => ({
    x: hs.x + lx * c - lz * s, y: hs.y + ly, z: hs.z + lx * s + lz * c,
  });
  const w = hs.w / 2, d = hs.d / 2, h = hs.hgt;
  const ridge = h + Math.min(w, d) * 0.62;
  return [
    [pt(-w, 0, -d), pt(w, 0, -d), pt(w, h, -d), pt(-w, h, -d)],
    [pt(w, 0, -d), pt(w, 0, d), pt(w, h, d), pt(w, h, -d)],
    [pt(w, 0, d), pt(-w, 0, d), pt(-w, h, d), pt(w, h, d)],
    [pt(-w, 0, d), pt(-w, 0, -d), pt(-w, h, -d), pt(-w, h, d)],
    [pt(-w - 1.4, h, -d - 1.4), pt(w + 1.4, h, -d - 1.4), pt(w + 1.4, ridge, 0), pt(-w - 1.4, ridge, 0)],
    [pt(w + 1.4, h, d + 1.4), pt(-w - 1.4, h, d + 1.4), pt(-w - 1.4, ridge, 0), pt(w + 1.4, ridge, 0)],
  ];
}
export { wrapAngle };
