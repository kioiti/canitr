import * as THREE from "three";
import type { MapDef } from "./data";
import { toon } from "./character";
import { buildDecor } from "./decor";
import { Path } from "./path";
import { curbTexture, groundTexture, plankTexture, roadTexture, sideTexture } from "./textures";
import { PropKit, starGate, themeColors } from "./props";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface Segment {
  z0: number; // start (larger z)
  z1: number; // end (smaller z)
  x: number;
  w: number;
  w0: number; // width at the start, tapering into w
  y0: number;
  y1: number;
  bump: number;
  bridge: boolean;
  tag: SegTag;
}

type SegTag = "start" | "road" | "launch" | "landing" | "edge" | "stone" | "boost" | "slalom" | "end";

const TAPER = 10;
export const SHOULDER = 4;

export type ObstacleKind = "hurdle" | "block" | "spinner" | "dash" | "super" | "hammer" | "wall" | "boulder" | "flame" | "ice" | "xpad" | "zap" | "mud";

export interface Coin {
  pos: THREE.Vector3;
  mesh: THREE.Mesh;
  taken: boolean;
}

export interface Obstacle {
  kind: ObstacleKind;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  mesh: THREE.Object3D;
  phase: number;
  range: number;
  speed: number;
  cx: number;
  cz: number;
  angle: number;
  active: boolean;
  target?: THREE.Vector3;
}

const POOLS: Record<MapDef["id"], ObstacleKind[]> = {
  meadow: ["hurdle", "hurdle", "block", "dash", "dash", "hammer", "xpad"],
  candy: ["hurdle", "block", "block", "dash", "hammer", "spinner", "xpad", "mud"],
  forest: ["hurdle", "spinner", "spinner", "hammer", "dash", "block", "mud", "xpad"],
  snow: ["hurdle", "ice", "ice", "boulder", "block", "dash", "hammer", "zap"],
  desert: ["hurdle", "boulder", "boulder", "spinner", "dash", "wall", "mud", "xpad"],
  sky: ["hurdle", "block", "spinner", "dash", "dash", "hammer", "zap"],
  volcano: ["hurdle", "flame", "flame", "flame", "boulder", "spinner", "dash", "hammer", "zap", "xpad"],
  night: ["hurdle", "block", "spinner", "flame", "dash", "hammer", "boulder", "zap", "zap"],
};

/** Point on a super-jump arc; k in [0,1]. */
export function superArc(from: THREE.Vector3, to: THREE.Vector3, height: number, k: number, out: THREE.Vector3) {
  out.lerpVectors(from, to, k);
  out.y += 4 * height * k * (1 - k);
  return out;
}

export function rng(seed: number) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function stripeTexture(a: string, b: string) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = a;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = b;
  for (let i = -128; i < 256; i += 64) {
    g.beginPath();
    g.moveTo(i, 0); g.lineTo(i + 32, 0); g.lineTo(i + 160, 128); g.lineTo(i + 128, 128);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function arrowTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffb703";
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = "#fff6c2";
  g.lineWidth = 16;
  g.lineCap = "round";
  for (let y = 40; y < 300; y += 64) {
    g.beginPath();
    g.moveTo(24, y + 30); g.lineTo(64, y); g.lineTo(104, y + 30);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

function superTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#ff4fa3");
  gr.addColorStop(1, "#7b3cff");
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = "#fff6c2";
  g.lineWidth = 18;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const x of [96, 256, 416]) for (const y of [30, 90]) {
    g.beginPath();
    g.moveTo(x - 50, y + 40); g.lineTo(x, y); g.lineTo(x + 50, y + 40);
    g.stroke();
  }
  g.fillStyle = "#fff";
  g.font = "italic 900 56px Arial Black, Arial, sans-serif";
  g.textAlign = "center";
  g.fillText("SUPER JUMP", 256, 215);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function checkerTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
    g.fillStyle = (i + j) % 2 ? "#222" : "#fff";
    g.fillRect(i * 16, j * 16, 16, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + Math.sin(v.x * 4 + v.y * 3) * 0.08 + Math.sin(v.z * 5 + v.x * 2) * 0.06;
    v.multiplyScalar(n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export class Track {
  group = new THREE.Group();
  segments: Segment[] = [];
  obstacles: Obstacle[] = [];
  coins: Coin[] = [];
  private weather: THREE.Points | null = null;
  checkpoints: number[] = [];
  finishZ: number;
  startGate!: THREE.Group;
  private arrowTex = arrowTexture();
  private disposables: { dispose(): void }[] = [];
  private clouds: THREE.Object3D[] = [];
  private animators: ((t: number, dt: number) => void)[] = [];
  path: Path;
  kit!: PropKit;

  constructor(public map: MapDef) {
    this.disposables.push(this.arrowTex);
    this.path = new Path(map, rng(map.seed + 7));
    this.generate();
    this.finishZ = -map.length;
    this.build();
  }

  private generate() {
    const r = rng(this.map.seed);
    const d = this.map.difficulty;
    let z = 20;
    let x = 0;
    let y = 0;
    const push = (len: number, w: number, dy = 0, bump = 0, bridge = false, tag: SegTag = "road") => {
      const prev = this.segments[this.segments.length - 1];
      const joined = prev && prev.z1 === z && prev.y1 === y;
      const s: Segment = { z0: z, z1: z - len, x, w, w0: joined ? prev.w : w, y0: y, y1: y + dy, bump, bridge, tag };
      this.segments.push(s);
      z -= len;
      y += dy;
      return s;
    };
    const clampY = (v: number) => THREE.MathUtils.clamp(v, -2, 18);
    const clampX = (v: number) => THREE.MathUtils.clamp(v, -4, 4);

    const superJump = () => {
      const from = push(26, 14, 0, 0, false, "launch");
      const gap = 34 + r() * 10;
      z -= gap;
      y = clampY(y + (y > 8 ? -6 : 6) + (r() - 0.5) * 3);
      x = clampX(x + (r() - 0.5) * 4);
      const to = push(34, 16, 0, 0, false, "landing");
      const pz = from.z1 + 4;
      const o = this.addObstacle("super", from.x, from.y1, pz, from.w - 2, 0);
      o.target = new THREE.Vector3(to.x, to.y0, to.z0 - 10);
      o.range = 10 + Math.max(0, to.y0 - from.y1) * 0.6;
    };
    const cliff = () => {
      push(30, 14, clampY(y + 8) - y, 0, false, "road");
      push(14, 14, 0, 0, false, "edge");
      y = clampY(y - 8);
      push(36, 16, 0, 0, false, "landing");
    };
    const stones = () => {
      const n = 2 + d;
      for (let k = 0; k < n; k++) {
        z -= 4 + r() * 1.2;
        x = clampX(x + (k % 2 ? 2 : -2));
        y = clampY(y + (r() - 0.5) * 1.2);
        push(13, 11 - d * 0.5, 0, 0, false, "stone");
      }
      z -= 4.5;
      push(28, 14, 0, 0, false, "landing");
    };
    const coaster = () => {
      push(34, 13, clampY(y + 7) - y);
      push(40, 13, clampY(y - 9) - y, 0, false, "boost");
      push(30, 13, 0, 3);
    };
    const slalom = () => push(60, 15, 0, 0, false, "slalom");
    const bridge = () => push(32 + r() * 12, 8 - d * 0.5, 0, 1.5 + r() * 1.5, true);
    const boostRun = () => push(50, 16, 0, 0, false, "boost");

    const plan: (() => void)[] = [superJump, slalom, cliff, stones, coaster, bridge, boostRun, superJump, cliff, stones, slalom, coaster, superJump];
    // rotate the middle so each map has its own order
    const off = this.map.chapter % 5;
    const mid = plan.slice(1);
    const order = [superJump, ...mid.slice(off), ...mid.slice(0, off)];

    push(70, 16, 0, 0, false, "start");
    let i = 0;
    while (z > -this.map.length + 160) {
      const w = Math.max(10, 14 - Math.floor(r() * (2 + d * 2)));
      const dy = r() < 0.6 ? (r() - 0.45) * 7 : 0;
      const bump = dy === 0 ? (r() < 0.7 ? 1 : -1) * (1.2 + r() * 2) : 0;
      if (i % 2 === 1) {
        z -= 4 + r() * (1 + d * 0.7);
        y = clampY(y + (r() - 0.5) * 1.6);
        x = clampX(x + (r() - 0.5) * 4);
        push(30 + r() * 15, w);
      } else {
        push(36 + r() * 20, w, clampY(y + dy) - y, y + bump < -6 ? Math.abs(bump) : bump);
      }
      order[i % order.length]();
      i++;
    }
    while (z > -this.map.length + 60) push(Math.min(50, z - (-this.map.length + 50)), 14);
    push(z - (-this.map.length - 40), 16, 0, 0, false, "end");

    // obstacles
    const pool = POOLS[this.map.id];
    for (let si = 1; si < this.segments.length - 1; si++) {
      const s = this.segments[si];
      const len = s.z0 - s.z1;
      if (s.tag !== "stone" && len >= 14) this.checkpoints.push(s.z0 - 3);
      const at = (oz: number) => this.heightOn(s, oz);
      if (s.tag === "stone" || s.tag === "edge") continue;
      if (s.tag === "launch") {
        this.addObstacle("dash", s.x, at(s.z0 - 8), s.z0 - 8, 6, 0);
        continue;
      }
      if (s.tag === "boost") {
        for (let oz = s.z0 - 8, k = 0; oz > s.z1 + 6; oz -= 14, k++) {
          this.addObstacle("dash", s.x + (k % 2 ? 3 : -3), at(oz), oz, 3.5, 0);
        }
        continue;
      }
      if (s.tag === "slalom") {
        for (let oz = s.z0 - 12, k = 0; oz > s.z1 + 8; oz -= 13, k++) {
          const sd = k % 2 ? 1 : -1;
          this.addObstacle("wall", s.x + sd * s.w * 0.22, at(oz), oz, s.w * 0.56, 2.2);
        }
        continue;
      }
      let oz = s.z0 - (s.tag === "landing" ? 22 : 12);
      while (oz > s.z1 + 10) {
        const oy = at(oz);
        let kind = pool[Math.floor(r() * pool.length)];
        if (s.bridge && kind !== "hurdle" && kind !== "dash" && kind !== "ice") kind = r() < 0.5 ? "hurdle" : "dash";
        const lane = s.x + (r() - 0.5) * (s.w - 4);
        switch (kind) {
          case "hurdle": this.addObstacle(kind, s.x, oy, oz, s.w, 0.9); break;
          case "block": this.addObstacle(kind, s.x, oy, oz, 2.4, 2.2, s.w / 2 - 1.4, 1 + r() * 0.8 * d); break;
          case "spinner": this.addObstacle(kind, s.x, oy, oz, Math.min(s.w, 10), 0.8, 0, 1.6 + r()); break;
          case "dash": this.addObstacle(kind, lane, oy, oz, 3, 0); break;
          case "hammer": this.addObstacle(kind, s.x, oy, oz, 2.2, 2.4, s.w / 2 - 1.2, 1.4 + r() * 0.6 + d * 0.15); break;
          case "wall": this.addObstacle(kind, s.x + (r() < 0.5 ? -1 : 1) * s.w * 0.22, oy, oz, s.w * 0.56, 2.2); break;
          case "boulder": this.addObstacle(kind, lane, oy, oz, 2, 2, 6, 0.5 + r() * 0.3); break;
          case "flame": this.addObstacle(kind, lane, oy, oz, 2.4, 3, 0, 1); break;
          case "ice": this.addObstacle(kind, s.x, oy, oz, s.w, 0); break;
          case "xpad":
            for (let k = 0; k < 2; k++) {
              const px = s.x + (k ? 1 : -1) * (1.5 + r() * (s.w / 2 - 3)), pz = oz - k * 3;
              this.addObstacle(kind, px, at(pz), pz, 2.2, 0);
            }
            break;
          case "zap": this.addObstacle(kind, s.x, oy, oz, s.w * 0.45, 1.6, s.w * 0.25, 1.2 + r() * 0.6 + d * 0.2); break;
          case "mud": this.addObstacle(kind, s.x + (r() - 0.5) * 2, oy, oz, s.w * 0.6, 0); break;
        }
        oz -= 16 + r() * 10 - d * 2;
        if (len < 30) break;
      }
    }
    this.checkpoints.unshift(0);
  }

  private addObstacle(kind: ObstacleKind, x: number, y: number, z: number, w: number, h: number, range = 0, speed = 0) {
    const o: Obstacle = { kind, x, y, z, w, h, mesh: new THREE.Group(), phase: Math.abs(z) * 0.37, range, speed, cx: x, cz: z, angle: 0, active: true };
    this.obstacles.push(o);
    return o;
  }

  heightOn(s: Segment, z: number) {
    const k = THREE.MathUtils.clamp((s.z0 - z) / (s.z0 - s.z1), 0, 1);
    const e = k * k * (3 - 2 * k);
    const b = s.bump ? Math.sin(k * Math.PI) ** 2 * s.bump : 0;
    return s.y0 + (s.y1 - s.y0) * e + b;
  }

  widthOn(s: Segment, z: number) {
    if (s.w0 === s.w) return s.w;
    const k = THREE.MathUtils.clamp((s.z0 - z) / TAPER, 0, 1);
    return s.w0 + (s.w - s.w0) * k * k * (3 - 2 * k);
  }

  slopeOn(s: Segment, z: number) {
    return Math.atan2(this.heightOn(s, z - 1) - this.heightOn(s, z + 1), 2);
  }

  segmentAt(z: number): Segment | null {
    for (const s of this.segments) if (z <= s.z0 && z >= s.z1) return s;
    return null;
  }

  groundAt(x: number, z: number): number | null {
    const s = this.segmentAt(z);
    if (!s || Math.abs(x - s.x) > this.widthOn(s, z) / 2) return null;
    return this.heightOn(s, z);
  }

  nextSegment(z: number): Segment {
    for (const s of this.segments) if (s.z1 < z) return s;
    return this.segments[this.segments.length - 1];
  }

  checkpointBefore(z: number) {
    let best = 0;
    for (const c of this.checkpoints) if (c >= z) best = c;
    return best;
  }

  private own<T extends { dispose(): void }>(o: T) {
    this.disposables.push(o);
    return o;
  }

  private samples(s: Segment) {
    const len = s.z0 - s.z1;
    const n = Math.max(2, Math.ceil(len / 1.5));
    return Array.from({ length: n + 1 }, (_, i) => s.z0 - (len * i) / n);
  }

  /** Sweeps a cross-section (left to right, in lateral/height offsets) along a segment. */
  private strip(s: Segment, section: (w: number) => [number, number][], tile: number, z0 = s.z0, z1 = s.z1, cx = s.x) {
    const len = z0 - z1;
    const n = Math.max(2, Math.ceil(len / 1.5));
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const v = new THREE.Vector3();
    let cols = 0;
    for (let i = 0; i <= n; i++) {
      const z = z0 - (len * i) / n;
      const sec = section(this.widthOn(s, z));
      cols = sec.length;
      const y = this.heightOn(s, z);
      sec.forEach(([ox, oy], c) => {
        this.path.toWorld(cx + ox, y + oy, z, v);
        pos.push(v.x, v.y, v.z);
        uv.push(c / (cols - 1), (z0 - z) / tile);
      });
    }
    for (let i = 0; i < n; i++) for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private shell(s: Segment, depth: number, capA: boolean, capB: boolean) {
    const pos: number[] = [], uv: number[] = [];
    const v = new THREE.Vector3();
    const P = (x: number, y: number, z: number) => this.path.toWorld(s.x + x, y, z, v).toArray();
    const quad = (a: number[], b: number[], c: number[], d: number[], u0 = 0, u1 = 1) => {
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    };
    const zs = this.samples(s);
    const ring = (z: number) => {
      const h = this.widthOn(s, z) / 2, y = this.heightOn(s, z);
      return { lt: P(-h, y, z), rt: P(h, y, z), lb: P(-h, y - depth, z), rb: P(h, y - depth, z) };
    };
    let A = ring(zs[0]);
    const tile = 6;
    if (capA) quad(A.lb, A.rb, A.rt, A.lt, 0, s.w0 / tile);
    for (let i = 1; i < zs.length; i++) {
      const B = ring(zs[i]);
      const u0 = -zs[i - 1] / tile, u1 = -zs[i] / tile;
      quad(A.rb, B.rb, B.rt, A.rt, u0, u1);
      quad(B.lb, A.lb, A.lt, B.lt, u1, u0);
      quad(A.lb, B.lb, B.rb, A.rb);
      A = B;
    }
    if (capB) quad(A.rb, A.lb, A.lt, A.rt, 0, s.w / tile);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }

  private build() {
    const m = this.map;
    const r = rng(m.seed + 100);
    const th = themeColors(m);
    const gtex = this.own(roadTexture(th.road, rng(m.seed)));
    const sideMat = toon(m.side);
    const wallMat = this.own(new THREE.MeshLambertMaterial({ map: this.own(sideTexture(m, rng(m.seed + 1))) }));
    const edgeMat = m.id === "night" || m.id === "volcano"
      ? this.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(m.edge).multiplyScalar(1.3) }))
      : this.own(new THREE.MeshLambertMaterial({ map: this.own(curbTexture(th.curb)) }));
    const topMat = this.own(new THREE.MeshLambertMaterial({ map: gtex }));
    if (m.id === "volcano" || m.id === "night") { topMat.emissive.set(0xffffff); topMat.emissiveMap = gtex; topMat.emissiveIntensity = m.id === "night" ? 0.45 : 0.3; }
    const shoulderMat = this.own(new THREE.MeshLambertMaterial({ color: th.grass, map: this.own(groundTexture({ ...m, id: "snow", ground: 0xffffff }, rng(m.seed + 3))) }));
    const plankMat = this.own(new THREE.MeshLambertMaterial({ map: this.own(plankTexture(m, rng(m.seed + 2))) }));
    const postG = this.own(new THREE.CylinderGeometry(0.12, 0.14, 1.2, 8));
    const underG = this.own(new THREE.ConeGeometry(1, 1, 7).rotateX(Math.PI));

    this.segments.forEach((s, si) => {
      const len = s.z0 - s.z1;
      const depth = s.bridge ? 0.8 : s.tag === "edge" || s.tag === "launch" ? 12 : 3;
      const prev = this.segments[si - 1], next = this.segments[si + 1];
      const capA = !prev || prev.z1 !== s.z0 || prev.bridge !== s.bridge || prev.y1 !== s.y0;
      const capB = !next || next.z0 !== s.z1 || next.bridge !== s.bridge || next.y0 !== s.y1;
      const top = new THREE.Mesh(this.own(this.strip(s, (w) => [[-w / 2, 0], [w / 2, 0]], s.bridge ? 4 : s.w * 2)), s.bridge ? plankMat : topMat);
      top.receiveShadow = true;
      const body = new THREE.Mesh(this.own(this.shell(s, depth, capA, capB)), s.bridge ? sideMat : wallMat);
      body.receiveShadow = true;
      this.group.add(top, body);
      for (const sd of [-1, 1]) {
        const e = new THREE.Mesh(this.own(this.strip(s, (w) => {
          const o = sd * w / 2, i = sd * (w / 2 - 0.4);
          const pts: [number, number][] = [[i, 0], [sd * (w / 2 - 0.32), 0.2], [sd * (w / 2 - 0.2), 0.26], [sd * (w / 2 - 0.08), 0.2], [o, 0]];
          return sd > 0 ? pts : pts.reverse();
        }, 4)), edgeMat);
        this.group.add(e);
        if (!s.bridge) {
          const sh = new THREE.Mesh(this.own(this.strip(s, (w) => {
            const pts: [number, number][] = [[w / 2, -0.05], [w / 2 + SHOULDER, -0.05], [w / 2 + SHOULDER + 0.6, -0.6], [w / 2 + SHOULDER + 0.6, -3]].map(([x, y]) => [sd * x, y]);
            return sd > 0 ? pts : pts.reverse();
          }, 8)), shoulderMat);
          sh.receiveShadow = true;
          this.group.add(sh);
        }
      }
      if (s.bridge) {
        for (const sd of [-1, 1]) {
          const rail = new THREE.Mesh(this.own(this.strip(s, (w) => {
            const o = sd * (w / 2 - 0.05), i = sd * (w / 2 - 0.25);
            const pts: [number, number][] = [[i, 1.05], [i, 1.2], [o, 1.2], [o, 1.05]];
            return sd > 0 ? pts : pts.reverse();
          }, 4)), sideMat);
          this.group.add(rail);
          for (let z = s.z0 - 1; z > s.z1; z -= 4) {
            const p = new THREE.Mesh(postG, sideMat);
            this.path.place(p, s.x + sd * (this.widthOn(s, z) / 2 - 0.15), this.heightOn(s, z) + 0.6, z);
            this.group.add(p);
          }
        }
      }
      if (m.floor === null && !s.bridge) {
        for (let z = s.z0 - 8; z > s.z1 + 4; z -= 14) {
          const u = new THREE.Mesh(underG, sideMat);
          const rad = s.w * 0.5;
          u.scale.set(rad, 10, Math.min(rad, len / 2));
          this.path.place(u, s.x, this.heightOn(s, z) - 7.5, z);
          this.group.add(u);
        }
      }
    });

    // obstacles
    const stripe = this.own(stripeTexture("#ff4d4d", "#ffffff"));
    stripe.repeat.set(4, 0.5);
    const stripeMat = this.own(new THREE.MeshLambertMaterial({ map: stripe }));
    const dashMat = this.own(new THREE.MeshBasicMaterial({ map: this.arrowTex }));
    const blockTex = this.own(stripeTexture("#6c5ce7", "#a29bfe"));
    const blockMat = this.own(new THREE.MeshLambertMaterial({ map: blockTex }));
    const hPost = this.own(new THREE.CylinderGeometry(0.1, 0.12, 0.9, 10));
    const hFoot = this.own(new RoundedBoxGeometry(0.3, 0.1, 0.8, 2, 0.04));
    const hKnob = this.own(new THREE.SphereGeometry(0.14, 12, 8));
    const iceMat = this.own(new THREE.MeshPhongMaterial({ color: 0x9fdcff, shininess: 120, transparent: true, opacity: 0.85 }));

    const superMat = this.own(new THREE.MeshBasicMaterial({ map: this.own(superTexture()) }));
    const glowMat = this.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7ef0ff).multiplyScalar(1.6) }));
    const ringG = this.own(new THREE.TorusGeometry(3.2, 0.18, 8, 40));
    const ringMat = this.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd23f).multiplyScalar(1.4), transparent: true, opacity: 0.8 }));
    const wallTex = this.own(stripeTexture("#ff7a59", "#ffd166"));
    wallTex.repeat.set(3, 1);
    const wallObsMat = this.own(new THREE.MeshLambertMaterial({ map: wallTex }));
    const mudMat = this.own(new THREE.MeshPhongMaterial({ color: m.id === "candy" ? 0x6b3a1e : m.id === "desert" ? 0xb08850 : 0x5a4630, shininess: 60 }));

    for (const o of this.obstacles) {
      const grp = o.mesh;
      this.path.place(grp, o.x, o.y, o.z);
      this.group.add(grp);
      const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const mesh = new THREE.Mesh(this.own(g), mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        grp.add(mesh);
        return mesh;
      };
      const s = this.segmentAt(o.z)!;
      if (o.kind === "flame") {
        grp.rotation.order = "YXZ";
        grp.rotation.x = this.slopeOn(s, o.z);
      }
      switch (o.kind) {
        case "hurdle":
          add(new RoundedBoxGeometry(o.w, 0.5, 0.34, 2, 0.1), stripeMat, 0, 0.65, 0);
          for (let px = -o.w / 2 + 0.3; px <= o.w / 2; px += o.w / 4 - 0.15) {
            const p = new THREE.Mesh(hPost, toon(0x3b3f5c));
            p.position.set(px, 0.45, 0);
            p.castShadow = true;
            const f = new THREE.Mesh(hFoot, toon(0x3b3f5c));
            f.position.set(px, 0.05, 0);
            const k = new THREE.Mesh(hKnob, toon(0xffd23f));
            k.position.set(px, 0.98, 0);
            grp.add(p, f, k);
          }
          break;
        case "block":
          add(new RoundedBoxGeometry(o.w, o.h, 1.6, 3, 0.3), blockMat, 0, o.h / 2, 0);
          for (const sd of [-1, 1]) {
            add(new THREE.SphereGeometry(0.28, 14, 10), toon(0xffffff), sd * 0.5, 1.4, 0.75);
            add(new THREE.SphereGeometry(0.14, 10, 8), toon(0x111111), sd * 0.45, 1.38, 1.0);
            add(new THREE.SphereGeometry(0.05, 6, 4), toon(0xffffff), sd * 0.45 + 0.05, 1.45, 1.13);
            add(new THREE.BoxGeometry(0.45, 0.1, 0.1), toon(0x2b1d5e), sd * 0.5, 1.8, 0.85).rotation.z = sd * 0.35;
            add(new THREE.SphereGeometry(0.3, 10, 8), toon(0x2b1d5e), sd * 0.6, 0.1, 0.2);
          }
          add(new THREE.TorusGeometry(0.25, 0.06, 6, 12, Math.PI), toon(0x2b1d5e), 0, 0.7, 0.82);
          break;
        case "spinner": {
          add(new THREE.CylinderGeometry(0.4, 0.6, 1.2, 16), toon(0x333344), 0, 0.6, 0);
          const bar = new THREE.Group();
          bar.position.y = 0.6;
          grp.add(bar);
          const b = new THREE.Mesh(this.own(new THREE.CapsuleGeometry(0.24, o.w - 0.5, 6, 12).rotateZ(Math.PI / 2)), stripeMat);
          b.castShadow = true;
          bar.add(b);
          for (const sd of [-1, 1]) {
            const k = new THREE.Mesh(hKnob, toon(0xffd23f));
            k.scale.setScalar(2.2);
            k.position.x = sd * (o.w / 2 - 0.2);
            bar.add(k);
          }
          add(new THREE.SphereGeometry(0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xffd23f), 0, 1.2, 0);
          break;
        }
        case "dash": {
          const p = new THREE.Mesh(this.own(this.strip(s, () => [[-o.w / 2, 0.05], [o.w / 2, 0.05]], 5, o.z + 2.5, o.z - 2.5, o.x)), dashMat);
          this.group.add(p);
          break;
        }
        case "super": {
          add(new RoundedBoxGeometry(o.w + 0.6, 0.3, 5.6, 2, 0.12), toon(0x2f3a8f), 0, 0.1, 0);
          const pad = add(new THREE.PlaneGeometry(o.w, 5).rotateX(-Math.PI / 2), superMat, 0, 0.27, 0);
          pad.castShadow = false;
          for (const sd of [-1, 1]) {
            add(new THREE.CylinderGeometry(0.25, 0.35, 3, 12), toon(0xffd23f), sd * (o.w / 2 + 0.5), 1.5, 0);
            add(new THREE.SphereGeometry(0.45, 14, 10), glowMat, sd * (o.w / 2 + 0.5), 3.2, 0);
          }
          // guide rings along the arc
          const from = new THREE.Vector3(o.x, o.y, o.z), p = new THREE.Vector3();
          for (const k of [0.3, 0.5, 0.7]) {
            superArc(from, o.target!, o.range, k, p);
            const ring = new THREE.Mesh(ringG, ringMat);
            this.path.place(ring, p.x, p.y + 1, p.z);
            this.group.add(ring);
          }
          break;
        }
        case "wall":
          add(new RoundedBoxGeometry(o.w, o.h, 1.2, 2, 0.2), wallObsMat, 0, o.h / 2, 0);
          add(new RoundedBoxGeometry(o.w + 0.2, 0.3, 1.4, 2, 0.1), toon(0xffd23f), 0, o.h, 0);
          break;
        case "hammer": {
          const span = o.range + 1.8;
          const L = o.range * 1.6, top = L + 1.2;
          for (const sd of [-1, 1]) add(new THREE.CylinderGeometry(0.3, 0.4, top, 12), toon(0x3b3f5c), sd * span, top / 2, 0);
          add(new RoundedBoxGeometry(span * 2 + 0.6, 0.6, 0.6, 2, 0.15), toon(0x3b3f5c), 0, top, 0);
          const arm = new THREE.Group();
          arm.position.y = top;
          grp.add(arm);
          const rod = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.12, 0.12, L, 8)), toon(0xc9d1e0));
          rod.position.y = -L / 2;
          const head = new THREE.Mesh(this.own(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 20).rotateZ(Math.PI / 2)), stripeMat);
          head.position.y = -L;
          head.castShadow = true;
          arm.add(rod, head);
          break;
        }
        case "boulder":
          add(rockGeometry(), toon(m.id === "snow" ? 0xffffff : m.id === "volcano" ? 0x3b2f2f : m.id === "night" ? 0x9b8cff : 0xa47148), 0, 1, 0);
          break;
        case "flame": {
          add(new THREE.CylinderGeometry(o.w / 2, o.w / 2 + 0.2, 0.2, 16), toon(0x2b2b2b), 0, 0.1, 0);
          const fire = new THREE.Group();
          grp.add(fire);
          const outer = new THREE.Mesh(this.own(new THREE.ConeGeometry(o.w / 2, o.h, 12).translate(0, o.h / 2, 0)), this.own(new THREE.MeshBasicMaterial({ color: m.id === "night" ? 0xc084fc : 0xff6a00, transparent: true, opacity: 0.85 })));
          const inner = new THREE.Mesh(this.own(new THREE.ConeGeometry(o.w / 4, o.h * 0.7, 10).translate(0, o.h * 0.35, 0)), this.own(new THREE.MeshBasicMaterial({ color: 0xffe066 })));
          fire.add(inner, outer);
          break;
        }
        case "xpad": {
          grp.rotation.order = "YXZ";
          grp.rotation.x = this.slopeOn(s, o.z);
          add(new RoundedBoxGeometry(o.w, 0.16, o.w, 2, 0.06), toon(0xe11d48), 0, 0.08, 0);
          for (const a of [0.785, -0.785]) add(new THREE.BoxGeometry(o.w * 1.05, 0.05, 0.3), toon(0xffffff), 0, 0.18, 0).rotation.y = a;
          break;
        }
        case "zap": {
          const bar = new THREE.Group();
          grp.add(bar);
          for (const sd of [-1, 1]) {
            const post = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.25, 0.35, 1.8, 12)), toon(0x334155));
            post.position.set(sd * o.w / 2, 0.9, 0);
            const orb = new THREE.Mesh(hKnob, glowMat);
            orb.scale.setScalar(2.6);
            orb.position.set(sd * o.w / 2, 1.9, 0);
            bar.add(post, orb);
          }
          for (const yy of [0.5, 1.0, 1.5]) {
            const beam = new THREE.Mesh(this.own(new THREE.CylinderGeometry(0.07, 0.07, o.w, 6).rotateZ(Math.PI / 2)), glowMat);
            beam.position.y = yy;
            bar.add(beam);
          }
          break;
        }
        case "mud": {
          const h = o.w / 2;
          const p = new THREE.Mesh(this.own(this.strip(s, () => [[-h, 0.05], [h, 0.05]], 8, o.z + 4, o.z - 4, o.x)), mudMat);
          p.receiveShadow = true;
          this.group.add(p);
          break;
        }
        case "ice": {
          const h = (o.w - 0.8) / 2;
          const p = new THREE.Mesh(this.own(this.strip(s, () => [[-h, 0.04], [h, 0.04]], 8, o.z + 4, o.z - 4, o.x)), iceMat);
          p.receiveShadow = true;
          this.group.add(p);
          break;
        }
      }
    }

    // gates
    const checker = this.own(checkerTexture());
    this.kit = new PropKit((o) => this.own(o));
    const gate = (z: number, text: string, color: number) => {
      const s = this.segmentAt(z)!;
      const y = this.heightOn(s, z);
      const g = starGate(this.kit, s.w, text, color);
      this.path.place(g, s.x, y, z);
      const line = new THREE.Mesh(this.own(new THREE.PlaneGeometry(s.w, 2)), this.own(new THREE.MeshLambertMaterial({ map: checker })));
      line.rotation.x = -Math.PI / 2;
      line.position.y = 0.03;
      line.receiveShadow = true;
      g.add(line);
      this.group.add(g);
      return g;
    };
    this.startGate = gate(-44, "START", 0xff4d4d);
    gate(this.finishZ, "GOAL", 0x3b82f6);

    // coins
    const coinG = this.own(new THREE.LatheGeometry([
      [0, -0.05], [0.25, -0.05], [0.28, -0.09], [0.38, -0.09], [0.42, -0.04], [0.42, 0.04], [0.38, 0.09], [0.28, 0.09], [0.25, 0.05], [0, 0.05],
    ].map(([x, y]) => new THREE.Vector2(x, y)), 24).rotateX(Math.PI / 2));
    const coinM = this.own(new THREE.MeshPhongMaterial({ color: 0xffc93c, emissive: 0x8a5a00, shininess: 120, specular: 0xfff2b0 }));
    for (let si = 1; si < this.segments.length - 1; si++) {
      const s = this.segments[si];
      if (r() < 0.35) continue;
      const x = s.x + (r() - 0.5) * (s.w - 3);
      const start = s.z0 - 5 - r() * Math.max(1, s.z0 - s.z1 - 20);
      const arc = r() < 0.4;
      for (let k = 0; k < 5; k++) {
        const z = start - k * 2.2;
        if (z < s.z1 + 1) break;
        const y = this.heightOn(s, z) + 1 + (arc ? Math.sin((k / 4) * Math.PI) * 2 : 0);
        const mesh = new THREE.Mesh(coinG, coinM);
        this.path.toWorld(x, y, z, mesh.position);
        this.group.add(mesh);
        this.coins.push({ pos: new THREE.Vector3(x, y, z), mesh, taken: false });
      }
    }

    for (const o of this.obstacles) {
      if (o.kind !== "super") continue;
      const from = new THREE.Vector3(o.x, o.y, o.z);
      for (let k = 0.15; k < 0.9; k += 0.1) {
        const pos = superArc(from, o.target!, o.range, k, new THREE.Vector3());
        pos.y += 1;
        const mesh = new THREE.Mesh(coinG, coinM);
        this.path.world(pos, mesh.position);
        this.group.add(mesh);
        this.coins.push({ pos, mesh, taken: false });
      }
    }

    const deco = buildDecor(this, m, r, (o) => this.own(o));
    this.clouds = deco.clouds;
    this.weather = deco.weather;
    this.animators = deco.animators;
  }

  resetCoins() {
    for (const c of this.coins) { c.taken = false; c.mesh.visible = true; }
  }

  update(t: number, dt: number, focus: THREE.Vector3) {
    this.arrowTex.offset.y -= dt * 1.5;
    for (const a of this.animators) a(t, dt);
    for (const o of this.obstacles) {
      if (o.kind !== "boulder") o.mesh.visible = Math.abs(o.z - focus.z) < 220;
      if (o.kind === "block") {
        o.cx = o.x + Math.sin(t * o.speed + o.phase) * o.range;
        this.path.toWorld(o.cx, o.y, o.z, o.mesh.position);
      } else if (o.kind === "hammer") {
        const sw = Math.sin(t * o.speed + o.phase);
        o.cx = o.x + sw * o.range;
        o.angle = Math.asin(sw / 1.6);
        o.mesh.children[3].rotation.z = o.angle;
      } else if (o.kind === "spinner") {
        o.angle = t * o.speed + o.phase;
        o.mesh.children[1].rotation.y = o.angle;
      } else if (o.kind === "boulder") {
        const k = ((t * o.speed + o.phase) % 1);
        o.cz = o.z - o.range + k * o.range * 2;
        const s = this.segmentAt(o.cz);
        o.mesh.visible = o.active = !!s;
        if (s) {
          o.y = this.heightOn(s, o.cz);
          this.path.place(o.mesh, o.x, o.y, o.cz);
          o.mesh.children[0].rotation.x = t * 4;
        }
      } else if (o.kind === "zap") {
        o.cx = o.x + Math.sin(t * o.speed + o.phase) * o.range;
        const bar = o.mesh.children[0];
        bar.position.x = o.cx - o.x;
        for (let i = 4; i < bar.children.length; i++) bar.children[i].scale.y = 0.6 + Math.random() * 1.2;
      } else if (o.kind === "flame") {
        const cyc = (t + o.phase) % 3;
        o.active = cyc < 1.4;
        const fire = o.mesh.children[1];
        const warn = cyc > 2.5;
        fire.visible = o.active || warn;
        const sc = o.active ? Math.min(1, cyc * 5) * (0.9 + Math.sin(t * 30) * 0.1) : 0.15;
        fire.scale.set(1, Math.max(0.05, sc), 1);
      }
    }
    for (const c of this.coins) {
      if (c.taken) continue;
      const near = Math.abs(c.pos.z - focus.z) < 120;
      c.mesh.visible = near;
      if (near) c.mesh.rotation.y = t * 3 + c.pos.z;
    }
    for (const c of this.clouds) {
      c.position.x += dt * 0.8;
      if (c.position.x > this.path.bounds.max.x + 160) c.position.x = this.path.bounds.min.x - 160;
    }
    if (this.weather) {
      const w = this.weather;
      this.path.toWorld(focus.x, focus.y, focus.z - 20, w.position);
      const arr = w.geometry.attributes.position.array as Float32Array;
      const up = this.map.id === "volcano" ? 1 : -1;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += up * dt * 3;
        arr[i] += Math.sin(t + i) * dt * 0.5;
        if (arr[i + 1] < -5) arr[i + 1] = 25;
        if (arr[i + 1] > 25) arr[i + 1] = -5;
      }
      w.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
  }
}
