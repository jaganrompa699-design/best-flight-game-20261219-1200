// The Ember Coast: one island, one runway, a fishing village, a harbour
// and a lighthouse, all derived from an analytic height field so physics,
// rendering and collision always agree about where the ground is.

import { makeRng, clamp, lerp, smoothstep } from './random.js';

export const SEA_LEVEL = 0;
export const WORLD_RADIUS = 3600;

// Runway 36: threshold at the south end, take-off roll runs north (-z).
export const RUNWAY = {
  x: 0, zSouth: 1880, zNorth: 1160, width: 46, elevation: 16,
  get length() { return this.zSouth - this.zNorth; },
  get centerZ() { return (this.zSouth + this.zNorth) / 2; },
};

const PEAKS = [
  // x, z, height, radius — the island's spine and shoulders
  [-420, -620, 148, 980], [520, -980, 128, 860], [-980, 240, 94, 760],
  [880, 420, 78, 700], [60, -1560, 108, 820], [-1420, -820, 66, 640],
  [1480, -420, 60, 620], [-620, 980, 42, 560], [760, 1180, 36, 520],
];

function ridgeNoise(x, z) {
  return Math.sin(x * 0.0016 + Math.sin(z * 0.0011) * 2.1) * 26
    + Math.sin(z * 0.0023 + Math.sin(x * 0.0014) * 1.7) * 18
    + Math.sin((x + z) * 0.0042) * 7
    + Math.sin(x * 0.011) * Math.cos(z * 0.009) * 3.2;
}

export function terrainHeight(x, z) {
  const d = Math.hypot(x, z * 0.92);
  let h = 66 * Math.exp(-(d * d) / (2 * 1750 * 1750)) - 24;
  for (const [px, pz, ph, pr] of PEAKS) {
    const dx = x - px, dz = z - pz;
    h += ph * Math.exp(-(dx * dx + dz * dz) / (2 * pr * pr * 0.42));
  }
  h += ridgeNoise(x, z) * 0.55 * smoothstep(-20, 60, h);
  // A sheltered bay bites into the east coast where the harbour sits.
  const bay = Math.exp(-(((x - 2050) ** 2) + ((z - 760) ** 2)) / (2 * 620 * 620));
  h -= bay * 62;
  // Flatten the airfield plateau and its apron.
  const fx = smoothstep(210, 90, Math.abs(x - RUNWAY.x));
  const fz = smoothstep(560, 430, Math.abs(z - RUNWAY.centerZ));
  h = lerp(h, RUNWAY.elevation, Math.min(fx, fz));
  // Flatten the village terrace above the harbour.
  const vd = Math.hypot(x - 1290, z - 760);
  h = lerp(h, 34, smoothstep(430, 230, vd) * 0.92);
  return h;
}

export function isOnRunway(x, z, margin = 0) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin
    && z >= RUNWAY.zNorth - margin && z <= RUNWAY.zSouth + margin;
}

// ---- placed scenery (seeded once, shared by render + collision) ----

function scatterTrees() {
  const rng = makeRng(20261219);
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 720; i++) {
    const x = (rng() * 2 - 1) * 2950, z = (rng() * 2 - 1) * 2950;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 235) continue;
    const slope = Math.abs(terrainHeight(x + 24, z) - h) + Math.abs(terrainHeight(x, z + 24) - h);
    if (slope > 17) continue;
    if (Math.abs(x) < 190 && z > 980 && z < 2080) continue;      // airfield
    if (Math.hypot(x - 1290, z - 760) < 300) continue;           // village
    trees.push({ x, z, y: h, s: 0.75 + rng() * 0.9, tone: rng() });
  }
  return trees;
}

function buildVillage() {
  const rng = makeRng(7411);
  const houses = [];
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2, r = 40 + rng() * 240;
    const x = 1290 + Math.cos(a) * r, z = 760 + Math.sin(a) * r * 0.78;
    const h = terrainHeight(x, z);
    if (h < 8) continue;
    houses.push({
      x, z, y: h, w: 16 + rng() * 16, d: 14 + rng() * 14,
      hgt: 9 + rng() * 10, rot: Math.round(rng() * 3) * Math.PI / 2 + (rng() - 0.5) * 0.3,
      wall: rng(), roof: rng(),
    });
  }
  // Airfield buildings: hangar, tower, fuel shed beside the apron.
  houses.push({ x: -150, z: 1560, y: RUNWAY.elevation, w: 74, d: 46, hgt: 20, rot: 0, wall: 0.15, roof: 0.85, hangar: true });
  houses.push({ x: 132, z: 1420, y: RUNWAY.elevation, w: 20, d: 20, hgt: 34, rot: 0, wall: 0.55, roof: 0.2, tower: true });
  houses.push({ x: 118, z: 1640, y: RUNWAY.elevation, w: 30, d: 20, hgt: 11, rot: 0, wall: 0.8, roof: 0.5 });
  houses.push({ x: -128, z: 1780, y: RUNWAY.elevation, w: 34, d: 22, hgt: 12, rot: 0, wall: 0.35, roof: 0.65 });
  return houses;
}

function buildClouds() {
  const rng = makeRng(90210);
  const clouds = [];
  for (let i = 0; i < 44; i++) {
    const a = rng() * Math.PI * 2, r = 500 + rng() * 3800;
    clouds.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r,
      y: 560 + rng() * 380, s: 90 + rng() * 190, puffs: 4 + (rng() * 4 | 0), seed: rng() * 100,
    });
  }
  return clouds;
}

function buildBoats() {
  const rng = makeRng(5150);
  const boats = [];
  for (let i = 0; i < 14; i++) {
    const x = 1750 + rng() * 900, z = 250 + rng() * 1100;
    if (terrainHeight(x, z) > -4) continue;
    boats.push({ x, z, rot: rng() * Math.PI * 2, s: 0.8 + rng() * 0.9, tone: rng() });
  }
  boats.push({ x: -2350, z: 1150, rot: 0.7, s: 1.6, tone: 0.4 });
  boats.push({ x: 2550, z: -1250, rot: -0.4, s: 1.8, tone: 0.8 });
  return boats;
}

export const TREES = scatterTrees();
export const HOUSES = buildVillage();
export const CLOUDS = buildClouds();
export const BOATS = buildBoats();
export const LIGHTHOUSE = { x: -1980, z: 1080, y: Math.max(6, terrainHeight(-1980, 1080)) };
export const HARBOUR = { x: 1470, z: 760 };

// The three sorties. Rings are gates to thread; a drop is a parachute
// delivery over a marked target; every sortie ends back on runway 36.
export const SORTIES = [
  {
    name: 'Sortie 1 · Morning Mail', time: 0.30, wind: 2.5,
    brief: 'Take off on runway 36, thread the five mail rings over the coast, then land back home.',
    rings: [
      { x: 0, y: 210, z: 620 }, { x: -560, y: 300, z: -60 }, { x: -1080, y: 360, z: -760 },
      { x: -420, y: 430, z: -1420 }, { x: 520, y: 380, z: -1080 },
    ],
    drop: null, par: 210,
  },
  {
    name: 'Sortie 2 · Harbour Medicine', time: 0.52, wind: 4.5,
    brief: 'Carry the medicine crate east: two rings, a parachute drop on the harbour target, then home.',
    rings: [
      { x: 420, y: 260, z: 820 }, { x: 1080, y: 330, z: 520 },
    ],
    drop: { x: HARBOUR.x, z: HARBOUR.z, y: 26 },
    ringsAfter: [
      { x: 980, y: 360, z: 1400 }, { x: 380, y: 300, z: 1980 },
    ],
    par: 240,
  },
  {
    name: 'Sortie 3 · Last Light', time: 0.86, wind: 7,
    brief: 'Dusk, a rising wind and six rings around the spine. Bring her home before dark.',
    rings: [
      { x: -380, y: 250, z: 700 }, { x: -1240, y: 330, z: -180 }, { x: -760, y: 420, z: -1180 },
      { x: 240, y: 460, z: -1660 }, { x: 1240, y: 370, z: -760 }, { x: 1180, y: 300, z: 420 },
    ],
    drop: null, par: 300,
  },
];

export function groundAt(x, z) {
  return Math.max(SEA_LEVEL, terrainHeight(x, z));
}
export { clamp };
