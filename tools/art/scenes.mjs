/** Builds the cabinet chamber, the parliament square and loose props. See README.md. */
import { Document } from '@gltf-transform/core';
import { mergeDocuments, simplify, weld } from '@gltf-transform/functions';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import { MeshoptSimplifier, SRC, finish, io, sharp } from './lib.mjs';

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const srgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Collects plain geometry by material; textures are laid in metres. */
class Kit {
  doc = new Document();
  scene = this.doc.createScene('scene');
  mats = new Map();
  parts = new Map();
  stack = [new THREE.Matrix4()];
  textures = new Map();

  texture(file, edit) {
    if (!this.textures.has(file)) this.textures.set(file, (async () => this.doc.createTexture(file).setMimeType('image/jpeg').setImage(await (edit ?? ((x) => x))(sharp(await readFile(path.join(SRC, 'tex', `${file}.jpg`)))).jpeg({ quality: 92 }).toBuffer()))());
    return this.textures.get(file);
  }
  async material(name, { color = '#ffffff', rough = 0.8, metal = 0, map, tile = 1, glow, bump = 1, double }) {
    const m = this.doc.createMaterial(name).setBaseColorFactor([...srgb(color), 1]).setRoughnessFactor(rough).setMetallicFactor(metal).setDoubleSided(Boolean(double));
    if (map) m.setBaseColorTexture(await this.texture(map)).setNormalTexture(await this.texture(`${map}-n`)).setNormalScale(bump);
    if (glow) m.setEmissiveFactor(srgb(glow));
    this.mats.set(name, { m, tile });
  }
  /** Everything drawn inside `fn` is moved by `at` and turned by `yaw`. */
  within(at, yaw, fn) {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(...at);
    this.stack.push(this.stack.at(-1).clone().multiply(m)); fn(); this.stack.pop();
  }
  geometry(mat, g, matrix, uv = 'box') {
    g = g.index ? g.toNonIndexed() : g;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const { tile } = this.mats.get(mat), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    const out = this.parts.get(mat) ?? this.parts.set(mat, { p: [], n: [], u: [] }).get(mat);
    const world = this.stack.at(-1), nm = new THREE.Matrix3().getNormalMatrix(world), a = V(), b = V();
    for (let i = 0; i < P.count; i++) {
      a.fromBufferAttribute(P, i); b.fromBufferAttribute(N, i);
      if (uv === 'own') out.u.push(U.getX(i) / tile, U.getY(i) / tile);
      else {
        // One projection per triangle keeps its texture whole.
        const t = i - (i % 3), f = V(); for (let k = 0; k < 3; k++) f.add(V().fromBufferAttribute(N, t + k));
        const [x, y, z] = f.toArray().map(Math.abs);
        const q = uv === 'grain' ? (x > z ? [a.z, a.y] : [a.x, a.y]) : y > x && y > z ? [a.x, a.z] : x > z ? [a.z, a.y] : [a.x, a.y];
        out.u.push(q[0] / tile, q[1] / tile);
      }
      a.applyMatrix4(world); b.applyMatrix3(nm).normalize();
      out.p.push(a.x, a.y, a.z); out.n.push(b.x, b.y, b.z);
    }
  }
  /** `at` is the middle of the bottom face. */
  box(mat, [x, y, z], [w, h, d], yaw = 0) { this.geometry(mat, new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y + h / 2, z)); }
  lathe(mat, [x, y, z], profile, seg = 20) { this.geometry(mat, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), new THREE.Matrix4().setPosition(x, y, z)); }
  flat(mat, points, depth, at, yaw = 0, bevel = 0) {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    this.geometry(mat, new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 12 }), new THREE.Matrix4().makeRotationY(yaw).setPosition(...at));
  }
  /** A surface from `at(u, v)`. */
  sheet(mat, nu, nv, at, uv = 'box') {
    const g = new THREE.BufferGeometry(), p = [], u = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      p.push(...at(i / nu, j / nv)); u.push(i / nu, j / nv);
      if (i && j) { const c = j * (nu + 1) + i, d = c - nu - 1; idx.push(d - 1, d, c, d - 1, c, c - 1); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals();
    this.geometry(mat, g, null, uv);
  }

  library = new Map();
  /** A Poly Haven model standing at `at`. */
  async model(id, at, yaw = 0, scale = 1, { tint, pick, name } = {}) {
    const world = this.stack.at(-1).clone().multiply(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), V(scale, scale, scale)));
    if (!this.library.has(id)) this.library.set(id, (async () => {
      const src = await io.read(path.join(SRC, id, `${id}.gltf`));
      for (const t of src.getRoot().listTextures()) t.setImage(await sharp(t.getImage()).resize(512, 512, { fit: 'inside', withoutEnlargement: true }).png().toBuffer()).setMimeType('image/png');
      const map = mergeDocuments(this.doc, src), parts = [];
      for (const n of src.getRoot().listNodes()) if (n.getMesh()) parts.push({ name: n.getName(), mesh: map.get(n.getMesh()), m: new THREE.Matrix4().fromArray(n.getWorldMatrix()) });
      for (const s of src.getRoot().listScenes()) { const c = map.get(s); c.traverse((n) => n.dispose()); c.dispose(); }
      if (tint) for (const m of src.getRoot().listMaterials()) map.get(m).setBaseColorFactor([...srgb(tint), 1]);
      return parts;
    })());
    for (const p of await this.library.get(id)) {
      if (pick && !pick.test(p.name)) continue;
      const t = V(), q = new THREE.Quaternion(), s = V(); world.clone().multiply(p.m).decompose(t, q, s);
      this.scene.addChild(this.doc.createNode(name ?? id).setMesh(p.mesh).setTranslation(t.toArray()).setRotation(q.toArray()).setScale(s.toArray()));
    }
  }
  async save(file, size, ratio = 0.35) {
    // Bought-in models are far denser than anyone sees; plain geometry is added afterwards, untouched.
    await this.doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 }));
    const buffer = this.doc.getRoot().listBuffers()[0] ?? this.doc.createBuffer();
    for (const [name, { p, n, u }] of this.parts) {
      const acc = (type, a) => this.doc.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer);
      const prim = this.doc.createPrimitive().setMaterial(this.mats.get(name).m).setAttribute('POSITION', acc('VEC3', p)).setAttribute('NORMAL', acc('VEC3', n)).setAttribute('TEXCOORD_0', acc('VEC2', u));
      this.scene.addChild(this.doc.createNode(name).setMesh(this.doc.createMesh(name).addPrimitive(prim)));
    }
    await finish(this.doc, file, size, [weld()]);
  }
}

const BOOKS = ['#5a1f1c', '#2c3d2e', '#6b5230', '#26313f', '#43291c', '#7a6a4a'];

/* ---------- the cabinet chamber ---------- */

async function chamber() {
  const k = new Kit(), rand = rng(1931);
  await Promise.all([
    k.material('Walnut', { map: 'black_walnut_veneer_01', color: '#a08a7a', rough: 0.48, tile: 1.5, bump: 0.6 }),
    k.material('WalnutDark', { map: 'black_walnut_veneer_01', color: '#5f4c40', rough: 0.45, tile: 1.5, bump: 0.6 }),
    k.material('Floor', { map: 'herringbone_parquet', color: '#a58d78', rough: 0.42, tile: 5 }),
    k.material('Fabric', { map: 'velour_velvet', color: '#7fae9a', rough: 0.95, tile: 0.8 }),
    k.material('Curtain', { map: 'velour_velvet', color: '#7a2426', rough: 0.9, tile: 0.8, double: true }),
    k.material('Marble', { map: 'marble_01', color: '#cfc8bb', rough: 0.3, tile: 1.6 }),
    k.material('Brass', { color: '#c79a4b', rough: 0.32, metal: 0.95 }),
    k.material('Plaster', { map: 'grey_plaster', color: '#cbbd9f', rough: 0.95, tile: 2.5, bump: 0.4 }),
    k.material('Glass', { color: '#0c1420', rough: 0.12, glow: '#24405c' }),
    k.material('LampGreen', { color: '#0f5a3c', rough: 0.25, glow: '#0c5236', double: true }),
    k.material('Bulb', { color: '#ffffff', glow: '#ffd79a' }),
    k.material('Soot', { color: '#0b0908', rough: 1 }),
    ...BOOKS.map((c, i) => k.material(`Book${i}`, { color: c, rough: 0.7 })),
  ]);
  const W = 7.2, D = 7.2, H = 5.4;
  k.box('Floor', [0, -0.1, 0.8], [W * 2, 0.1, D * 2 + 1.6]);

  /** A panelled bay, facing +z, `w` wide. */
  const panels = (w, from = 0) => {
    k.box('Walnut', [0, 0, -0.03], [w, 2.75, 0.06]);
    k.box('WalnutDark', [0, 0, 0.03], [w, 0.24, 0.09]);
    k.box('WalnutDark', [0, 0.24, 0.02], [w, 0.035, 0.06]);
    k.box('WalnutDark', [0, 2.72, 0.04], [w, 0.1, 0.14]);
    k.box('WalnutDark', [0, 2.82, 0.05], [w, 0.035, 0.2]);
    const n = Math.max(1, Math.round(w / 0.85)), c = w / n;
    for (let i = 0; i < n; i++) for (const [y, h] of [[0.36, 0.62], [1.1, 1.48]]) {
      const x = -w / 2 + c * (i + 0.5);
      for (const [dx, dy, bw, bh] of [[0, 0, c - 0.14, 0.035], [0, h - 0.035, c - 0.14, 0.035], [-(c - 0.14) / 2 + 0.0175, 0, 0.035, h], [(c - 0.14) / 2 - 0.0175, 0, 0.035, h]]) k.box('WalnutDark', [x + dx, y + dy, 0.012], [bw, bh, 0.035]);
      k.box('Walnut', [x, y + 0.09, 0.008], [c - 0.32, h - 0.18, 0.03]);
    }
    if (!from) k.box('Fabric', [0, 2.85, -0.03], [w, H - 2.85, 0.05]);
  };
  const pilaster = (x) => {
    k.box('WalnutDark', [x, 0, 0.07], [0.46, 0.34, 0.2]);
    k.box('Walnut', [x, 0.34, 0.06], [0.36, 4.25, 0.14]);
    for (const d of [-0.11, -0.037, 0.037, 0.11]) k.box('WalnutDark', [x + d, 0.55, 0.128], [0.026, 3.85, 0.012]);
    k.box('Brass', [x, 4.5, 0.075], [0.42, 0.05, 0.19]);
    k.box('WalnutDark', [x, 4.55, 0.08], [0.48, 0.18, 0.24]);
  };
  const cornice = (w) => { for (const [y, h, d] of [[4.73, 0.12, 0.16], [4.85, 0.1, 0.26], [4.95, 0.16, 0.38]]) k.box('WalnutDark', [0, y, d / 2 - 0.03], [w, h, d]); k.box('Brass', [0, 4.83, 0.085], [w, 0.022, 0.17]); };
  /** Tall window with velvet curtains. */
  const window = (x) => {
    k.box('Glass', [x, 0.7, 0.0], [1.7, 3.7, 0.03]);
    for (const d of [-0.89, 0.89]) k.box('WalnutDark', [x + d, 0.6, 0.06], [0.12, 3.9, 0.16]);
    for (const [y, h] of [[0.58, 0.12], [4.38, 0.14]]) k.box('WalnutDark', [x, y, 0.07], [1.96, h, 0.22]);
    for (const d of [-0.42, 0, 0.42]) k.box('WalnutDark', [x + d, 0.7, 0.03], [d ? 0.035 : 0.07, 3.7, 0.05]);
    for (const y of [1.55, 2.4, 3.3]) k.box('WalnutDark', [x, y, 0.03], [1.7, y > 3 ? 0.07 : 0.035, 0.05]);
    k.geometry('Brass', new THREE.CylinderGeometry(0.025, 0.025, 2.9, 10), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, 4.56, 0.24));
    for (const s of [-1, 1]) k.sheet('Curtain', 44, 14, (u, t) => {
      const y = 4.55 - t * 4.5, tie = Math.exp(-(((y - 1.5) / 0.42) ** 2)), w = 0.62 * (1 - 0.5 * tie), mid = x + s * (1.06 + 0.1 * tie);
      return [mid + s * -(u - 0.5) * w * -1, y, 0.24 + Math.sin(u * 34) * 0.05 * (1 - 0.35 * tie) + 0.03 * t];
    });
    for (const s of [-1, 1]) k.box('Brass', [x + s * 1.16, 1.47, 0.25], [0.36, 0.045, 0.15]);
    k.sheet('Curtain', 60, 6, (u, t) => [x + (u - 0.5) * 2.75, 4.72 - t * (0.46 + 0.12 * Math.abs(Math.sin(u * Math.PI * 4))), 0.32 + Math.sin(u * 60) * 0.025]);
  };
  const shelf = (x, w) => {
    k.box('WalnutDark', [x, 0, 0.04], [w, 4.3, 0.04]);
    for (const s of [-1, 1]) k.box('Walnut', [x + (s * w) / 2, 0, 0.2], [0.07, 4.35, 0.36]);
    k.box('Walnut', [x, 0, 0.22], [w, 0.8, 0.4]);
    k.box('Walnut', [x, 4.3, 0.22], [w + 0.14, 0.14, 0.44]);
    for (const d of [-w / 4, w / 4]) { k.box('WalnutDark', [x + d, 0.14, 0.42], [w / 2 - 0.12, 0.54, 0.02]); k.box('Brass', [x + d * 0.2, 0.42, 0.44], [0.03, 0.06, 0.03]); }
    for (let r = 0; r < 8; r++) {
      const y = 0.8 + r * 0.44;
      k.box('Walnut', [x, y, 0.2], [w, 0.035, 0.34]);
      if (r === 7) break;
      for (let b = -w / 2 + 0.06; b < w / 2 - 0.09; ) {
        const t = 0.032 + rand() * 0.035, h = 0.26 + rand() * 0.11;
        if (rand() > 0.07) { const c = Math.floor(rand() * BOOKS.length); k.box(`Book${c}`, [x + b + t / 2, y + 0.035, 0.22], [t * 0.94, h, 0.2 + rand() * 0.05]); if (rand() > 0.55) k.box('Brass', [x + b + t / 2, y + 0.035 + h * 0.72, 0.335], [t * 0.95, 0.012, 0.012]); }
        else b += 0.06;
        b += t;
      }
    }
  };

  // North wall: fireplace between two windows.
  k.within([0, 0, -D], 0, () => {
    k.within([0, 0, 0], 0, () => panels(3.2));
    for (const s of [-1, 1]) { k.within([s * 6.3, 0, 0], 0, () => panels(1.8)); window(s * 3.6); k.box('Walnut', [s * 3.6, 0, -0.04], [3.9, 0.7, 0.07]); k.box('Fabric', [s * 3.6, 2.85, -0.06], [4, H - 2.85, 0.04]); k.box('Walnut', [s * 3.6, 0, -0.07], [4, 2.85, 0.04]); }
    for (const x of [-5.55, -1.65, 1.65, 5.55]) pilaster(x);
    cornice(W * 2);
    for (const s of [-1, 1]) { k.box('Marble', [s * 0.92, 0, 0.22], [0.3, 1.28, 0.44]); k.box('Marble', [s * 0.92, 0, 0.25], [0.38, 0.14, 0.5]); k.box('Marble', [s * 0.92, 1.1, 0.25], [0.36, 0.06, 0.49]); }
    k.box('Marble', [0, 1.02, 0.2], [1.55, 0.28, 0.4]); k.box('Marble', [0, 1.3, 0.26], [2.36, 0.09, 0.56]);
    k.box('Soot', [0, 0, 0.05], [1.55, 1.05, 0.04]); k.box('Marble', [0, 0, 0.62], [2.3, 0.05, 0.7]);
    for (const [x, r] of [[-0.18, 0.2], [0.16, -0.25], [0, 0.05]]) k.geometry('WalnutDark', new THREE.CylinderGeometry(0.055, 0.06, 0.62, 9), new THREE.Matrix4().makeRotationZ(Math.PI / 2 + r).setPosition(x, 0.16 + Math.abs(r) * 0.3, 0.3));
  });
  // West and east walls.
  for (const s of [-1, 1]) k.within([s * W, 0, 0], -s * Math.PI / 2, () => {
    panels(D * 2 + 1.6); cornice(D * 2 + 1.6);
    for (const x of [-6.4, -2.35, 2.35, 6.4]) pilaster(x);
    for (const x of s < 0 ? [-5.3, -3.45, 3.45, 5.3] : [-4.4, 4.4]) if (s < 0) shelf(x, 1.7);
  });
  // Coffered ceiling.
  k.box('Plaster', [0, H, 0.8], [W * 2, 0.1, D * 2 + 1.6]);
  for (let i = -3; i <= 3; i++) { k.box('WalnutDark', [i * 2.4, H - 0.24, 0.8], [0.22, 0.24, D * 2 + 1.6]); k.box('WalnutDark', [0, H - 0.22, i * 2.4], [W * 2, 0.22, 0.2]); }

  // Wall lamps beside each pilaster.
  const sconce = (at, yaw) => k.within(at, yaw, () => {
    k.box('Brass', [0, 0, 0.17], [0.1, 0.3, 0.04]);
    for (const s of [-1, 1]) { k.box('Brass', [s * 0.09, 0.1, 0.25], [0.16, 0.02, 0.02]); k.lathe('Bulb', [s * 0.16, 0.15, 0.25], [[0.001, 0.13], [0.045, 0.12], [0.075, 0], [0.001, 0]], 14); k.lathe('Brass', [s * 0.16, 0.09, 0.25], [[0.001, 0], [0.03, 0.01], [0.04, 0.06], [0.001, 0.06]], 10); }
  });
  for (const x of [-5.55, -1.65, 1.65, 5.55]) sconce([x, 2.95, -D], 0);
  for (const s of [-1, 1]) for (const z of [-2.35, 2.35]) sconce([s * W, 2.95, z], -s * Math.PI / 2);
  // Banker's lamps on the side tables.
  const banker = (at, yaw) => k.within(at, yaw, () => {
    k.lathe('Brass', [0, 0, 0], [[0, 0.03], [0.09, 0.028], [0.1, 0], [0, 0]], 24); k.lathe('Brass', [0, 0, 0], [[0.012, 0.02], [0.012, 0.36], [0.02, 0.38], [0, 0.4]], 10);
    k.geometry('LampGreen', new THREE.CylinderGeometry(0.095, 0.095, 0.3, 24, 1, true, -Math.PI / 2, Math.PI), new THREE.Matrix4().makeRotationZ(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).setPosition(0, 0.33, 0.03));
    k.geometry('Bulb', new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.36, 0.03));
  });
  await Promise.all([
    k.model('Chandelier_03', [0, H - 0.05, 0], 0, 1.65),
    k.model('vintage_grandfather_clock_01', [6.85, 0, -3.6], -Math.PI / 2, 1.05),
    k.model('GothicCabinet_01', [6.75, 0, -0.1], -Math.PI / 2, 0.95),
    k.model('ClassicConsole_01', [6.75, 0, 3.6], -Math.PI / 2, 1.1), k.model('ClassicConsole_01', [-6.75, 0, 0], Math.PI / 2, 1.1),
    k.model('mantel_clock_01', [0, 1.39, -D + 0.28], 0, 2.1),
    k.model('fancy_picture_frame_01', [0, 2.55, -D + 0.1], 0, 3.1), k.model('fancy_picture_frame_02', [-W + 0.1, 1.95, 0], Math.PI / 2, 1.7), k.model('fancy_picture_frame_02', [W - 0.1, 1.95, 3.6], -Math.PI / 2, 1.7),
    k.model('book_encyclopedia_set_01', [-6.75, 0.95 * 1.1, -0.45], Math.PI / 2, 1),
    ...[-1, 1].flatMap((s) => [k.model('marble_bust_01', [s * 6.45, 1.12, -6.45], -s * 0.75, 1.15), k.model('GreenChair_01', [s * 2.2, 0, -5.9], -s * 0.55, 1.02)]),
  ]);
  for (const s of [-1, 1]) { k.box('Marble', [s * 6.45, 0, -6.45], [0.56, 0.1, 0.56]); k.box('WalnutDark', [s * 6.45, 0.1, -6.45], [0.42, 0.95, 0.42]); k.box('Marble', [s * 6.45, 1.05, -6.45], [0.54, 0.07, 0.54]); }
  banker([-6.7, 0.9, 0.35], Math.PI / 2); banker([6.7, 0.9, 3.95], -Math.PI / 2);
  await k.save('chamber.glb', 1024, 0.3);
}

/* ---------- the parliament square ---------- */

async function square() {
  const k = new Kit(), rand = rng(1932);
  await Promise.all([
    k.material('Stone', { map: 'large_sandstone_blocks', color: '#a7a49c', rough: 0.85, tile: 3.2 }),
    k.material('StoneSmooth', { map: 'grey_plaster', color: '#b3afa5', rough: 0.8, tile: 3, bump: 0.5 }),
    k.material('Facade0', { map: 'grey_plaster', color: '#8f887a', rough: 0.95, tile: 4 }),
    k.material('Facade1', { map: 'grey_plaster', color: '#7d7468', rough: 0.95, tile: 4 }),
    k.material('Facade2', { map: 'grey_plaster', color: '#8a7a66', rough: 0.95, tile: 4 }),
    k.material('Slate', { map: 'roof_slates_02', color: '#7f8a92', rough: 0.5, tile: 3 }),
    k.material('Copper', { color: '#4d7266', rough: 0.55, metal: 0.3 }),
    k.material('Pane', { color: '#0b1016', rough: 0.1 }),
    k.material('PaneLit', { color: '#2a1c0c', rough: 0.4, glow: '#ffb45e' }),
    k.material('PaneDim', { color: '#20160b', rough: 0.4, glow: '#8a5522' }),
    k.material('Iron', { color: '#15171a', rough: 0.5, metal: 0.6 }),
    k.material('CarPaint', { color: '#0d1013', rough: 0.14, metal: 0.4 }),
    k.material('Chrome', { color: '#b8bcc0', rough: 0.18, metal: 1 }),
    k.material('Headlight', { color: '#ffffff', glow: '#fff0c8' }),
    k.material('Tyre', { color: '#0e0d0c', rough: 0.95 }),
    k.material('Bronze', { color: '#5a4630', rough: 0.42, metal: 0.75 }),
  ]);
  const win = (x, y, z, w, h, lit) => {
    k.box(rand() < lit ? (rand() < 0.35 ? 'PaneDim' : 'PaneLit') : 'Pane', [x, y, z - 0.05], [w, h, 0.05]);
    k.box('StoneSmooth', [x, y - 0.14, z + 0.06], [w + 0.4, 0.14, 0.26]);
    for (const s of [-1, 1]) k.box('StoneSmooth', [x + s * (w / 2 + 0.09), y, z + 0.02], [0.18, h, 0.12]);
    k.box('StoneSmooth', [x, y + h, z + 0.05], [w + 0.5, 0.2, 0.2]);
    k.box('Iron', [x, y, z - 0.015], [0.05, h, 0.03]);
    for (const t of [0.33, 0.68]) k.box('Iron', [x, y + h * t, z - 0.015], [w, 0.05, 0.03]);
  };
  // Parliament: steps, portico, dome.
  k.within([0, 0, -25], 0, () => {
    for (let i = 0; i < 9; i++) k.box('StoneSmooth', [0, i * 0.2, 6.6 - i * 0.42], [19 - i * 0.12, 0.2, 7]);
    k.box('Stone', [0, 0, -4], [44, 11.2, 12]);
    k.box('StoneSmooth', [0, 1.8, 3.5], [17.4, 0.12, 6]);
    k.box('Stone', [0, 1.8, 1.6], [17, 9.4, 1]);
    for (let i = 0; i < 8; i++) {
      const x = -7.7 + i * 2.2;
      k.box('StoneSmooth', [x, 1.9, 5.2], [1.15, 0.24, 1.15]);
      k.lathe('StoneSmooth', [x, 2.14, 5.2], [[0.55, 0], [0.55, 0.12], [0.46, 0.2], [0.465, 2.5], [0.39, 7], [0.5, 7.12], [0.56, 7.35], [0, 7.35]], 18);
      k.box('StoneSmooth', [x, 9.49, 5.2], [1.2, 0.16, 1.2]);
    }
    for (let i = 0; i < 7; i++) win(-6.6 + i * 2.2, i === 3 ? 1.9 : 2.7, 2.14, i === 3 ? 1.5 : 1.15, i === 3 ? 4.6 : 3.2, 0.95);
    for (let i = 0; i < 7; i++) win(-6.6 + i * 2.2, 7.3, 2.14, 1.0, 1.2, 0.6);
    k.box('StoneSmooth', [0, 9.65, 3.9], [18, 0.9, 4]); k.box('StoneSmooth', [0, 10.55, 4], [18.7, 0.28, 4.4]);
    k.flat('StoneSmooth', [[-9.3, 0], [9.3, 0], [0, 3]], 3.6, [0, 10.83, 2]);
    k.flat('Stone', [[-7.6, 0.25], [7.6, 0.25], [0, 2.55]], 0.1, [0, 10.83, 5.56]);
    k.flat('Copper', [[-9.6, 0], [0, 3.1], [9.6, 0], [9.6, 0.24], [0, 3.36], [-9.6, 0.24]], 4.2, [0, 10.83, 1.8]);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = s * (10.3 + i * 2.1); win(x, 2.2, 2.02, 1.1, 2.9, 0.55); win(x, 6.6, 2.02, 1.1, 2.3, 0.4); if (i) k.box('StoneSmooth', [x - s * 1.05, 0.9, 2.05], [0.42, 9.2, 0.24]); }
    k.box('StoneSmooth', [0, 0, 2.05], [44.3, 0.9, 0.3]); k.box('StoneSmooth', [0, 10.2, -3.8], [45, 0.5, 12.6]); k.box('StoneSmooth', [0, 10.7, 2.1], [44.6, 0.9, 0.3]);
    k.lathe('Stone', [0, 11, -4], [[5.4, 0], [5.4, 2.2], [5.7, 2.3], [5.7, 2.7], [4.7, 2.8], [4.7, 6.4], [5.1, 6.6], [5.1, 7], [0, 7]], 36);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; k.within([Math.sin(a) * 4.66, 14.2, -4 + Math.cos(a) * 4.66], a, () => k.box(i % 3 ? 'PaneLit' : 'PaneDim', [0, 0, 0.03], [0.7, 2.5, 0.06])); k.lathe('StoneSmooth', [Math.sin(a + 0.196) * 4.95, 13.8, -4 + Math.cos(a + 0.196) * 4.95], [[0.2, 0], [0.17, 3.6], [0.26, 3.7], [0, 3.7]], 8); }
    k.lathe('Copper', [0, 18, -4], Array.from({ length: 15 }, (_, i) => { const t = (i / 14) * 1.42; return [4.8 * Math.cos(t), 5.2 * Math.sin(t)]; }), 32);
    k.lathe('Copper', [0, 23, -4], [[0.9, 0], [0.75, 0.3], [0.7, 2], [0.95, 2.1], [0.6, 2.9], [0.12, 3.6], [0.06, 5.4], [0, 5.5]], 14);
    k.lathe('PaneLit', [0, 23.4, -4], [[0.72, 0], [0.72, 1.3]], 12);
    // A plain striped flag, belonging to no real country.
    k.lathe('Iron', [0, 13.8, 4], [[0.05, 0], [0.04, 4.4], [0.09, 4.45], [0, 4.6]], 8);
  });
  // Town houses along both sides.
  const row = (side) => {
    let z = 9;
    for (let b = 0; b < 4; b++) {
      const w = 7.4 + rand() * 2.2, floors = 3 + Math.floor(rand() * 2), f = `Facade${(b + (side > 0 ? 1 : 0)) % 3}`, d = 9, H0 = 4.1, F = 3.25, h = H0 + floors * F;
      k.within([side * 14.5, 0, z - w / 2], -side * Math.PI / 2, () => {
        k.box(f, [0, 0, -d / 2], [w, h, d]);
        k.box('Stone', [0, 0, 0.04], [w, H0 - 0.35, 0.16]); k.box('StoneSmooth', [0, H0 - 0.35, 0.12], [w + 0.1, 0.28, 0.4]);
        k.box('StoneSmooth', [0, h - 0.4, 0.2], [w + 0.2, 0.22, 0.6]); k.box('StoneSmooth', [0, h - 0.18, 0.28], [w + 0.35, 0.22, 0.8]);
        const n = Math.floor(w / 1.9), c = w / n;
        for (let i = 0; i < n; i++) {
          const x = -w / 2 + c * (i + 0.5);
          if (i === Math.floor(n / 2)) { k.box('Iron', [x, 0, 0.09], [1.25, 2.7, 0.1]); k.box('PaneLit', [x, 2.75, 0.1], [1.25, 0.5, 0.06]); k.box('StoneSmooth', [x, 3.25, 0.2], [1.9, 0.2, 0.5]); }
          else win(x, 0.95, 0.16, 1.25, 2.0, 0.5);
          for (let r = 0; r < floors; r++) win(x, H0 + r * F + 0.65, 0.05, 0.95, 1.85 - r * 0.12, 0.34);
        }
        const g = new THREE.BufferGeometry(), a = [-w / 2, h, 0.3], e = [w / 2, h, 0.3], s = [w / 2 - 0.3, h + 2.6, -1.5], t = [-w / 2 + 0.3, h + 2.6, -1.5];
        g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...e, ...s, ...a, ...s, ...t], 3)); k.geometry('Slate', g);
        k.box('Slate', [0, h, -d / 2 - 0.9], [w - 0.6, 2.6, d - 1.4]);
        for (let i = 0; i < n - 1; i++) { const x = -w / 2 + c * (i + 1); k.box('Slate', [x, h + 0.3, -0.35], [1.05, 1.65, 1.2]); k.box(rand() < 0.35 ? 'PaneLit' : 'Pane', [x, h + 0.55, 0.26], [0.65, 1.05, 0.04]); }
        k.box(f, [w / 3, h + 2.2, -3], [0.9, 1.9, 0.9]);
      });
      z -= w + 0.06;
    }
  };
  row(-1); row(1);
  // Kerbs and pavements.
  for (const s of [-1, 1]) { k.box('StoneSmooth', [s * 13.1, 0, -7], [2.8, 0.13, 34]); }
  // Monument.
  k.within([0, 0, -10.5], 0, () => {
    k.box('StoneSmooth', [0, 0, 0], [4, 0.25, 4]); k.box('StoneSmooth', [0, 0.25, 0], [3.2, 0.25, 3.2]);
    k.box('Stone', [0, 0.5, 0], [2, 2, 2]); k.box('StoneSmooth', [0, 2.5, 0], [2.4, 0.22, 2.4]);
    k.box('Bronze', [0, 1.1, 1.01], [1.2, 0.7, 0.04]);
  });
  // A 1930s saloon car, from a side profile and two pairs of wings.
  k.within([7.4, 0, -2.2], 0.5, () => {
    const body = [[-2.25, 0.42], [2.2, 0.42], [2.3, 0.62], [2.22, 0.98], [0.95, 1.12], [0.62, 1.7], [0.3, 1.8], [-1.35, 1.8], [-1.75, 1.66], [-2.1, 1.05], [-2.32, 0.7]];
    k.flat('CarPaint', body, 1.3, [0.65, 0, 0], -Math.PI / 2, 0.06);
    for (const s of [-1, 1]) {
      k.flat('Pane', [[0.5, 1.2], [0.36, 1.62], [-0.32, 1.66], [-0.32, 1.2]], 0.02, [s * 0.715 + 0.01, 0, 0], -Math.PI / 2); k.flat('Pane', [[-0.44, 1.2], [-0.44, 1.66], [-1.3, 1.64], [-1.42, 1.2]], 0.02, [s * 0.715 + 0.01, 0, 0], -Math.PI / 2);
      for (const z of [1.45, -1.4]) {
        k.geometry('Tyre', new THREE.TorusGeometry(0.3, 0.09, 10, 24), new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(s * 0.78, 0.38, z));
        k.geometry('Chrome', new THREE.CylinderGeometry(0.16, 0.2, 0.08, 18), new THREE.Matrix4().makeRotationZ(-s * Math.PI / 2).setPosition(s * 0.82, 0.38, z));
        k.sheet('CarPaint', 26, 6, (u, t) => { const a = lerp(-0.45, Math.PI + 0.35, u), r = 0.5 + 0.06 * Math.sin(t * Math.PI); return [s * (0.62 + t * 0.36), 0.38 + Math.sin(a) * r, z + s * -Math.cos(a) * r * 1.18]; });
      }
      k.box('CarPaint', [s * 0.86, 0.36, 0.02], [0.26, 0.05, 2.0]);
      k.geometry('Chrome', new THREE.SphereGeometry(0.15, 16, 12), new THREE.Matrix4().makeScale(1, 1, 1.4).setPosition(s * 0.5, 0.92, 2.2));
      k.geometry('Headlight', new THREE.CylinderGeometry(0.125, 0.125, 0.04, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(s * 0.5, 0.92, 2.4));
    }
    k.box('Chrome', [0, 0.48, 2.3], [0.62, 0.56, 0.05]); for (let i = -4; i <= 4; i++) k.box('Iron', [i * 0.06, 0.52, 2.33], [0.02, 0.46, 0.02]);
    k.box('Chrome', [0, 0.42, 2.46], [1.7, 0.09, 0.05]); k.box('Chrome', [0, 0.42, -2.42], [1.6, 0.09, 0.05]);
    k.sheet('Pane', 4, 2, (u, t) => [(u - 0.5) * 1.1, 1.18 + t * 0.44, 0.98 - t * 0.3]);
  });
  const lamps = [[-6.2, 2.5], [6.2, 2.8], [-6.4, -5.5], [6.4, -6], [-6.4, -13.5], [6.4, -13.5], [-11.9, -1.5], [11.9, -10]];
  await Promise.all([k.model('horse_statue_01', [0, 2.72, -10.5], -0.9, 11, { tint: '#4a3a2a' }), ...lamps.map(([x, z]) => k.model('street_lamp_01', [x, 0, z], 0, 1))]);
  await k.save('square.glb', 1024, 0.25);
}
const lerp = (a, b, t) => a + (b - a) * t;

async function props() {
  const k = new Kit();
  await k.model('GreenChair_01', [0, 0, 0]);
  await k.save('chair.glb', 512, 0.6);
}

const only = process.argv[4];
const jobs = { chamber, square, props };
await Promise.all(Object.entries(jobs).filter(([n]) => !only || n === only).map(([, f]) => f()));
