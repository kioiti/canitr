import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { MapDef } from "./data";
import { toon } from "./character";

type Own = <T extends { dispose(): void }>(o: T) => T;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function mesh(p: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material | number, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx) {
  const o = new THREE.Mesh(g, typeof m === "number" ? toon(m) : m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  o.castShadow = true;
  p.add(o);
  return o;
}

export function starShape(outer: number, inner: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? inner : outer;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}

export function starGeo(depth = 0.3) {
  return new THREE.ExtrudeGeometry(starShape(1, 0.5), { depth, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 }).center();
}

export function faceTexture() {
  return canvasTex(128, 128, (g) => {
    g.strokeStyle = "#5a2a10";
    g.fillStyle = "#5a2a10";
    g.lineWidth = 7;
    g.lineCap = "round";
    for (const x of [44, 84]) { g.beginPath(); g.arc(x, 60, 9, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    g.beginPath(); g.arc(64, 72, 12, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke();
    g.fillStyle = "rgba(255,90,90,.6)";
    for (const x of [30, 98]) { g.beginPath(); g.ellipse(x, 74, 9, 6, 0, 0, 7); g.fill(); }
  });
}

export function wingGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.3, 0.6, 0.9, 0.9, 1.4, 0.8);
  s.quadraticCurveTo(1.2, 0.5, 1.3, 0.35);
  s.quadraticCurveTo(1.0, 0.3, 1.05, 0.05);
  s.quadraticCurveTo(0.75, 0.1, 0.7, -0.15);
  s.quadraticCurveTo(0.4, 0, 0, -0.2);
  return new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
}

export class PropKit {
  star: THREE.BufferGeometry;
  wing: THREE.BufferGeometry;
  face: THREE.Material;
  faceG: THREE.BufferGeometry;
  cyl: THREE.BufferGeometry;
  ball: THREE.BufferGeometry;
  cone: THREE.BufferGeometry;
  box: THREE.BufferGeometry;
  constructor(public own: Own) {
    this.star = own(starGeo());
    this.wing = own(wingGeo());
    this.face = own(new THREE.MeshBasicMaterial({ map: own(faceTexture()), transparent: true, depthWrite: false }));
    this.faceG = own(new THREE.PlaneGeometry(1, 1));
    this.cyl = own(new THREE.CylinderGeometry(1, 1, 2, 16));
    this.ball = own(new THREE.SphereGeometry(1, 16, 12));
    this.cone = own(new THREE.ConeGeometry(1, 2, 16));
    this.box = own(new RoundedBoxGeometry(2, 2, 2, 2, 0.3));
  }

  wingedStar(size: number, body = 0xffd23f, rim = 0xff4d4d, wing = 0xffb3d1) {
    const g = new THREE.Group();
    mesh(g, this.star, rim, 0, 0, 0, size * 1.15, size * 1.15, size);
    mesh(g, this.star, body, 0, 0, size * 0.12, size * 0.95, size * 0.95, size);
    const f = mesh(g, this.faceG, this.face, 0, -size * 0.02, size * 0.42, size * 0.9);
    f.castShadow = false;
    for (const sd of [-1, 1]) {
      const w = mesh(g, this.wing, wing, sd * size * 0.7, 0, -size * 0.1, sd * size * 0.9, size * 0.9, size);
      w.rotation.z = sd * 0.1;
    }
    return g;
  }
}

export function bannerTexture(bg: string, fg: string, text: string) {
  return canvasTex(512, 192, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 192);
    gr.addColorStop(0, bg); gr.addColorStop(1, fg);
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 512, 192);
    g.fillStyle = gr; g.fillRect(10, 10, 492, 172);
    g.fillStyle = "rgba(255,255,255,.18)";
    for (let i = -200; i < 600; i += 60) { g.beginPath(); g.moveTo(i, 192); g.lineTo(i + 30, 192); g.lineTo(i + 130, 0); g.lineTo(i + 100, 0); g.fill(); }
    g.fillStyle = "#fff6a8";
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 22 : 50; g.lineTo(80 + Math.cos(a) * r, 96 + Math.sin(a) * r); }
    g.fill();
    g.font = "900 64px 'Malgun Gothic', sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 10; g.strokeStyle = "#3a1d5e";
    g.strokeText(text, 300, 100);
    g.fillStyle = "#fff"; g.fillText(text, 300, 100);
  });
}

export function billboardTexture(seed: number) {
  return canvasTex(512, 256, (g) => {
    const hues = [["#ff9ad5", "#7ad7ff"], ["#ffd36e", "#ff7a7a"], ["#9dffb0", "#6aa8ff"]][seed % 3];
    const gr = g.createLinearGradient(0, 0, 512, 256);
    gr.addColorStop(0, hues[0]); gr.addColorStop(1, hues[1]);
    g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 3; i++) {
      const x = 110 + i * 145, y = 140;
      g.fillStyle = ["#ffcf9e", "#ffe0c8", "#f2c6a0"][i];
      g.beginPath(); g.arc(x, y, 55, 0, 7); g.fill();
      g.fillStyle = ["#ffb020", "#ff6fae", "#7a5cff"][(i + seed) % 3];
      g.beginPath(); g.arc(x, y - 12, 60, Math.PI, 0); g.fill();
      g.fillStyle = "#2a1a3a";
      for (const e of [-18, 18]) { g.beginPath(); g.ellipse(x + e, y + 10, 7, 11, 0, 0, 7); g.fill(); }
      g.strokeStyle = "#a33"; g.lineWidth = 4; g.beginPath(); g.arc(x, y + 28, 10, 0.2, Math.PI - 0.2); g.stroke();
    }
    g.font = "900 40px 'Malgun Gothic', sans-serif";
    g.textAlign = "center";
    g.lineWidth = 8; g.strokeStyle = "#2b2f6b";
    g.strokeText("달려라! 카니 레이스", 256, 52);
    g.fillStyle = "#fff"; g.fillText("달려라! 카니 레이스", 256, 52);
  });
}

/** Big star arch for start and finish. */
export function starGate(kit: PropKit, width: number, label: string, color: number) {
  const { own } = kit;
  const g = new THREE.Group();
  const hw = width / 2 + 1;
  const H = 9;
  for (const sd of [-1, 1]) {
    const x = sd * hw;
    mesh(g, kit.cyl, 0xe8e4f4, x, H / 2, 0, 0.8, H / 2, 0.8);
    mesh(g, kit.cyl, 0xc9c2e0, x, 0.4, 0, 1.2, 0.4, 1.2);
    for (let k = 0; k < 3; k++) mesh(g, kit.cyl, k % 2 ? 0xffd23f : color, x, 2 + k * 2.6, 0, 0.95, 0.25, 0.95);
    mesh(g, kit.cyl, 0xd8d2ec, x, H + 0.6, 0, 1.3, 0.7, 1.3);
    mesh(g, kit.cone, 0x9b4dff, x, H + 2.6, 0, 1.6, 1.4, 1.6);
    mesh(g, kit.star, 0xffd23f, x, H + 4.5, 0, 0.7);
    for (let k = 0; k < 6; k++) mesh(g, kit.ball, 0x4caf50, x + Math.cos(k * 1.4) * 0.85, 1 + k * 1.3, Math.sin(k * 1.4) * 0.85, 0.3, 0.2, 0.3);
  }
  const beam = mesh(g, kit.box, 0xffa53a, 0, H - 0.4, 0, hw, 0.55, 0.4);
  beam.castShadow = true;
  const chev = own(canvasTex(256, 64, (c) => {
    c.fillStyle = "#ffb03a"; c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#ffe066";
    for (let x = 0; x < 256; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 24, 0); c.lineTo(x + 48, 32); c.lineTo(x + 24, 64); c.lineTo(x, 64); c.lineTo(x + 24, 32); c.fill(); }
  }));
  chev.wrapS = THREE.RepeatWrapping; chev.repeat.x = 4;
  mesh(g, own(new THREE.PlaneGeometry(hw * 2, 0.9)), own(new THREE.MeshBasicMaterial({ map: chev })), 0, H - 0.4, 0.42).castShadow = false;
  const star = kit.wingedStar(2.4, 0xffd23f, color);
  star.position.set(0, H + 0.6, 0.8);
  g.add(star);
  const lt = own(canvasTex(512, 128, (c) => {
    c.font = "italic 900 96px Arial Black, Arial, sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.lineWidth = 16; c.strokeStyle = "#2b2f6b"; c.strokeText(label, 256, 68);
    c.fillStyle = "#fff"; c.fillText(label, 256, 68);
  }));
  mesh(g, own(new THREE.PlaneGeometry(6, 1.5)), own(new THREE.MeshBasicMaterial({ map: lt, transparent: true, side: THREE.DoubleSide })), 0, H - 2.6, 0.6).castShadow = false;
  return g;
}

/** Cargo plane with a hollow cabin. Origin is the cabin floor centre; nose points to -Z. */
export function buildPlane(own: Own) {
  const g = new THREE.Group();
  const ball = own(new THREE.SphereGeometry(1, 28, 18));
  const box = own(new RoundedBoxGeometry(2, 2, 2, 2, 0.3));
  const slab = own(new THREE.BoxGeometry(2, 2, 2));
  const cyl = own(new THREE.CylinderGeometry(1, 1, 2, 20));
  const cone = own(new THREE.ConeGeometry(1, 2, 20));
  const W = 5, H = 5, L = 8;
  const hull = 0xffffff, trim = 0xff6b6b, inner = 0xdfe6f3, frame = 0x8a96b8;

  // cabin shell
  const roof = own(new THREE.CylinderGeometry(1, 1, 2, 32, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2));
  const shellMat = own(new THREE.MeshToonMaterial({ color: hull, side: THREE.DoubleSide }));
  const r = mesh(g, roof, shellMat, 0, H - 1.2, 0, W + 0.3, 2.2, L);
  r.castShadow = false;
  for (const sd of [-1, 1]) {
    mesh(g, slab, hull, sd * (W + 0.15), 1.9, 0, 0.15, 1.9, L).castShadow = false;
    mesh(g, slab, inner, sd * (W - 0.02), 1.9, 0, 0.03, 1.9, L).castShadow = false;
    mesh(g, slab, trim, sd * (W + 0.32), 0.5, 0, 0.04, 0.35, L);
    mesh(g, slab, trim, sd * (W - 0.06), 0.6, 0, 0.03, 0.12, L);
    for (let i = 0; i < 6; i++) {
      const z = -6 + i * 2.4;
      mesh(g, cyl, 0x7ad7ff, sd * W, 2.4, z, 0.55, 0.22, 0.55).rotation.z = Math.PI / 2;
      mesh(g, slab, frame, sd * (W - 0.1), 1.9, z + 1.2, 0.08, 1.9, 0.1);
    }
    // side walkway
    mesh(g, slab, frame, sd * (W - 0.5), -0.12, 0, 0.5, 0.12, L);
  }
  for (let i = 0; i < 6; i++) {
    mesh(g, slab, 0xfff6c8, 0, H + 0.9, -6 + i * 2.4, 0.6, 0.05, 0.5).castShadow = false;
  }
  // bulkheads
  const cap = own(new THREE.CylinderGeometry(1, 1, 2, 32, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2));
  for (const z of [-L, L]) {
    mesh(g, slab, inner, 0, 1.9, z, W + 0.3, 1.9, 0.15).castShadow = false;
    mesh(g, cap, inner, 0, H - 1.2, z, W + 0.3, 2.2, 0.15).castShadow = false;
  }
  mesh(g, slab, frame, 0, 1.6, -L + 0.2, 1.1, 1.6, 0.08);
  mesh(g, slab, frame, 0, -0.12, -L + 1, W, 0.12, 1);
  mesh(g, slab, frame, 0, -0.12, L - 1, W, 0.12, 1);

  // trap doors
  const doors: THREE.Object3D[] = [];
  const dw = W - 1;
  for (const sd of [-1, 1]) {
    const d = new THREE.Group();
    d.position.set(sd * dw, -0.1, 0);
    d.userData.side = sd;
    mesh(d, slab, 0x6b7899, -sd * dw / 2, 0, 0, dw / 2, 0.1, L - 2);
    for (let i = 0; i < 6; i++) mesh(d, slab, 0xffd23f, -sd * 0.25, 0.11, -5 + i * 2, 0.12, 0.02, 0.6);
    mesh(d, slab, 0xffd23f, -sd * (dw - 0.15), 0.11, 0, 0.08, 0.02, L - 2);
    g.add(d);
    doors.push(d);
  }

  // nose and tail
  const dome = own(new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2));
  mesh(g, dome, hull, 0, 2.4, -L, W + 0.3, 3, 5);
  mesh(g, ball, 0x7ad7ff, 0, 4, -L - 2.6, 2.4, 1.2, 1.8);
  mesh(g, cone, 0x3b82f6, 0, 2.4, -L - 5, 1.1, 1, 1.1).rotation.x = -Math.PI / 2;
  mesh(g, dome, hull, 0, 2.8, L, W + 0.3, 2.8, 6).rotation.y = Math.PI;
  mesh(g, box, 0xffd23f, 0, 3.4, L + 4.5, 7, 0.3, 1.6);
  mesh(g, box, trim, 0, 6.5, L + 4, 0.35, 2.6, 1.8);

  // wings
  for (const sd of [-1, 1]) mesh(g, box, 0xffd23f, sd * 12.2, 3.6, -1, 7, 0.35, 2.8);
  const props: THREE.Object3D[] = [];
  for (const x of [-10, 10]) {
    mesh(g, cyl, 0x3b82f6, x, 2.6, -2, 1, 2, 1).rotation.x = Math.PI / 2;
    const p = new THREE.Group();
    p.position.set(x, 2.6, -4.2);
    mesh(p, box, 0x333344, 0, 0, 0, 2.6, 0.2, 0.08);
    mesh(p, box, 0x333344, 0, 0, 0, 0.2, 2.6, 0.08);
    g.add(p);
    props.push(p);
  }
  return { group: g, props, doors };
}

export function themeColors(m: MapDef) {
  const t: Record<MapDef["id"], { road: number; curb: number; grass: number; wall: number; roof: number; accent: number }> = {
    meadow: { road: 0x1f8a7a, curb: 0xd9d4c7, grass: 0x6cc04a, wall: 0xf4efe6, roof: 0x5b4bd6, accent: 0xffc23a },
    candy: { road: 0xd9548f, curb: 0xffffff, grass: 0xffb3d1, wall: 0xfff0f6, roof: 0x7bdff2, accent: 0xffe066 },
    forest: { road: 0x4f7f52, curb: 0xc9b48a, grass: 0x3f8f5a, wall: 0xf3e2c0, roof: 0xe63946, accent: 0xf4a261 },
    snow: { road: 0x4a8fd0, curb: 0xffffff, grass: 0xeef6ff, wall: 0xffffff, roof: 0x3b6fd6, accent: 0xe63946 },
    desert: { road: 0xc9773a, curb: 0xf5e1b8, grass: 0xe9c27f, wall: 0xf2d6a2, roof: 0x2a9d8f, accent: 0xffd23f },
    sky: { road: 0x6a5acd, curb: 0xffffff, grass: 0x9be37a, wall: 0xffffff, roof: 0xffc23a, accent: 0xff8fab },
    volcano: { road: 0x4a3a3a, curb: 0x2b1d1a, grass: 0x3b2f2f, wall: 0x5c4a45, roof: 0xff6b00, accent: 0xffc300 },
    night: { road: 0x2e2a7a, curb: 0x7ef0ff, grass: 0x3b2f8a, wall: 0x8b7cf0, roof: 0xff8fab, accent: 0x7ef0ff },
  };
  return t[m.id];
}
