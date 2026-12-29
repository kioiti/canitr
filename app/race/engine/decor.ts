import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { MapDef } from "./data";
import { toon } from "./character";
import { SHOULDER, type Track } from "./track";
import { bannerTexture, billboardTexture, themeColors } from "./props";
import { floorTexture, softDot } from "./textures";

type Own = <T extends { dispose(): void }>(o: T) => T;
type Anim = (t: number, dt: number) => void;

const shade = (c: number, l: number, s = 0, h = 0) => new THREE.Color(c).offsetHSL(h, s, l).getHex();

function blobby(seed: number, amt = 0.12, detail = 2) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + seed * 2) * Math.sin(v.z * 3.3 + seed * 3);
    v.multiplyScalar(1 + n * amt * 2);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function lathe(pts: [number, number][], seg = 16) {
  return new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(14), seg);
}

/** Bakes static meshes into one vertex-colored mesh per chunk. */
class Baker {
  private chunks = new Map<number, THREE.BufferGeometry[]>();
  constructor(private glow = false) {}
  add(root: THREE.Object3D, chunk: number) {
    root.updateMatrixWorld(true);
    const list = this.chunks.get(chunk) ?? [];
    this.chunks.set(chunk, list);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.userData.keep) return;
      const src = m.geometry;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", src.attributes.position.clone());
      g.setAttribute("normal", src.attributes.normal.clone());
      if (src.index) g.setIndex(src.index.clone());
      const ng = g.index ? g.toNonIndexed() : g;
      if (ng !== g) g.dispose();
      ng.applyMatrix4(m.matrixWorld);
      if (m.matrixWorld.determinant() < 0) {
        for (const attr of [ng.attributes.position, ng.attributes.normal]) {
          const a = attr.array as Float32Array;
          for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
        }
      }
      const col = (m.material as THREE.MeshToonMaterial).color;
      const n = ng.attributes.position.count;
      const arr = new Float32Array(n * 3);
      const pos = ng.attributes.position;
      for (let i = 0; i < n; i++) {
        const k = this.glow ? 1 : 0.94 + 0.06 * Math.sin(pos.getY(i) * 0.7 + pos.getX(i) * 0.3);
        arr[i * 3] = col.r * k; arr[i * 3 + 1] = col.g * k; arr[i * 3 + 2] = col.b * k;
      }
      ng.setAttribute("color", new THREE.BufferAttribute(arr, 3));
      list.push(ng);
    });
  }
  build(parent: THREE.Object3D, mat: THREE.Material, own: Own, shadow: boolean) {
    for (const list of this.chunks.values()) {
      if (!list.length) continue;
      const merged = own(mergeGeometries(list));
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = shadow;
      parent.add(mesh);
    }
  }
}

export function buildDecor(track: Track, m: MapDef, r: () => number, own: Own) {
  const g = track.group;
  const path = track.path;
  const animators: Anim[] = [];
  const G = {
    trunk: own(lathe([[0, 0], [0.6, 0], [0.38, 0.4], [0.3, 1.5], [0.22, 3], [0, 3.1]], 10)),
    ball: own(blobby(1, 0.1, 2)),
    ball2: own(blobby(4, 0.14, 1)),
    smooth: own(new THREE.SphereGeometry(1, 16, 12)),
    low: own(new THREE.SphereGeometry(1, 8, 6)),
    half: own(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
    cone: own(new THREE.ConeGeometry(1, 2, 12)),
    cyl: own(new THREE.CylinderGeometry(1, 1, 2, 14)),
    box: own(new RoundedBoxGeometry(2, 2, 2, 2, 0.25)),
    rock: own(blobby(7, 0.2, 1)),
    pyr: own(new THREE.ConeGeometry(1, 1, 4)),
    ring: own(new THREE.TorusGeometry(1, 0.08, 8, 32)),
    cap: own(lathe([[0, -0.15], [0.9, -0.1], [1, 0.05], [0.85, 0.45], [0.45, 0.8], [0, 0.9]], 18)),
    pine: own(lathe([[0, 0], [1, 0.05], [0.8, 0.3], [0.4, 0.8], [0, 1.4]], 12)),
    dome: own(lathe([[0, 0], [1, 0], [0.95, 0.4], [0.6, 0.85], [0, 1]], 16)),
  };
  const add = (p: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | number, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx) => {
    const mesh = new THREE.Mesh(geo, typeof mat === "number" ? toon(mat) : mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    p.add(mesh);
    return mesh;
  };
  const glow = (c: number, k = 1.4) => own(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }));
  const pick = () => m.deco[Math.floor(r() * m.deco.length)];

  const lollyCanvas = document.createElement("canvas");
  lollyCanvas.width = lollyCanvas.height = 128;
  const lc = lollyCanvas.getContext("2d")!;
  lc.fillStyle = "#fff"; lc.fillRect(0, 0, 128, 128);
  lc.strokeStyle = "#ff4d6d"; lc.lineWidth = 12;
  lc.beginPath();
  for (let a = 0; a < Math.PI * 10; a += 0.1) lc.lineTo(64 + Math.cos(a) * a * 2, 64 + Math.sin(a) * a * 2);
  lc.stroke();
  const lollyTex = own(new THREE.CanvasTexture(lollyCanvas));
  lollyTex.colorSpace = THREE.SRGBColorSpace;
  const lollyMat = own(new THREE.MeshLambertMaterial({ map: lollyTex }));
  const lava = glow(0xff7b1a);
  const star = glow(0xfff3b0, 1.8);
  const windowGlow = glow(0xffd27a, 1.2);

  const solid = new Baker();
  const lights = new Baker(true);
  const keep = <T extends THREE.Object3D>(o: T) => { o.userData.keep = true; return o; };

  const tree = (d: THREE.Object3D, c: number) => {
    add(d, G.trunk, 0x8b5a2b, 0, 0, 0);
    add(d, G.cyl, 0x8b5a2b, 0.5, 2.2, 0, 0.12, 0.6, 0.12).rotation.z = -0.8;
    add(d, G.ball, shade(c, -0.06), 0, 3.6, 0, 2.1, 1.7, 2.1);
    add(d, G.ball, c, 1.2, 3.3, 0.4, 1.4);
    add(d, G.ball, c, -1.1, 3.5, -0.4, 1.4);
    add(d, G.ball, shade(c, 0.06), 0.2, 4.8, 0.1, 1.4, 1.2, 1.4);
    add(d, G.ball2, shade(c, 0.03), -0.3, 3.4, 1.2, 1.1);
  };
  const house = (d: THREE.Object3D, wall: number, roof: number, snowy = false) => {
    add(d, G.box, wall, 0, 1.5, 0, 2, 1.5, 1.7);
    const rf = add(d, G.pyr, roof, 0, 4, 0, 3.1, 2.2, 2.8);
    rf.rotation.y = Math.PI / 4;
    if (snowy) add(d, G.pyr, 0xffffff, 0, 4.3, 0, 2.9, 1.8, 2.6).rotation.y = Math.PI / 4;
    add(d, G.box, 0x7a4a2a, 0, 0.9, 1.72, 0.45, 0.9, 0.08);
    add(d, G.box, 0x9a6a5a, 1.1, 4.2, -0.5, 0.3, 0.8, 0.3);
    return [[-1.1, 1.8, 1.74], [1.1, 1.8, 1.74]] as [number, number, number][];
  };

  const floating = m.floor === null;
  for (let z = 10; z > track.finishZ - 40; z -= 8) {
    const s = track.nextSegment(z);
    for (const sd of [-1, 1]) {
      if (r() < (floating ? 0.65 : 0.25)) continue;
      const d = new THREE.Group();
      const L = new THREE.Group();
      const x = s.x + sd * (s.w / 2 + (floating ? 30 : 24) + r() * 30);
      path.toWorld(x, floating ? s.y0 - 6 + r() * 14 : -12, z + r() * 6, d.position);
      const sc = floating ? 0.7 + r() * 0.9 : 2 + r() * 1.8;
      if (path.clearance(d.position.x, d.position.z) < (floating ? 28 : 24 + sc * 2.2)) continue;
      d.scale.setScalar(sc);
      d.rotation.y = r() * Math.PI * 2;
      L.position.copy(d.position); L.scale.copy(d.scale); L.rotation.copy(d.rotation);
      const v = r();
      switch (m.id) {
        case "meadow":
          if (v < 0.1 && z < -60) {
            for (const w of house(d, 0xfff1dc, 0xe0604a)) add(L, G.box, windowGlow, ...w, 0.35, 0.4, 0.05);
          } else if (v < 0.25) {
            add(d, G.ball, 0x4caf50, 0, 0.8, 0, 1.6, 1.1, 1.6);
            add(d, G.ball2, 0x5cc160, 1.1, 0.6, 0.3, 1);
            for (let k = 0; k < 6; k++) add(d, G.low, m.deco[1 + (k % 2)], Math.cos(k) * 1.2, 1.5 + (k % 2) * 0.2, Math.sin(k) * 1.2, 0.2);
          } else {
            const c = r() < 0.2 ? m.deco[1] : shade(m.deco[0], (r() - 0.5) * 0.08);
            tree(d, c);
            if (r() < 0.3) for (let k = 0; k < 5; k++) add(d, G.low, 0xff4d4d, Math.cos(k * 1.3) * 2, 3.4 + (k % 2) * 0.6, Math.sin(k * 1.3) * 2, 0.22);
          }
          break;
        case "candy":
          if (v < 0.35) {
            add(d, G.cyl, 0xffffff, 0, 2.5, 0, 0.15, 2.5, 0.15);
            const holder = new THREE.Group();
            holder.position.copy(d.position); holder.scale.copy(d.scale); holder.rotation.copy(d.rotation);
            keep(add(holder, G.cyl, lollyMat, 0, 5.5, 0, 1.6, 0.2, 1.6)).rotation.x = Math.PI / 2;
            g.add(holder);
            add(d, G.ring, 0xff4d6d, 0, 5.5, 0, 1.6, 1.6, 3);
          } else if (v < 0.55) {
            add(d, G.cyl, 0xf2b36b, 0, 1, 0, 1.5, 1, 1.5);
            add(d, G.dome, 0xfff0f6, 0, 2, 0, 1.7, 1.4, 1.7);
            add(d, G.dome, 0xff8fc7, 0, 2.9, 0, 1.1, 1, 1.1);
            add(d, G.smooth, 0xe11d48, 0, 4, 0, 0.35);
          } else if (v < 0.75) {
            for (let k = 0; k < 8; k++) add(d, G.cyl, k % 2 ? 0xffffff : 0xff3b5c, 0, 0.4 + k * 0.8, 0, 0.35, 0.4, 0.35);
            add(d, G.ring, 0xff3b5c, 0.7, 6.4, 0, 0.7, 0.7, 4);
          } else {
            add(d, G.dome, pick(), 0, 0, 0, 2.4, 2.6, 2.4);
            add(d, G.smooth, 0xffffff, 0.6, 1.8, 0.8, 0.4);
          }
          break;
        case "forest": {
          if (v < 0.3) { tree(d, 0x2f7d5b); break; }
          const c = pick();
          add(d, G.trunk, 0xfff1dc, 0, 0, 0, 1.8, 1.3, 1.8);
          add(d, G.cap, c, 0, 3.6, 0, 2.7, 2.3, 2.7);
          add(d, G.cyl, 0xf3dcc0, 0, 3.35, 0, 2.3, 0.08, 2.3);
          for (let k = 0; k < 7; k++) {
            const a = k * 0.9, rr = k % 2 ? 1.2 : 1.9;
            add(d, G.low, 0xffffff, Math.cos(a) * rr, 3.6 + (k % 2 ? 1.7 : 1.15), Math.sin(a) * rr, 0.32, 0.2, 0.32);
          }
          add(d, G.cyl, 0xfff1dc, 2.2, 0.5, 0.5, 0.2, 0.5, 0.2);
          add(d, G.cap, c, 2.2, 1, 0.5, 0.8, 0.7, 0.8);
          break;
        }
        case "snow":
          if (v < 0.65) {
            add(d, G.trunk, 0x6b4a2f, 0, 0, 0, 1, 0.6, 1);
            for (let k = 0; k < 4; k++) {
              const w = 2.1 - k * 0.42;
              add(d, G.pine, m.deco[0], 0, 1.2 + k * 1.25, 0, w, 1.5, w);
              add(d, G.pine, 0xffffff, 0, 1.75 + k * 1.25, 0, w * 0.72, 1.15, w * 0.72);
            }
          } else if (v < 0.8) {
            for (const w of house(d, 0xb5835a, 0x8a3b3b, true)) add(L, G.box, windowGlow, ...w, 0.35, 0.4, 0.05);
          } else {
            add(d, G.smooth, 0xffffff, 0, 1.2, 0, 1.3);
            add(d, G.smooth, 0xffffff, 0, 3, 0, 0.9);
            add(d, G.cone, 0xff8c1a, 0, 3, -1, 0.15, 0.4, 0.15).rotation.x = -Math.PI / 2;
            for (const e of [-1, 1]) add(d, G.low, 0x222222, e * 0.3, 3.3, -0.8, 0.1);
            add(d, G.cyl, 0x222222, 0, 3.8, 0, 0.8, 0.05, 0.8);
            add(d, G.cyl, 0x222222, 0, 4.2, 0, 0.5, 0.4, 0.5);
            add(d, G.ring, m.deco[2], 0, 2.3, 0, 0.8, 0.8, 2).rotation.x = Math.PI / 2;
          }
          break;
        case "desert":
          if (v < 0.4) {
            add(d, G.cyl, m.deco[0], 0, 2.5, 0, 0.5, 2.5, 0.5);
            add(d, G.smooth, m.deco[0], 0, 5, 0, 0.5);
            for (const [e, h] of [[1, 2.8], [-1, 2]] as const) {
              add(d, G.cyl, m.deco[0], e * 0.9, h, 0, 0.3, 0.6, 0.3).rotation.z = Math.PI / 2;
              add(d, G.cyl, m.deco[0], e * 1.4, h + 0.7, 0, 0.3, 0.8, 0.3);
              add(d, G.smooth, m.deco[0], e * 1.4, h + 1.5, 0, 0.3);
            }
            add(d, G.low, 0xff6b9a, 0, 5.5, 0, 0.2);
          } else if (v < 0.65) {
            add(d, G.box, m.deco[2], 0, 0.3, 0, 1.2, 0.3, 1.2);
            add(d, G.cyl, m.deco[1], 0, 3, 0, 0.8, 3, 0.8);
            for (let k = 0; k < 3; k++) add(d, G.cyl, shade(m.deco[1], -0.08), 0, 1.5 + k * 1.6, 0, 0.86, 0.08, 0.86);
            add(d, G.box, m.deco[2], 0, 6.2, 0, 1.2, 0.3, 1.2);
          } else if (v < 0.85) {
            for (let k = 0; k < 4; k++) add(d, G.cyl, 0x9c6b3f, k * 0.15, 0.7 + k * 1.3, 0, 0.3 - k * 0.03, 0.7, 0.3 - k * 0.03);
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2;
              const leaf = add(d, G.smooth, 0x4f9a3c, 0.45 + Math.cos(a) * 1.2, 5.2, Math.sin(a) * 1.2, 1.5, 0.12, 0.45);
              leaf.rotation.set(0, -a, -0.35);
            }
          } else add(d, G.rock, m.deco[1], 0, 1.2, 0, 2.5, 1.8, 2);
          break;
        case "volcano":
          add(d, G.rock, m.deco[0], 0, 1.5, 0, 2.5, 3, 2.5);
          add(d, G.rock, shade(m.deco[0], 0.05), 1.8, 0.8, 0.6, 1.4, 1.4, 1.4);
          add(d, G.cone, m.deco[0], 0.5, 4, 0, 1, 2.5, 1);
          add(L, G.smooth, lava, 0, 0.15, 0, 3.2, 0.25, 3.2);
          for (let k = 0; k < 3; k++) add(L, G.cone, lava, Math.cos(k * 2) * 2.2, 1, Math.sin(k * 2) * 2.2, 0.25, 0.8, 0.25);
          break;
        case "sky":
          add(d, G.cone, m.side, 0, -5, 0, 6, 5, 6).rotation.x = Math.PI;
          add(d, G.rock, shade(m.side, -0.06), 2.5, -3, 1, 2.5, 3, 2.5);
          add(d, G.cyl, 0x9be37a, 0, 0, 0, 6, 0.5, 6);
          add(d, G.dome, 0xa8ec88, 0, 0.4, 0, 5.8, 0.6, 5.8);
          if (v < 0.5) {
            const t = new THREE.Group(); t.position.y = 0.5; d.add(t); tree(t, 0x6cc46a);
          } else {
            for (let k = 0; k < 4; k++) add(d, G.cyl, 0xffffff, Math.cos(k * 1.57) * 2.5, 2.5, Math.sin(k * 1.57) * 2.5, 0.4, 2, 0.4);
            add(d, G.dome, 0xffd166, 0, 4.5, 0, 3.4, 2.4, 3.4);
          }
          break;
        case "night": {
          const c = pick();
          const sz = 2 + r() * 4;
          add(d, G.smooth, c, 0, 0, 0, sz);
          add(d, G.cyl, shade(c, -0.1), 0, sz * 0.3, 0, sz * 0.97, sz * 0.08, sz * 0.97);
          add(d, G.cyl, shade(c, 0.08), 0, -sz * 0.35, 0, sz * 0.95, sz * 0.06, sz * 0.95);
          if (r() < 0.5) add(d, G.ring, 0xffffff, 0, 0, 0, sz * 1.6, sz * 1.6, 0.4).rotation.x = Math.PI / 2.4;
          add(d, G.smooth, 0xcfc8ff, sz * 2.2, sz * 0.6, 0, sz * 0.25);
          add(L, G.low, star, -sz * 2.2, sz, 0, 0.4);
          break;
        }
      }
      const chunk = Math.floor(-z / 120);
      solid.add(d, chunk);
      lights.add(L, chunk);
    }
  }

  // landmarks
  const landmark = (z: number, sd: number) => {
    const d = new THREE.Group();
    const L = new THREE.Group();
    const s = track.nextSegment(z);
    path.toWorld(s.x + sd * 55, floating ? s.y0 : -12, z, d.position);
    if (path.clearance(d.position.x, d.position.z) < 40) return;
    d.rotation.y = path.angle(z) + (sd > 0 ? -Math.PI / 2 : Math.PI / 2);
    L.position.copy(d.position); L.rotation.copy(d.rotation);
    switch (m.id) {
      case "meadow": {
        add(d, G.box, 0xf3ead8, 0, 8, 0, 12, 8, 6);
        for (const e of [-1, 1]) {
          add(d, G.cyl, 0xf3ead8, e * 13, 12, 0, 4, 12, 4);
          add(d, G.cone, 0x4f7cff, e * 13, 30, 0, 5.5, 6, 5.5);
        }
        add(d, G.cyl, 0xfff6e6, 0, 18, -2, 5, 18, 5);
        add(d, G.cone, 0xff6b8a, 0, 43, -2, 6.5, 7, 6.5);
        add(d, G.box, 0x6b4a2f, 0, 4, 6.1, 3, 4, 0.3);
        for (let k = -2; k <= 2; k++) add(L, G.box, windowGlow, k * 4.5, 11, 6.1, 0.8, 1.4, 0.2);
        break;
      }
      case "candy":
        for (let k = 0; k < 3; k++) {
          const w = 14 - k * 4;
          add(d, G.cyl, k % 2 ? 0xfff0f6 : 0xff8fc7, 0, 5 + k * 10, 0, w, 5, w);
          add(d, G.ring, 0xffffff, 0, 10 + k * 10, 0, w, w, 8).rotation.x = Math.PI / 2;
        }
        add(d, G.smooth, 0xe11d48, 0, 33, 0, 3);
        break;
      case "forest":
        add(d, G.trunk, 0x6b4a2f, 0, 0, 0, 14, 10, 14);
        add(d, G.ball, 0x2f7d5b, 0, 34, 0, 18, 12, 18);
        add(d, G.ball, 0x3f9a6b, 10, 30, 4, 11);
        add(d, G.ball, 0x3f9a6b, -10, 31, -3, 11);
        for (let k = 0; k < 8; k++) add(L, G.low, star, Math.cos(k) * 16, 26 + (k % 3) * 4, Math.sin(k) * 16, 0.8);
        break;
      case "snow":
        for (let k = 0; k < 5; k++) {
          const c = add(d, G.cone, 0xbfe6ff, Math.cos(k * 1.3) * 6, 12, Math.sin(k * 1.3) * 6, 4, 14 - k, 4);
          c.rotation.set(Math.sin(k) * 0.3, 0, Math.cos(k) * 0.3);
        }
        add(d, G.cone, 0xe0f4ff, 0, 18, 0, 5, 18, 5);
        break;
      case "desert":
        for (let k = 0; k < 6; k++) add(d, G.box, shade(0xd4a373, k % 2 ? -0.04 : 0.02), 0, 2.5 + k * 5, 0, 18 - k * 3, 2.5, 18 - k * 3);
        add(d, G.pyr, 0xffd23f, 0, 33, 0, 4, 6, 4);
        break;
      case "volcano":
        add(d, G.cone, 0x2b1d1a, 0, 20, 0, 26, 22, 26);
        add(L, G.cyl, lava, 0, 38, 0, 5, 1, 5);
        for (let k = 0; k < 4; k++) {
          const a = k * 1.57;
          const f = add(L, G.box, lava, Math.cos(a) * 12, 20, Math.sin(a) * 12, 1, 16, 1);
          f.rotation.set(Math.sin(a) * -0.55, 0, Math.cos(a) * 0.55);
        }
        break;
      case "sky":
        add(d, G.cone, m.side, 0, -14, 0, 16, 14, 16).rotation.x = Math.PI;
        add(d, G.cyl, 0x9be37a, 0, 0, 0, 16, 1, 16);
        add(d, G.cyl, 0xffffff, 0, 14, 0, 5, 14, 5);
        add(d, G.dome, 0xffd166, 0, 28, 0, 7, 8, 7);
        for (let k = 0; k < 6; k++) add(d, G.cyl, 0xffffff, Math.cos(k) * 11, 5, Math.sin(k) * 11, 1, 5, 1);
        break;
      case "night":
        add(d, G.smooth, 0xffb86b, 0, 10, 0, 16);
        add(d, G.ring, 0xffe0b0, 0, 10, 0, 26, 26, 0.5).rotation.x = 1.3;
        add(d, G.ring, 0xffc890, 0, 10, 0, 31, 31, 0.4).rotation.x = 1.3;
        break;
    }
    solid.add(d, 1000 + Math.floor(-z));
    lights.add(L, 1000 + Math.floor(-z));
  };
  for (let z = -150, i = 0; z > track.finishZ; z -= 280, i++) landmark(z, i % 2 ? 1 : -1);

  const th = themeColors(m);
  const kit = track.kit;
  const lampGlow = glow(m.id === "night" ? 0x7ef0ff : m.id === "volcano" ? 0xff8c1a : 0x7dff9a, 1.5);
  const at = (x: number, y: number, z: number) => { const o = new THREE.Group(); path.place(o, x, y, z); return o; };
  const chunkOf = (z: number) => Math.floor(-z / 120);

  // instanced star lamps
  const lampSpots: THREE.Matrix4[] = [];
  for (let z = 6; z > track.finishZ - 20; z -= 24) {
    const s = track.segmentAt(z);
    if (!s || s.bridge) continue;
    for (const sd of [-1, 1]) {
      const x = s.x + sd * (track.widthOn(s, z) / 2 + 3.6), y = track.heightOn(s, z);
      const d = at(x, y, z), L = at(x, y, z);
      add(d, G.cyl, 0xf2f2f2, 0, 2, 0, 0.1, 2, 0.1);
      add(d, G.cyl, th.accent, 0, 0.2, 0, 0.25, 0.2, 0.25);
      add(L, G.smooth, lampGlow, 0, 3.6, 0.12, 0.22);
      add(d, kit.star, 0xff4d4d, 0, 4.6, 0, 0.85, 0.85, 0.8);
      add(d, kit.star, 0xffd23f, 0, 4.6, 0.1, 0.7, 0.7, 0.8);
      for (const w of [-1, 1]) add(d, kit.wing, 0xffc2dc, w * 0.5, 4.6, -0.05, w * 0.55, 0.55, 0.6);
      solid.add(d, chunkOf(z));
      lights.add(L, chunkOf(z));
      d.updateMatrixWorld();
      lampSpots.push(d.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, 4.6, 0.36).scale(new THREE.Vector3(0.65, 0.65, 1))));
    }
  }
  const faces = new THREE.InstancedMesh(kit.faceG, kit.face, lampSpots.length);
  lampSpots.forEach((mx, i) => faces.setMatrixAt(i, mx));
  faces.computeBoundingSphere();
  g.add(own(faces));

  // A-frame banners
  const bannerMats = [["#ff9a2e", "#ff6a1a", "카니 레이스"], ["#ffd23f", "#ffb000", "GO GO!"], ["#5ab8ff", "#3b6fd6", "달려라!"]].map(([a, b, t]) =>
    own(new THREE.MeshLambertMaterial({ map: own(bannerTexture(a, b, t)), emissive: 0x222222 })));
  const bannerG = own(new THREE.PlaneGeometry(4.4, 1.8));
  const bannerSpots: THREE.Matrix4[][] = [[], [], []];
  for (let z = 14, i = 0; z > track.finishZ - 20; z -= 4.8, i++) {
    const s = track.segmentAt(z);
    if (!s || s.bridge || (i % 14) > 10) continue;
    for (const sd of [-1, 1]) {
      const x = s.x + sd * (track.widthOn(s, z) / 2 + 2.2), y = track.heightOn(s, z);
      const d = at(x, y, z);
      d.rotateY(-sd * (Math.PI / 2 - 0.25));
      add(d, G.box, 0xf4f4f4, 0, 1, 0, 2.3, 1, 0.08).rotation.x = -0.25;
      add(d, G.box, 0xdddddd, 0, 1, -0.5, 2.3, 1, 0.08).rotation.x = 0.25;
      solid.add(d, chunkOf(z));
      d.updateMatrixWorld();
      const local = new THREE.Matrix4().compose(new THREE.Vector3(0, 1.02, 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25, 0, 0)), new THREE.Vector3(1, 1, 1));
      bannerSpots[i % 3].push(d.matrixWorld.clone().multiply(local));
    }
  }
  bannerSpots.forEach((list, i) => {
    const im = new THREE.InstancedMesh(bannerG, bannerMats[i], list.length);
    list.forEach((mx, k) => im.setMatrixAt(k, mx));
    im.computeBoundingSphere();
    g.add(own(im));
  });

  // whimsical roadside buildings and billboards
  const boards = [0, 1, 2].map((i) => own(new THREE.MeshBasicMaterial({ map: own(billboardTexture(i)) })));
  const boardG = own(new THREE.PlaneGeometry(7, 3.5));
  for (let z = -10, i = 0; z > track.finishZ; z -= 38, i++) {
    const s = track.segmentAt(z);
    if (!s || s.bridge) continue;
    const sd = i % 2 ? 1 : -1;
    const y = track.heightOn(s, z);
    if (i % 3 === 2) {
      const x = s.x + sd * (s.w / 2 + SHOULDER - 0.5);
      const d = at(x, y, z);
      d.rotateY(-sd * 0.9);
      for (const e of [-1, 1]) add(d, G.cyl, 0xdddddd, e * 3, 2.5, 0, 0.15, 2.5, 0.15);
      add(d, G.box, 0xffffff, 0, 5.5, 0, 3.8, 2, 0.15);
      solid.add(d, chunkOf(z));
      const b = new THREE.Mesh(boardG, boards[Math.floor(i / 3) % 3]);
      d.updateMatrixWorld();
      b.applyMatrix4(d.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, 5.5, 0.18)));
      g.add(b);
      continue;
    }
    const x = s.x + sd * (s.w / 2 + SHOULDER + 7);
    const d = at(x, y - 1, z), L = at(x, y - 1, z);
    if (path.clearance(d.position.x, d.position.z) < 14) continue;
    d.rotateY(-sd * Math.PI / 2); L.rotateY(-sd * Math.PI / 2);
    add(d, G.cyl, th.grass, 0, -0.5, 0, 7, 0.6, 7);
    add(d, G.cone, m.side, 0, -6, 0, 7, 5, 7).rotation.x = Math.PI;
    if (i % 2) {
      add(d, G.box, th.wall, 0, 3, 0, 4, 3, 3.5);
      add(d, G.dome, th.roof, 0, 5.8, 0, 5, 4.5, 4.5);
      add(d, G.ring, th.accent, 0, 6, 0, 4.8, 4.3, 4).rotation.x = Math.PI / 2;
      add(d, G.cyl, th.wall, 3, 7, -1, 1.4, 4, 1.4);
      add(d, G.cone, th.accent, 3, 12.5, -1, 1.9, 1.8, 1.9);
      add(d, G.box, th.accent, 0, 1.6, 3.55, 1, 1.6, 0.15);
      for (const e of [-1, 1]) add(L, G.smooth, windowGlow, e * 2.4, 3.6, 3.55, 0.6, 0.8, 0.15);
    } else {
      add(d, G.cyl, th.wall, 0, 4, 0, 3.2, 4, 3.2);
      add(d, G.cone, th.roof, 0, 11, 0, 4, 3.2, 4);
      add(d, G.ring, th.accent, 0, 8, 0, 3.4, 3.4, 3).rotation.x = Math.PI / 2;
      add(d, kit.star, 0xffd23f, 0, 15, 0, 1);
      add(L, G.smooth, windowGlow, 0, 5, 3.2, 0.7, 1, 0.15);
      add(d, G.box, th.accent, 0, 1.3, 3.15, 0.9, 1.3, 0.15);
    }
    solid.add(d, chunkOf(z));
    lights.add(L, chunkOf(z));
  }

  // star arches over the track
  for (let z = -120; z > track.finishZ + 60; z -= 160) {
    const s = track.segmentAt(z);
    if (!s || s.bridge || track.obstacles.some((o) => Math.abs(o.z - z) < 5)) continue;
    const d = at(s.x, track.heightOn(s, z), z);
    const hw = track.widthOn(s, z) / 2 + 1;
    for (const sd of [-1, 1]) {
      add(d, G.cyl, th.wall, sd * hw, 4, 0, 0.6, 4, 0.6);
      add(d, G.cone, th.roof, sd * hw, 9.2, 0, 1.1, 1.2, 1.1);
      add(d, G.cyl, th.accent, sd * hw, 2, 0, 0.7, 0.2, 0.7);
    }
    add(d, own(new THREE.TorusGeometry(hw, 0.45, 10, 40, Math.PI)), th.accent, 0, 8, 0, 1, 0.4, 1);
    add(d, kit.star, 0xff4d4d, 0, 8 + hw * 0.4, 0, 1.7, 1.7, 1.4);
    add(d, kit.star, 0xffd23f, 0, 8 + hw * 0.4, 0.2, 1.4, 1.4, 1.4);
    for (const w of [-1, 1]) add(d, kit.wing, 0xffc2dc, w * 1.1, 8 + hw * 0.4, -0.1, w * 1.3, 1.3, 1);
    solid.add(d, chunkOf(z));
  }

  const bakedMat = own(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toon(0xffffff).gradientMap }));
  const glowMat = own(new THREE.MeshBasicMaterial({ vertexColors: true }));
  solid.build(g, bakedMat, own, true);
  lights.build(g, glowMat, own, false);

  // chevron signs on the outside of bends
  const signC = document.createElement("canvas");
  signC.width = signC.height = 64;
  const sg2 = signC.getContext("2d")!;
  sg2.fillStyle = "#ffd23f";
  sg2.fillRect(0, 0, 64, 64);
  sg2.strokeStyle = "#2b2f6b";
  sg2.lineWidth = 10;
  sg2.lineJoin = "round";
  sg2.beginPath(); sg2.moveTo(40, 12); sg2.lineTo(20, 32); sg2.lineTo(40, 52); sg2.stroke();
  const signTex = own(new THREE.CanvasTexture(signC));
  signTex.colorSpace = THREE.SRGBColorSpace;
  const signMat = own(new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
  const signG = own(new THREE.PlaneGeometry(1.4, 1.4));
  for (let z = -30; z > track.finishZ; z -= 16) {
    const k = path.curvature(z);
    const s = track.segmentAt(z);
    if (!s || Math.abs(k) < 0.012) continue;
    const sd = k > 0 ? 1 : -1;
    const sign = new THREE.Group();
    path.place(sign, s.x + sd * (track.widthOn(s, z) / 2 + 0.6), track.heightOn(s, z), z);
    add(sign, G.cyl, 0x555a77, 0, 0.2, 0, 0.08, 0.9, 0.08);
    const board = add(sign, signG, signMat, 0, 1.7, 0);
    board.scale.x = k > 0 ? 1 : -1;
    board.rotation.y = -sd * 0.5;
    g.add(sign);
  }

  const B = path.bounds;
  const mid = B.getCenter(new THREE.Vector2());
  const size = B.getSize(new THREE.Vector2());
  const wp = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, colors: number[], place: (o: THREE.Object3D) => boolean) => {
    const im = new THREE.InstancedMesh(geo, mat, count);
    let n = 0;
    for (let i = 0; i < count; i++) {
      dummy.rotation.set(0, r() * Math.PI * 2, 0);
      dummy.scale.setScalar(1);
      if (!place(dummy)) continue;
      dummy.updateMatrix();
      im.setMatrixAt(n, dummy.matrix);
      im.setColorAt(n, color.set(colors[Math.floor(r() * colors.length)]));
      n++;
    }
    im.count = n;
    im.computeBoundingSphere();
    g.add(im);
    own(im);
    return im;
  };

  // small details on the track edges
  const edgePlace = (inset: number, spread: number) => (o: THREE.Object3D) => {
    const z = 10 - r() * (m.length + 40);
    const s = track.segmentAt(z);
    if (!s || s.bridge) return false;
    const sd = r() < 0.5 ? -1 : 1;
    const x = s.x + sd * (track.widthOn(s, z) / 2 + inset + r() * spread);
    path.toWorld(x, track.heightOn(s, z) - 0.05, z, o.position);
    return true;
  };
  const instMat = own(new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toon(0xffffff).gradientMap }));
  if (m.id === "meadow" || m.id === "forest") {
    const tuft = own(new THREE.ConeGeometry(0.08, 0.35, 4).translate(0, 0.17, 0));
    scatter(tuft, instMat, 2500, [shade(th.grass, -0.1), shade(th.grass, 0.05), shade(th.grass, -0.04, 0.1)], (o) => {
      if (!edgePlace(0.5, 1.6)(o)) return false;
      o.scale.set(1, 0.6 + r() * 0.8, 1);
      o.rotation.z = (r() - 0.5) * 0.5;
      return true;
    });
    scatter(G.low, instMat, 700, m.id === "meadow" ? [0xffffff, 0xffe066, 0xff8fab, 0xc4a1ff] : [0xff6b6b, 0xf4a261, 0xfff1dc], (o) => {
      if (!edgePlace(0.6, 1.4)(o)) return false;
      o.position.y += 0.1;
      o.scale.setScalar(0.09 + r() * 0.05);
      return true;
    });
  } else if (m.id === "snow" || m.id === "desert" || m.id === "volcano") {
    scatter(G.rock, instMat, 600, m.id === "snow" ? [0xffffff, 0xe6f0ff] : m.id === "desert" ? [0xd4a373, 0xc08a55] : [0x2b1d1a, 0x4a3a36], (o) => {
      if (!edgePlace(0.6, 0.8)(o)) return false;
      const s = 0.15 + r() * 0.25;
      o.scale.set(s * 1.3, s * 0.7, s);
      return true;
    });
  } else if (m.id === "candy") {
    scatter(G.low, instMat, 500, m.deco, (o) => {
      if (!edgePlace(0.6, 0.6)(o)) return false;
      o.scale.setScalar(0.12 + r() * 0.1);
      return true;
    });
  }

  if (m.floor !== null) {
    const ftex = own(floorTexture(m, r));
    const W = size.x + 900, H = size.y + 900;
    ftex.repeat.set(W / 24, H / 24);
    const floorMat = m.id === "volcano"
      ? own(new THREE.MeshBasicMaterial({ map: ftex }))
      : own(new THREE.MeshLambertMaterial({ map: ftex }));
    if (m.id === "volcano") animators.push((_, dt) => { ftex.offset.x += dt * 0.02; ftex.offset.y += dt * 0.01; });
    const floor = new THREE.Mesh(own(new THREE.PlaneGeometry(W, H)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(mid.x, -12, mid.y);
    floor.receiveShadow = true;
    g.add(floor);

    // rolling ground mounds
    const fc = m.floor;
    if (m.id !== "volcano") {
      scatter(G.dome, instMat, 260, [shade(fc, 0.03), shade(fc, -0.03), shade(fc, 0.06)], (o) => {
        const sd = r() < 0.5 ? -1 : 1;
        path.toWorld(sd * (24 + r() * 90), -12.2, 40 - r() * (m.length + 100), o.position);
        const s = 6 + r() * 14;
        if (path.clearance(o.position.x, o.position.z) < s + 16) return false;
        o.scale.set(s, 1.5 + r() * 3, s);
        return true;
      });
      if (m.id === "meadow" || m.id === "forest") {
        scatter(G.ball2, instMat, 900, [shade(fc, -0.08), shade(fc, 0.02), shade(fc, -0.04, 0.1)], (o) => {
          const sd = r() < 0.5 ? -1 : 1;
          path.toWorld(sd * (10 + r() * 60), -12, 30 - r() * (m.length + 80), o.position);
          if (path.clearance(o.position.x, o.position.z) < 16) return false;
          const s = 0.8 + r() * 1.6;
          o.scale.set(s, s * 0.7, s);
          return true;
        });
      }
    }

    const hillA = shade(fc, 0.05), hillB = shade(fc, -0.06);
    const hills = new Baker();
    const hd = new THREE.Group();
    for (let i = 0; i < 70; i++) {
      const sd = i % 2 ? 1 : -1;
      const sz = 20 + r() * 35;
      path.toWorld(sd * (110 + r() * 90), 0, 50 - r() * (m.length + 150), wp);
      const { x, z } = wp;
      if (path.clearance(x, z) < sz + 60) continue;
      if (m.id === "volcano") add(hd, G.cone, 0x2b1d1a, x, sz * 0.4 - 14, z, sz, sz * 0.8, sz);
      else if (m.id === "desert" && i % 3 === 0) add(hd, G.pyr, 0xd4a373, x, sz * 0.4 - 14, z, sz, sz * 1.2, sz);
      else if (m.id === "snow") {
        add(hd, G.cone, 0x9fb4d0, x, sz * 0.5 - 14, z, sz, sz, sz);
        add(hd, G.cone, 0xf8fbff, x, sz * 1.0 - 14, z, sz * 0.52, sz * 0.52, sz * 0.52);
      } else add(hd, G.smooth, i % 2 ? hillA : hillB, x, -14, z, sz, sz * 0.6, sz);
    }
    hills.add(hd, 0);
    hills.build(g, bakedMat, own, false);
  }

  const clouds: THREE.Object3D[] = [];
  if (m.id !== "night" && m.id !== "volcano") {
    const parts: THREE.BufferGeometry[] = [];
    for (const [x, y, z, s] of [[0, 0, 0, 3.5], [3.5, -0.5, 0.5, 2.8], [-3.5, -0.6, 0, 2.6], [1.5, 1.6, -0.3, 2.4], [-1.6, 1.1, 0.4, 2.2], [6, -1, 0, 1.8], [-6, -1.1, 0.2, 1.7]]) {
      parts.push(new THREE.SphereGeometry(s, 14, 10).translate(x, y, z));
    }
    const cloudG = own(mergeGeometries(parts));
    parts.forEach((p) => p.dispose());
    cloudG.scale(1, 0.75, 0.8);
    const tint = m.id === "sky" ? 0xfff1e6 : m.id === "candy" ? 0xfff4fa : 0xffffff;
    const cloudMat = own(new THREE.MeshLambertMaterial({ color: tint, emissive: new THREE.Color(m.skyBottom).multiplyScalar(0.45) }));
    for (let i = 0; i < (m.id === "sky" ? 70 : 36); i++) {
      const c = new THREE.Mesh(cloudG, cloudMat);
      const below = m.id === "sky" && i % 2 === 0;
      const side = r() < 0.5 ? -1 : 1;
      path.toWorld(side * (50 + r() * 140), below ? -25 - r() * 10 : 55 + r() * 35, 60 - r() * (m.length + 200), c.position);
      c.scale.setScalar(1 + r() * 1.6);
      c.rotation.y = r() * Math.PI;
      g.add(c);
      clouds.push(c);
    }
  }

  const dot = own(softDot());
  if (m.id === "night") {
    const n = 4000;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = (r() < 0.5 ? -1 : 1) * (80 + r() * 220);
      path.toWorld(x, (r() - 0.3) * 220, 100 - r() * (m.length + 300), wp);
      pos.set([wp.x, wp.y, wp.z], i * 3);
      color.set([0xffffff, 0xbfe9ff, 0xffd6f0, 0xfff0b0][i % 4]);
      col.set([color.r, color.g, color.b], i * 3);
    }
    const sg = own(new THREE.BufferGeometry());
    sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.add(new THREE.Points(sg, own(new THREE.PointsMaterial({ size: 1.6, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))));
    for (let i = 0; i < 24; i++) {
      const sm = own(new THREE.SpriteMaterial({ map: dot, color: m.deco[i % 3], transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      const sp = new THREE.Sprite(sm);
      path.toWorld((r() < 0.5 ? -1 : 1) * (150 + r() * 100), (r() - 0.3) * 120, -r() * m.length, sp.position);
      sp.scale.setScalar(120 + r() * 100);
      g.add(sp);
    }
  }

  let weather: THREE.Points | null = null;
  if (m.id === "snow" || m.id === "volcano" || m.id === "forest" || m.id === "meadow" || m.id === "candy") {
    const n = m.id === "meadow" || m.id === "candy" ? 160 : 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(r() - 0.5) * 60, r() * 30 - 5, (r() - 0.5) * 80], i * 3);
    const wg = own(new THREE.BufferGeometry());
    wg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const wc = { snow: 0xffffff, volcano: 0xffa040, forest: 0xfff59d, meadow: 0xfff6c8, candy: 0xffffff }[m.id];
    const additive = m.id === "volcano" || m.id === "forest";
    weather = new THREE.Points(wg, own(new THREE.PointsMaterial({
      color: wc, map: dot, size: m.id === "snow" ? 0.35 : 0.3, transparent: true, opacity: 0.9, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    })));
    weather.frustumCulled = false;
    g.add(weather);
  }

  return { clouds, weather, animators };
}
