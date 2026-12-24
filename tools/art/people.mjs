/** Tailors 1930s clothes around free base bodies and writes one GLB per person. See README.md. */
import { mergeDocuments, weld } from '@gltf-transform/functions';
import { mat4, vec3 } from 'gl-matrix';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DIR, finish, io, sharp } from './lib.mjs';

export const PEOPLE = {
  otto:    { sex: 'Male', skin: 'Ligh', hair: 'Hair_SimpleParted', hairTint: '#5a3d28', cloth: ['#2b3040', 'stripe'], tie: '#6d1f22', face: [1, 1, 1], brow: 0.003 },
  emil:    { sex: 'Male', skin: 'Ligh', hair: 'Hair_SimpleParted', beard: true, hairTint: '#cfc8bb', cloth: ['#3a3733', 'tweed'], tie: '#2d3f58', belly: 0.05, glasses: true, face: [1.04, 1.06, 0.98], brow: 0.006, tone: [1.04, 0.97, 0.95] },
  viktor:  { sex: 'Male', skin: 'Dark', hair: 'Hair_Buzzed', hairTint: '#1c1614', cloth: ['#4a3a2a', 'check'], tie: '#1f4038', double: true, tone: [0.5, 0.42, 0.38], face: [1.02, 1.04, 1.0], brow: 0.004 },
  konrad:  { sex: 'Male', skin: 'Ligh', hair: 'Hair_Buzzed', beard: true, hairTint: '#7a4426', cloth: ['#26282b', 'plain'], tie: '#8a6a2c', belly: 0.03, double: true, face: [1.07, 1.12, 0.97], brow: 0.001, tone: [1.05, 0.95, 0.92] },
  anton:   { sex: 'Male', skin: 'Dark', hair: 'Hair_Buzzed', beard: true, hairTint: '#3a3634', cloth: ['#4c5058', 'stripe'], tie: '#5a2036', tone: [0.72, 0.62, 0.55], glasses: true, face: [0.98, 0.98, 1.03], brow: 0.005 },
  felix:   { sex: 'Male', skin: 'Ligh', hair: 'Hair_SimpleParted', hairTint: '#a8804a', cloth: ['#57503f', 'tweed'], tie: '#33302c', face: [0.95, 0.9, 1.03], brow: 0.008, tone: [1.06, 1.02, 1.0] },
  greta:   { sex: 'Female', skin: 'Light', hair: 'Hair_Long', hairTint: '#c49a5c', cloth: ['#243a3c', 'plain'], tie: '#d8cdb4', face: [1, 0.96, 1], brow: 0.007, tone: [1.06, 1.02, 1.0] },
  ilse:    { sex: 'Female', skin: 'Light', hair: 'Hair_Buns', hairTint: '#3b2419', cloth: ['#5a2a2c', 'tweed'], tie: '#e0d6c0', glasses: true, face: [0.97, 0.94, 1.02], brow: 0.006 },
  marta:   { sex: 'Female', skin: 'Dark', hair: 'Hair_Long', hairTint: '#1d1512', cloth: ['#3d3a4c', 'stripe'], tie: '#c9b27a', tone: [0.55, 0.46, 0.42], face: [1.02, 1, 1], brow: 0.006 },
  helene:  { sex: 'Female', skin: 'Light', hair: 'Hair_Buns', hairTint: '#b9b3a8', cloth: ['#40443a', 'check'], tie: '#d9d2c4', face: [1.03, 1.04, 0.99], brow: 0.005, tone: [1.04, 0.97, 0.95] },
};

const ARM = /^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)_/;
const HAND = /^(hand|index|middle|ring|pinky|thumb)_/;
const HEAD = /^(Head|neck_01)$/;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/* ---------- cloth surface ---------- */

/** Welded copy of a skinned primitive: positions, weight maps and triangles. */
function readBody(node) {
  const names = node.getSkin().listJoints().map((j) => j.getName());
  const prim = node.getMesh().listPrimitives()[0];
  const get = (n) => prim.getAttribute(n);
  const ids = new Map(), at = [], verts = [];
  for (let v = 0; v < get('POSITION').getCount(); v++) {
    const p = get('POSITION').getElement(v, []);
    const key = p.map((x) => Math.round(x * 2e4)).join();
    if (!ids.has(key)) {
      const w = new Map(), j = get('JOINTS_0').getElement(v, []);
      get('WEIGHTS_0').getElement(v, []).forEach((x, i) => x > 0 && w.set(j[i], (w.get(j[i]) ?? 0) + x));
      ids.set(key, verts.length);
      verts.push({ p, o: p, w });
    }
    at.push(ids.get(key));
  }
  const idx = prim.getIndices().getArray(), tris = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = [at[idx[i]], at[idx[i + 1]], at[idx[i + 2]]];
    if (new Set(t).size === 3) tris.push(t);
  }
  return { names, verts, tris };
}
const share = (names, w, re) => { let s = 0; for (const [j, x] of w) if (re.test(names[j])) s += x; return s; };

function normals(verts, tris) {
  const n = verts.map(() => [0, 0, 0]);
  for (const t of tris) {
    const [a, b, c] = t.map((i) => verts[i].p);
    const x = vec3.cross([], vec3.subtract([], b, a), vec3.subtract([], c, a));
    for (const i of t) vec3.add(n[i], n[i], x);
  }
  return n.map((v) => vec3.normalize(v, v));
}
function smooth(body, rounds, k = 0.6) {
  const near = body.verts.map(() => new Set());
  for (const [a, b, c] of body.tris) { near[a].add(b).add(c); near[b].add(a).add(c); near[c].add(a).add(b); }
  for (let r = 0; r < rounds; r++) {
    const next = body.verts.map((v, i) => {
      const m = [0, 0, 0];
      for (const j of near[i]) vec3.add(m, m, body.verts[j].p);
      return vec3.lerp([], v.p, vec3.scale(m, m, 1 / (near[i].size || 1)), k);
    });
    next.forEach((p, i) => (body.verts[i].p = p));
  }
}

const mixW = (list) => {
  const out = new Map();
  for (const [w, k] of list) for (const [j, x] of w) out.set(j, (out.get(j) ?? 0) + x * k);
  return out;
};

/** Cuts a surface along a plane field (keep where f > 0) with a clean edge. */
function cut({ verts, tris }, f) {
  const out = { verts: [...verts], tris: [] }, seam = new Map(), d = verts.map(f);
  const mid = (a, b) => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (!seam.has(key)) {
      const t = d[a] / (d[a] - d[b]);
      seam.set(key, out.verts.length);
      out.verts.push({
        p: vec3.lerp([], verts[a].p, verts[b].p, t), o: vec3.lerp([], verts[a].o, verts[b].o, t),
        w: mixW([[verts[a].w, 1 - t], [verts[b].w, t]]),
      });
    }
    return seam.get(key);
  };
  for (const t of tris) {
    const poly = [];
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3];
      if (d[a] > 0) poly.push(a);
      if (d[a] > 0 !== d[b] > 0) poly.push(mid(a, b));
    }
    for (let i = 2; i < poly.length; i++) out.tris.push([poly[0], poly[i - 1], poly[i]]);
  }
  return out;
}

/** Body weights near any point, for pieces that are not body surface themselves. */
function weigher(body, filter = () => true) {
  const pool = body.verts.filter(filter);
  return (p, n = 8) => {
    const near = [];
    for (const v of pool) {
      const d = vec3.squaredDistance(p, v.p);
      if (near.length < n || d < near[near.length - 1][1]) {
        near.push([v, d]); near.sort((a, b) => a[1] - b[1]);
        if (near.length > n) near.pop();
      }
    }
    const k = near.map(([, d]) => 1 / (d + 2e-4)), sum = k.reduce((a, b) => a + b);
    return mixW(near.map(([v], i) => [v.w, k[i] / sum]));
  };
}

/** Front surface height, found by dropping a line onto the triangles. */
function frontOf({ verts, tris }) {
  const cells = new Map(), S = 0.03;
  for (const t of tris) {
    const q = t.map((i) => verts[i].p);
    if (Math.max(...q.map((p) => p[2])) < -0.06) continue;
    const lo = [0, 1].map((k) => Math.floor(Math.min(...q.map((p) => p[k])) / S)), hi = [0, 1].map((k) => Math.floor(Math.max(...q.map((p) => p[k])) / S));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) { const k = `${x}_${y}`; (cells.get(k) ?? cells.set(k, []).get(k)).push(q); }
  }
  return (x, y) => {
    let best = null;
    for (const [a, b, c] of cells.get(`${Math.floor(x / S)}_${Math.floor(y / S)}`) ?? []) {
      const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(det) < 1e-12) continue;
      const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det;
      const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const z = u * a[2] + v * b[2] + (1 - u - v) * c[2];
      if (best === null || z > best) best = z;
    }
    return best;
  };
}

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const side = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (q[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (q[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...side(p), ...side(p.reverse())];
}

/** A hanging tube (jacket skirt, skirt) hulled around hips and both legs. */
function drape(body, rows, segments, ease_) {
  const legs = body.verts.filter((v) => v.p[1] > 0.3 && v.p[1] < 1.2 && share(body.names, v.w, ARM) < 0.3);
  const near = weigher(body, (v) => share(body.names, v.w, ARM) < 0.1 && v.p[1] > 0.3 && v.p[1] < 1.25);
  const J = (n) => body.names.indexOf(n);
  // Hanging cloth is shared between both legs, so it stretches across a lap.
  const weigh = (p) => {
    const [x, y] = p, left = ease(-0.14, 0.14, x), knee = 0.85 * ease(0.6, 0.46, y);
    const hang = new Map([[J('thigh_l'), left * (1 - knee)], [J('thigh_r'), (1 - left) * (1 - knee)], [J('calf_l'), left * knee], [J('calf_r'), (1 - left) * knee]]);
    const k = ease(1.0, 0.84, y);
    return mixW([[near(p, 14), 1 - k], [hang, k]]);
  };
  const radii = rows.map((y) => {
    const h = hull(legs.filter((v) => Math.abs(v.p[1] - y) < 0.022).map((v) => [v.p[0], v.p[2] + 0.02]));
    return Array.from({ length: segments }, (_, s) => {
      const a = (s / segments) * Math.PI * 2, d = [Math.sin(a), Math.cos(a)];
      let r = 0;
      h.forEach((p, i) => {
        const q = h[(i + 1) % h.length], e = [q[0] - p[0], q[1] - p[1]], det = d[0] * -e[1] + d[1] * e[0];
        if (Math.abs(det) < 1e-9) return;
        const t = (p[0] * -e[1] + p[1] * e[0]) / det, u = (d[0] * p[1] - d[1] * p[0]) / det;
        if (t > 0 && u >= -0.001 && u <= 1.001) r = Math.max(r, t);
      });
      return r;
    });
  });
  for (let k = 0; k < 3; k++) for (let i = rows.length - 2; i > 0; i--) for (let s = 0; s < segments; s++) radii[i][s] = (radii[i - 1][s] + radii[i][s] * 2 + radii[i + 1][s]) / 4;
  const verts = [], tris = [];
  rows.forEach((y, i) => {
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2, r = radii[i][s % segments] + ease_(i / (rows.length - 1), a);
      const p = [Math.sin(a) * r, y, Math.cos(a) * r - 0.02];
      verts.push({ p, o: p, w: weigh(p, 14), uv: [(a * 0.19) / 0.25, y / 0.25] });
      if (i && s) { const c = i * (segments + 1) + s, u = c - segments - 1; tris.push([u - 1, c - 1, c], [u - 1, c, u]); }
    }
  });
  return { verts, tris };
}

/* ---------- collecting parts ---------- */

class Wardrobe {
  parts = new Map();
  add(material, { verts, tris }, uvOf) {
    const part = this.parts.get(material) ?? this.parts.set(material, []).get(material);
    const used = new Map(), list = [];
    const idx = tris.map((t) => t.map((i) => { if (!used.has(i)) { used.set(i, list.length); list.push(verts[i]); } return used.get(i); }));
    const n = normals(list, idx);
    part.push({ verts: list.map((v, i) => ({ ...v, n: n[i], uv: v.uv ?? uvOf?.(v, n[i]) ?? [0, 0] })), tris: idx });
  }
  /** A grid of points `at(u, v)`; both directions 0..1. */
  sheet(material, nu, nv, at, weigh, uv) {
    const verts = [], tris = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i / nu, j / nv);
      verts.push({ p, w: weigh(p), uv: uv?.(p, i / nu, j / nv) ?? [p[0] / 0.25, p[1] / 0.25] });
      if (i && j) { const c = j * (nu + 1) + i, d = c - nu - 1; tris.push([d - 1, d, c], [d - 1, c, c - 1]); }
    }
    this.add(material, { verts, tris });
  }
}

/* ---------- a person ---------- */

function dress(doc, v) {
  const male = v.sex === 'Male';
  const node = doc.getRoot().listNodes().find((n) => n.getMesh()?.listPrimitives().some((p) => /Superhero/.test(p.getMaterial().getName())));
  const body = readBody(node);
  const { names } = body;
  const Y = male ? 0 : -0.032; // women's shoulders and waist sit lower
  const wrist = male ? 0.678 : 0.612;

  smooth(body, male ? 26 : 16);
  const armY = male ? 1.455 : 1.418;
  // Tailoring: ease, padded shoulders, sleeves and legs as soft tubes instead of muscles.
  const n0 = normals(body.verts, body.tris);
  body.verts.forEach((q, i) => {
    const [x, y, z] = q.p, arm = share(names, q.w, ARM), side = Math.sign(x) || 1;
    q.arm = arm;
    let give = male ? 0.021 : 0.014;
    if (y < 0.9 && arm < 0.3) give = lerp(0.03, 0.012, ease(0.3, 0.9, y));
    const p = vec3.scaleAndAdd([], q.p, n0[i], give);
    if (Math.abs(x) > 0.24 && arm > 0.5) {
      const t = clamp((Math.abs(x) - 0.24) / (wrist - 0.24)), r = lerp(male ? 0.074 : 0.056, male ? 0.047 : 0.038, t);
      const cy = armY - 0.004, cz = lerp(-0.066, -0.062, t), dy = p[1] - cy, dz = p[2] - cz, len = Math.hypot(dy, dz) || 1;
      const fold = 0.0035 * Math.sin(t * 46 + Math.atan2(dy, dz) * 2) * (0.35 + Math.exp(-(((t - 0.46) / 0.16) ** 2)) + ease(0.8, 1, t));
      const k = ease(0.24, 0.33, Math.abs(x)) * 0.85, goal = (r + fold) / len;
      p[1] = lerp(p[1], cy + dy * goal, k); p[2] = lerp(p[2], cz + dz * goal, k);
    }
    if (arm < 0.3 && y < 0.8) {
      const cx = side * 0.113, cz = male ? lerp(-0.075, -0.036, ease(0.1, 0.6, y)) : -0.05, dx = p[0] - cx, dz = p[2] - cz, len = Math.hypot(dx, dz) || 1;
      const r = lerp(0.092, 0.098, ease(0.1, 0.75, y)), a = Math.atan2(dx, dz);
      const crease = 0.012 * (Math.exp(-((a / 0.3) ** 2)) + Math.exp(-(((Math.abs(a) - Math.PI) / 0.3) ** 2)));
      const fold = 0.004 * Math.sin(y * 60 + a * 2) * (Math.exp(-(((y - 0.54) / 0.08) ** 2)) + ease(0.2, 0.08, y));
      const k = ease(0.8, 0.62, y) * (male ? 0.95 : 0);
      p[0] = lerp(p[0], cx + (dx / len) * (r + crease + fold), k); p[2] = lerp(p[2], cz + (dz / len) * (r + crease + fold), k);
    }
    if (male) p[1] += 0.012 * Math.exp(-(((Math.abs(x) - 0.2) / 0.05) ** 2)) * ease(1.4, 1.5, y);
    if (v.belly && arm < 0.3) p[2] += v.belly * Math.exp(-(((y - 1.08) / 0.15) ** 2)) * ease(-0.02, 0.1, z) * Math.exp(-((x / 0.17) ** 2));
    q.p = p;
  });

  const W = new Wardrobe();
  const cloth = (q) => {
    const [x, y, z] = q.p;
    if ((q.arm ?? share(names, q.w, ARM)) > 0.55) return [Math.atan2(y - armY, z + 0.065) * 0.065 / 0.25, x / 0.25];
    return [(x + (z < -0.03 ? 0.4 : 0)) / 0.25, y / 0.25];
  };
  const wrap = { arm: (q) => share(names, q.w, ARM) };

  // Jacket body and sleeves.
  const neckline = (q) => 1.525 + Y + (q.p[2] < -0.05 ? 0.018 : 0) - q.p[1] + (Math.abs(q.p[0]) > 0.14 ? 1 : 0);
  let coat = cut(body, (q) => q.p[1] - (1.0 + Y));
  coat = cut(coat, neckline);
  coat = cut(coat, (q) => wrist - Math.abs(q.p[0]));
  coat.verts.forEach((q) => (q.arm = wrap.arm(q)));
  W.add('suit', coat, cloth);

  const hem = male ? 0.8 : 0.84;
  const rows = Array.from({ length: 11 }, (_, i) => lerp(1.012 + Y, hem, i / 10));
  W.add('suit', drape(body, rows, 56, (t, a) => 0.001 + t * (male ? 0.02 : 0.032) + t * 0.004 * Math.sin(a * 7)));

  if (male) {
    let legs = cut(body, (q) => 1.03 - q.p[1]);
    legs = cut(legs, (q) => q.p[1] - 0.055);
    W.add('suit', { verts: legs.verts, tris: legs.tris.filter((t) => t.every((i) => share(names, legs.verts[i].w, ARM) < 0.3)) }, cloth);
  } else {
    const long = Array.from({ length: 20 }, (_, i) => lerp(1.0, 0.4, i / 19));
    W.add('suit', drape(body, long, 56, (t, a) => -0.006 + t * 0.03 + t * 0.012 * Math.sin(a * 9)));
    const bare = { ...body, verts: body.verts.map((q, i) => ({ ...q, p: vec3.scaleAndAdd([], q.o, n0[i], 0.002) })) };
    let legs = cut(bare, (q) => 0.5 - q.p[1]);
    legs = cut(legs, (q) => q.p[1] - 0.075);
    W.add('stocking', { verts: legs.verts, tris: legs.tris.filter((t) => t.every((i) => share(names, legs.verts[i].w, ARM) < 0.3)) });
  }

  // Shoes: a smooth last around each foot.
  const weighAll = weigher(body);
  for (const s of [-1, 1]) {
    const foot = (u, t) => {
      const a = u * Math.PI * 2, z0 = lerp(-0.145, 0.165, t), tip = Math.sqrt(clamp(1 - Math.max(0, (t - 0.72) / 0.28) ** 2.4)) * Math.sqrt(clamp(t / 0.1));
      const w = (0.04 + 0.012 * Math.exp(-(((t - 0.68) / 0.2) ** 2))) * tip, h = lerp(0.105, 0.04, ease(0.18, 0.72, t)) * Math.max(0.3, tip);
      return [s * (0.114 + 0.018 * t) + Math.sin(a) * w, -0.012 + Math.max(0, h * (0.5 + 0.5 * Math.cos(a))), z0];
    };
    W.sheet('leather', 20, 18, (u, t) => foot(s > 0 ? u : u, t), (p) => weighAll([p[0], Math.max(p[1], 0.02), p[2]], 6));
  }

  // Everything on the chest is laid onto the coat's own front.
  const front = frontOf(coat), chest = weigher(coat, (q) => (q.arm ?? 0) < 0.5 && q.p[2] > -0.08);
  const z = (x, y) => { for (let k = 0; k < 6; k++) { const f = front(x, y - k * 0.006); if (f !== null) return f - k * 0.004; } return 0.02; };
  const on = (x, y, lift) => [x, y, z(x, y) + lift];
  const top = 1.518 + Y, stop = (v.double ? 1.19 : 1.15) + Y, open = male ? 0.072 : 0.066;
  const inner = (t) => lerp(0.0, open, t ** 0.92);
  const y = (t) => lerp(stop, top, t);

  W.sheet('shirt', 14, 26, (u, t) => on((u * 2 - 1) * (inner(t) + 0.006), y(t), 0.0025), chest);
  const lapel = (t) => {
    const w = v.double ? 0.106 : 0.088;
    if (t < 0.7) return w * ease(-0.12, 0.7, t);
    if (t < 0.73) return lerp(w, w * 0.5, (t - 0.7) / 0.03);
    if (t < 0.755) return lerp(w * 0.5, w * 0.8, (t - 0.73) / 0.025);
    return lerp(w * 0.8, w * 0.45, (t - 0.755) / 0.245);
  };
  for (const s of [-1, 1]) {
    W.sheet('trim', 9, 80, (u, t) => {
      const k = s > 0 ? u : 1 - u; // keep faces outward
      const x = s * (inner(t) - 0.002 + lapel(t) * k + (v.double && s < 0 ? -0.028 * (1 - t) : 0)), edge = k > 0.99 || k < 0.01 ? 0.002 : 0.0115;
      return on(x, y(t), edge);
    }, chest);
  }
  if (male) {
    // Four-in-hand: knot, then a blade that widens on its way into the jacket.
    W.sheet('tie', 6, 22, (u, t) => {
      const yy = lerp(stop + 0.004, top - 0.036, t), w = Math.min(lerp(0.027, 0.0135, t), inner(t) + 0.004), c = u * 2 - 1;
      return on(c * w, yy, 0.0035 + 0.0065 * Math.sqrt(1 - c * c) * ease(0, 0.25, t));
    }, chest);
    W.sheet('tie', 8, 6, (u, t) => {
      const c = u * 2 - 1, w = lerp(0.012, 0.021, t);
      return on(c * w, lerp(top - 0.043, top - 0.006, t), 0.007 + 0.012 * Math.sqrt(1 - c * c) * Math.sqrt(Math.sin(Math.PI * clamp(t, 0.12, 0.88))));
    }, chest);
  } else {
    for (const s of [-1, 1]) W.sheet('tie', 8, 8, (u, t) => {
      const k = s > 0 ? u : 1 - u, c = t * 2 - 1;
      return on(s * k * 0.062, top - 0.045 + c * (0.008 + 0.02 * Math.sin(k * 2.4)) - 0.018 * k, 0.006 + 0.013 * Math.sqrt(clamp(1 - c * c)) * Math.sin(0.4 + k * 2.4));
    }, chest);
  }
  // Closed front edge, pockets, buttons.
  const lap = v.double ? 0.062 : 0.014;
  W.sheet('trim', 3, 16, (u, t) => {
    const yy = lerp(1.02 + Y, stop + 0.004, t);
    return on(lap - 0.006 + u * 0.008, yy, u > 0.1 && u < 0.9 ? 0.0045 : 0.0005);
  }, chest);
  const disc = (cx, cy, r) => W.sheet('button', 14, 3, (u, t) => {
    const a = -u * Math.PI * 2, k = (1 - t) * r, [px, py, pz] = on(cx, cy, 0.0055 + 0.003 * Math.sqrt(t));
    return [px + Math.sin(a) * k, py + Math.cos(a) * k, pz + (z(cx + Math.sin(a) * k, cy + Math.cos(a) * k) - z(cx, cy))];
  }, () => chest(on(cx, cy, 0)));
  if (v.double) for (const [x, yy] of [[-0.052, 1.165], [0.052, 1.165], [-0.052, 1.075], [0.052, 1.075]]) disc(x, yy + Y, 0.0095);
  else for (const yy of [1.14, 1.05]) disc(0.004, yy + Y, 0.0095);
  const breast = male ? [0.105, 0.052, 1.325] : [0.09, 0.044, 1.29];
  W.sheet('trim', 8, 3, (u, t) => on(breast[0] + (u - 0.5) * breast[1] * 1.7, breast[2] + (u - 0.5) * 0.012 + (t - 0.5) * 0.02, t > 0.1 && t < 0.9 ? 0.0055 : 0.001), chest);
  if (male && !v.belly) W.sheet('shirt', 8, 4, (u, t) => on(breast[0] + (u - 0.5) * 0.062, breast[2] + 0.008 + t * (0.016 + 0.012 * Math.abs(Math.sin(u * 6.3))), 0.0035), chest);

  // Shirt collar: a band around the neck and two turned-down leaves.
  const neck = body.verts.filter((q) => Math.abs(q.o[1] - (1.572 + Y)) < 0.014 && share(names, q.w, HEAD) > 0.6 && q.o[2] < 0.045);
  const cz = (Math.min(...neck.map((q) => q.o[2])) + Math.max(...neck.map((q) => q.o[2]))) / 2;
  const rx = Math.max(...neck.map((q) => Math.abs(q.o[0]))) + 0.007, rz = (Math.max(...neck.map((q) => q.o[2])) - Math.min(...neck.map((q) => q.o[2]))) / 2 + 0.008;
  const ring = weigher(body, (q) => q.p[1] > 1.36 && share(names, q.w, ARM) < 0.05);
  const band = (a, grow, h) => [Math.sin(a) * (rx + grow), h, cz + Math.cos(a) * (rz + grow)];
  const brim = (a) => (male ? 1.55 : 1.543) + Y + 0.017 * (0.5 - 0.5 * Math.cos(a)) - 0.012 * Math.exp(-((a > Math.PI ? a - Math.PI * 2 : a) ** 2) / 0.12);
  W.sheet('shirt', 40, 4, (u, t) => { const a = u * Math.PI * 2; return band(a, 0.02 * (1 - t), lerp(1.485 + Y, brim(a), t)); }, ring);
  // The coat's own collar closes the gap behind the neck.
  W.sheet('trim', 36, 5, (u, t) => {
    const a = lerp(0.62, Math.PI * 2 - 0.62, u), out = Math.sin(Math.PI * Math.min(1, t * 1.6) / 2);
    return band(a, 0.012 + 0.05 * (1 - t) + 0.006 * out, lerp(1.478 + Y, brim(a) - 0.012, t));
  }, ring);
  W.sheet('collar', 48, 5, (u, t) => {
    const a = lerp(Math.PI * 2 - 0.09, 0.09, u), f = Math.min(a, Math.PI * 2 - a), point = Math.exp(-(((f - 0.42) / 0.3) ** 2));
    const drop = male ? 0.024 + 0.034 * point : 0.016 + 0.02 * point, [px, py, pz] = band(a, 0.003 + t * (0.012 + 0.016 * point), brim(a) + 0.001 - drop * t);
    const floor = Math.cos(a) > 0 ? front(px, py) : null;
    return [px, py, floor === null ? pz : Math.max(pz, floor + 0.013)];
  }, ring);
  if (v.glasses) {
    const head = new Map([[names.indexOf('Head'), 1]]);
    const eyes = doc.getRoot().listNodes().find((n) => n.getName() === 'Eyes').getMesh().listPrimitives()[0].getAttribute('POSITION');
    const pts = Array.from({ length: eyes.getCount() }, (_, i) => eyes.getElement(i, [])).filter((p) => p[0] > 0);
    const mid = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length), zf = Math.max(...pts.map((p) => p[2])) + 0.017;
    const tube = (path, r, n) => W.sheet('glasses', 6, n, (u, t) => { const [p, q] = [path(t), path(t + 0.01)], d = vec3.normalize([], vec3.subtract([], q, p)); const a = vec3.normalize([], vec3.cross([], d, [0.01, 0.02, 1])), b = vec3.cross([], d, a), h = -u * Math.PI * 2; return p.map((x, i) => x + (a[i] * Math.cos(h) + b[i] * Math.sin(h)) * r); }, () => head);
    for (const s of [-1, 1]) {
      tube((t) => [s * mid[0] + Math.cos(t * 6.2832) * 0.023, mid[1] - 0.002 + Math.sin(t * 6.2832) * 0.0205, zf - 0.006 * Math.cos(t * 6.2832) * s], 0.0016, 28);
      tube((t) => [s * lerp(mid[0] + 0.023, 0.079, Math.min(1, t * 3)), mid[1] + 0.004, lerp(zf - 0.006, zf - 0.105, t)], 0.0014, 12);
    }
    tube((t) => [lerp(-mid[0] + 0.023, mid[0] - 0.023, t), mid[1] + 0.003 + 0.004 * Math.sin(t * 3.14), zf + 0.003], 0.0014, 6);
  }
  // Cuffs.
  for (const s of [-1, 1]) W.sheet('shirt', 18, 2, (u, t) => {
    const a = u * Math.PI * 2 * s, r = male ? 0.0375 : 0.031;
    return [s * lerp(wrist - 0.03, wrist + 0.014, t), armY - 0.004 + Math.sin(a) * r, -0.063 + Math.cos(a) * r * 1.05];
  }, weigher(body, (q) => Math.abs(q.p[0]) > 0.5));
  return { W, node, names };
}

/* ---------- textures ---------- */

async function fabric([tint, kind]) {
  const S = 512, px = Buffer.alloc(S * S * 3), [r, g, b] = hex(tint);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let k = 0.9 + 0.16 * (rand() - 0.5) + 0.09 * (((x + y) >> 1) % 4 < 2 ? 1 : -1);
    if (kind === 'stripe') { const m = x % 32; if (m < 2) k += 0.62; }
    if (kind === 'check') { if (x % 64 < 3 || y % 64 < 3) k += 0.3; if ((x + 32) % 64 < 14 !== (y + 32) % 64 < 14) k -= 0.13; }
    if (kind === 'tweed') { const zig = Math.abs((x % 32) - 16); k += ((y + zig) % 8 < 4 ? 0.17 : -0.13) + (rand() > 0.985 ? 0.5 : 0); }
    [r, g, b].forEach((c, i) => (px[(y * S + x) * 3 + i] = clamp(c * k, 0, 255)));
  }
  return sharp(px, { raw: { width: S, height: S, channels: 3 } }).png().toBuffer();
}
async function weaveNormal() {
  const S = 256, px = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = Math.sin(((x + y) / 4) * Math.PI * 2) * 14, o = (y * S + x) * 3;
    px[o] = 128 + a; px[o + 1] = 128 + a; px[o + 2] = 250;
  }
  return sharp(px, { raw: { width: S, height: S, channels: 3 } }).png().toBuffer();
}

/* ---------- assembling (shared with the Witches art tools) ---------- */

function keepOnly(node, wanted, also = () => true) {
  const names = node.getSkin().listJoints().map((j) => j.getName());
  for (const prim of node.getMesh().listPrimitives()) {
    const J = prim.getAttribute('JOINTS_0'), Wt = prim.getAttribute('WEIGHTS_0'), P = prim.getAttribute('POSITION');
    const ok = (v) => {
      const j = J.getElement(v, []), w = Wt.getElement(v, []);
      return w.reduce((s, x, k) => s + (wanted.test(names[j[k]]) ? x : 0), 0) > 0.35 && also(P.getElement(v, []));
    };
    const src = prim.getIndices().getArray(), kept = [];
    for (let i = 0; i < src.length; i += 3) if (ok(src[i]) && ok(src[i + 1]) && ok(src[i + 2])) kept.push(src[i], src[i + 1], src[i + 2]);
    prim.setIndices(prim.getIndices().clone().setArray(new Uint32Array(kept)));
  }
}
const dye = (tint, gain = 1.25) => (img) => img.removeAlpha().recomb(hex(tint).map((c) => { const k = (c / 255) * gain; return [0.3 * k, 0.59 * k, 0.11 * k]; }));
async function recolor(doc, match, edit) {
  for (const m of doc.getRoot().listMaterials()) {
    const tex = match.test(m.getName()) && m.getBaseColorTexture();
    if (tex) tex.setImage(await edit(sharp(tex.getImage())).png().toBuffer()).setMimeType('image/png');
  }
}
async function graft(doc, file, bones, prepare) {
  const extra = await io.read(file);
  await prepare?.(extra);
  const before = new Set(doc.getRoot().listScenes()), map = mergeDocuments(doc, extra);
  const scene = doc.getRoot().listScenes().find((s) => before.has(s));
  for (const src of extra.getRoot().listNodes()) {
    if (!src.getMesh() || !src.getSkin()) continue;
    const node = map.get(src), skin = node.getSkin(), names = skin.listJoints().map((j) => j.getName());
    skin.listJoints().forEach((j) => skin.removeJoint(j));
    names.forEach((n) => skin.addJoint(bones.get(n)));
    skin.setSkeleton(null);
    node.getParentNode()?.removeChild(node);
    scene.addChild(node);
  }
  for (const s of doc.getRoot().listScenes()) {
    if (before.has(s)) continue;
    s.traverse((n) => { if (!n.getMesh()) n.dispose(); });
    s.dispose();
  }
}
const TYPES = { POSITION: 'VEC3', NORMAL: 'VEC3', TEXCOORD_0: 'VEC2', JOINTS_0: 'VEC4', WEIGHTS_0: 'VEC4' };
const blank = () => ({ POSITION: [], NORMAL: [], TEXCOORD_0: [], JOINTS_0: [], WEIGHTS_0: [], index: [] });

/** One skinned mesh, one primitive per material. */
function assemble(doc, skin, W, materials, v) {
  // Small changes to the shape of the head, so ten people do not share one face.
  const [wide, jaw, long] = v.face, eyeY = v.sex === 'Male' ? 1.675 : 1.63;
  const shape = (p, brow) => {
    if (Math.abs(p[0]) > 0.24 || p[1] < eyeY - 0.13) return p;
    const k = ease(eyeY - 0.13, eyeY - 0.07, p[1]), low = ease(eyeY - 0.01, eyeY - 0.07, p[1]);
    const lift = brow ? v.brow * (1 - 1.6 * clamp(Math.abs(p[0]) / 0.06)) + 0.002 : 0;
    return [p[0] * lerp(1, lerp(wide, jaw, low), k), eyeY + (p[1] - eyeY) * lerp(1, long, k) + lift, p[2]];
  };
  const nodes = doc.getRoot().listNodes().filter((n) => n.getMesh() && n.getSkin());
  const order = new Map(skin.listJoints().map((j, i) => [j, i]));
  const bind = (s) => s.listJoints().map((_, i) => s.getInverseBindMatrices().getElement(i, []));
  const target = bind(skin), groups = new Map();
  for (const node of nodes) {
    const remap = node.getSkin().listJoints().map((j) => order.get(j));
    const change = bind(node.getSkin()).map((m, i) => mat4.multiply(mat4.create(), mat4.invert(mat4.create(), target[remap[i]]), m));
    const brow = /Eyebrows/.test(node.getName());
    for (const p of node.getMesh().listPrimitives()) {
      const g = groups.get(p.getMaterial()) ?? blank(); groups.set(p.getMaterial(), g);
      const seen = new Map();
      for (const v of p.getIndices().getArray()) {
        if (!seen.has(v)) {
          seen.set(v, g.POSITION.length / 3);
          const at = (n) => p.getAttribute(n).getElement(v, []);
          const j = at('JOINTS_0'), w = at('WEIGHTS_0'), total = w.reduce((a, b) => a + b, 0) || 1, move = new Float32Array(16);
          j.forEach((q, k) => change[q].forEach((n, i) => (move[i] += (n * w[k]) / total)));
          const origin = vec3.transformMat4([], [0, 0, 0], move), n = vec3.transformMat4([], at('NORMAL'), move);
          g.POSITION.push(...shape(vec3.transformMat4([], at('POSITION'), move), brow));
          g.NORMAL.push(...vec3.normalize([], vec3.subtract([], n, origin)));
          g.TEXCOORD_0.push(...at('TEXCOORD_0')); g.JOINTS_0.push(...j.map((q) => remap[q])); g.WEIGHTS_0.push(...w.map((x) => x / total));
        }
        g.index.push(seen.get(v));
      }
    }
  }
  for (const [name, list] of W.parts) {
    const g = blank(); groups.set(materials[name], g);
    for (const { verts, tris } of list) {
      const base = g.POSITION.length / 3;
      for (const v of verts) {
        const w = [...v.w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((s, x) => s + x[1], 0);
        while (w.length < 4) w.push([0, 0]);
        g.POSITION.push(...v.p); g.NORMAL.push(...v.n); g.TEXCOORD_0.push(...v.uv);
        g.JOINTS_0.push(...w.map((x) => x[0])); g.WEIGHTS_0.push(...w.map((x) => x[1] / sum));
      }
      for (const t of tris) g.index.push(...t.map((i) => base + i));
    }
  }
  const mesh = doc.createMesh('person');
  for (const [material, g] of groups) {
    const prim = doc.createPrimitive().setMaterial(material).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(g.index)));
    for (const [n, t] of Object.entries(TYPES)) prim.setAttribute(n, doc.createAccessor().setType(t).setArray(n === 'JOINTS_0' ? new Uint16Array(g[n]) : new Float32Array(g[n])));
    mesh.addPrimitive(prim);
  }
  nodes.forEach((n) => n.dispose());
  doc.getRoot().listScenes()[0].addChild(doc.createNode('person').setMesh(mesh).setSkin(skin));
}

/** The loose pieces of a mesh, by shared position. */
function dropPieces(node, unwanted) {
  for (const prim of node.getMesh().listPrimitives()) {
    const P = prim.getAttribute('POSITION'), idx = prim.getIndices().getArray(), root = new Map();
    const key = (v) => P.getElement(v, []).map((x) => Math.round(x * 2e4)).join();
    const find = (k) => { while (root.get(k) !== k) k = root.get(k); return k; };
    const keys = Array.from({ length: P.getCount() }, (_, v) => key(v));
    keys.forEach((k) => root.set(k, k));
    for (let i = 0; i < idx.length; i += 3) for (const j of [1, 2]) root.set(find(keys[idx[i + j]]), find(keys[idx[i]]));
    const sums = new Map();
    keys.forEach((k, v) => { const q = P.getElement(v, []), g = sums.get(find(k)) ?? sums.set(find(k), [0, 0, 0, 0]).get(find(k)); q.forEach((x, i) => (g[i] += x)); g[3]++; });
    const bad = (v) => { const g = sums.get(find(keys[v])); return unwanted(g[0] / g[3], g[1] / g[3], g[2] / g[3]); };
    const kept = [];
    for (let i = 0; i < idx.length; i += 3) if (!bad(idx[i])) kept.push(idx[i], idx[i + 1], idx[i + 2]);
    prim.setIndices(prim.getIndices().clone().setArray(new Uint32Array(kept)));
  }
}

async function build(id, v) {
  const base = path.join(DIR.base, 'Base Characters');
  const doc = await io.read(path.join(base, 'Godot - UE', `Superhero_${v.sex}_FullBody.gltf`));
  const skinPng = await readFile(path.join(base, 'Textures', v.sex === 'Male' ? `T_Superhero_Male_${v.skin}.png` : `T_Superhero_Female_${v.skin}_BaseColor.png`));
  await recolor(doc, /Superhero/, () => sharp(skinPng).removeAlpha().linear(v.tone ?? [1, 1, 1], [0, 0, 0]));
  await recolor(doc, /Hair/, dye(v.hairTint, 0.9));

  const { W, node } = dress(doc, v);
  const skin = node.getSkin();
  keepOnly(node, /^(Head|neck_01|hand_\w+|(index|middle|ring|pinky|thumb)_\w+|lowerarm_\w+)$/, (p) => (p[1] > 1.5 + (v.sex === 'Male' ? 0 : -0.03) && Math.abs(p[0]) < 0.2) || Math.abs(p[0]) > (v.sex === 'Male' ? 0.655 : 0.59));

  const bones = new Map(skin.listJoints().map((j) => [j.getName(), j]));
  const hair = path.join(DIR.base, 'Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)');
  for (const h of [v.hair, v.beard && 'Hair_Beard'].filter(Boolean)) await graft(doc, path.join(hair, `${h}.gltf`), bones, async (d) => {
    if (h === 'Hair_Buns') d.getRoot().listNodes().filter((n) => n.getMesh()).forEach((n) => dropPieces(n, (x) => Math.abs(x) > 0.085));
    await recolor(d, /Hair/, dye(v.hairTint));
  });
  if (v.hair === 'Hair_Buns') {
    const head = new Map([[skin.listJoints().indexOf(bones.get('Head')), 1]]);
    W.sheet('hair', 20, 14, (u, t) => {
      const a = u * Math.PI * 2, b = (t - 0.5) * Math.PI, r = 0.052 + 0.0035 * Math.sin(a * 3 + t * 9);
      return [Math.sin(a) * Math.cos(b) * r * 1.15, 1.585 + Math.sin(b) * r * 0.9, -0.128 + Math.cos(a) * Math.cos(b) * r * 0.85];
    }, () => head);
  }

  const mat = (name, color, rough, extra = {}) => {
    const m = doc.createMaterial(name).setBaseColorFactor([...hex(color).map((c) => (c / 255) ** 2.2), 1]).setRoughnessFactor(rough).setMetallicFactor(extra.metal ?? 0).setDoubleSided(true);
    return m;
  };
  const weave = doc.createTexture('weave').setImage(await weaveNormal()).setMimeType('image/png');
  const cloth = doc.createTexture('cloth').setImage(await fabric(v.cloth)).setMimeType('image/png');
  const suit = mat('Suit', '#ffffff', 0.93).setBaseColorTexture(cloth).setNormalTexture(weave).setNormalScale(0.5);
  const trim = mat('SuitTrim', '#d4d4d4', 0.9).setBaseColorTexture(cloth).setNormalTexture(weave).setNormalScale(0.5);
  assemble(doc, skin, W, {
    suit, trim, shirt: mat('Shirt', '#d3ccbd', 0.9), collar: mat('Collar', '#f3efe6', 0.8), glasses: mat('Glasses', '#17110d', 0.35, { metal: 0.4 }), tie: mat('Tie', v.tie, 0.5), leather: mat('Leather', '#1c120d', 0.35),
    button: mat('Button', '#17120f', 0.4), hair: mat('Bun', v.hairTint, 0.75), stocking: mat('Stocking', '#4a372c', 0.7),
  }, v);
  await finish(doc, `person-${id}.glb`, 512, [weld()]);
}

const only = process.argv[4]?.split(',');
await Promise.all(Object.entries(PEOPLE).filter(([id]) => !only || only.includes(id)).map(([id, v]) => build(id, v)));
