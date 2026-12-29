import * as THREE from "three";
import type { MapDef } from "./data";

interface Style {
  radius: [number, number];
  angle: [number, number];
  straight: [number, number];
  /** chance the next turn goes the same way */
  same: number;
}

const STYLES: Record<MapDef["id"], Style> = {
  meadow: { radius: [45, 70], angle: [0.7, 1.3], straight: [15, 40], same: 0.15 },
  candy: { radius: [38, 55], angle: [0.8, 1.4], straight: [8, 25], same: 0.1 },
  forest: { radius: [35, 50], angle: [0.9, 1.6], straight: [10, 30], same: 0.2 },
  snow: { radius: [55, 85], angle: [1.0, 1.8], straight: [20, 45], same: 0.25 },
  desert: { radius: [50, 80], angle: [1.1, 2.0], straight: [20, 50], same: 0.3 },
  sky: { radius: [45, 70], angle: [1.2, 2.2], straight: [15, 35], same: 0.35 },
  volcano: { radius: [34, 48], angle: [1.0, 1.7], straight: [12, 30], same: 0.15 },
  night: { radius: [45, 75], angle: [1.2, 2.3], straight: [10, 30], same: 0.35 },
};

const START = 80;

/** Maps track space (x lateral, -z forward) onto a winding world path. */
export class Path {
  private cx: Float32Array;
  private cz: Float32Array;
  private ang: Float32Array;
  private n: number;
  bounds = new THREE.Box2(new THREE.Vector2(Infinity, Infinity), new THREE.Vector2(-Infinity, -Infinity));

  constructor(map: MapDef, rand: () => number) {
    this.n = Math.ceil(map.length) + START + 200;
    this.cx = new Float32Array(this.n);
    this.cz = new Float32Array(this.n);
    this.ang = new Float32Array(this.n);
    const st = STYLES[map.id];
    const pick = ([a, b]: [number, number]) => a + rand() * (b - a);

    const curv = new Float32Array(this.n);
    let i = START + 35;
    const end = START + Math.floor(map.length) - 50;
    let dir = rand() < 0.5 ? 1 : -1;
    let heading = 0;
    while (i < end) {
      const R = pick(st.radius);
      let A = pick(st.angle);
      if (rand() > st.same) dir = -dir;
      // keep the overall course from folding back on itself
      if (Math.abs(heading + dir * A) > 1.7) dir = -Math.sign(heading) || 1;
      A = Math.min(A, 1.7 - dir * heading);
      if (A < 0.3) { dir = -dir; A = 0.6; }
      const ramp0 = 18;
      let len = Math.round(A * R + ramp0);
      if (i + len > end) {
        len = end - i;
        A = Math.max(0, (len - ramp0) / R);
        if (A < 0.3) break;
      }
      const ramp = Math.min(len / 2, ramp0);
      let total = 0;
      const prof = new Float32Array(len);
      for (let k = 0; k < len; k++) {
        const e = Math.min(k, len - 1 - k) / ramp;
        prof[k] = THREE.MathUtils.smoothstep(e, 0, 1);
        total += prof[k];
      }
      const scale = total > 0 ? (A * dir) / total : 0;
      for (let k = 0; k < len; k++) curv[i + k] = prof[k] * scale;
      heading += A * dir;
      i += len + Math.round(pick(st.straight));
    }

    let x = 0, z = START, a = 0;
    for (let k = 0; k < this.n; k++) {
      this.cx[k] = x; this.cz[k] = z; this.ang[k] = a;
      this.bounds.expandByPoint(new THREE.Vector2(x, z));
      a += curv[k];
      x -= Math.sin(a);
      z -= Math.cos(a);
    }
  }

  private idx(z: number) {
    return THREE.MathUtils.clamp(START - z, 0, this.n - 1.001);
  }

  angle(z: number) {
    const f = this.idx(z), i = Math.floor(f);
    return this.ang[i] + (this.ang[i + 1] - this.ang[i]) * (f - i);
  }

  /** Turn rate per unit; positive turns left. */
  curvature(z: number) {
    return (this.angle(z - 2) - this.angle(z + 2)) / 4;
  }

  toWorld(x: number, y: number, z: number, out = new THREE.Vector3()) {
    const f = this.idx(z), i = Math.floor(f), t = f - i;
    const a = this.ang[i] + (this.ang[i + 1] - this.ang[i]) * t;
    const cx = this.cx[i] + (this.cx[i + 1] - this.cx[i]) * t;
    const cz = this.cz[i] + (this.cz[i + 1] - this.cz[i]) * t;
    const extra = START - z - f;
    return out.set(cx + Math.cos(a) * x - Math.sin(a) * extra, y, cz - Math.sin(a) * x - Math.cos(a) * extra);
  }

  world(v: THREE.Vector3, out = new THREE.Vector3()) {
    return this.toWorld(v.x, v.y, v.z, out);
  }

  place(o: THREE.Object3D, x: number, y: number, z: number) {
    this.toWorld(x, y, z, o.position);
    o.rotation.y = this.angle(z);
  }

  /** Distance from a world point to the nearest centerline sample. */
  clearance(x: number, z: number) {
    let best = Infinity;
    for (let k = 0; k < this.n; k += 4) {
      const dx = this.cx[k] - x, dz = this.cz[k] - z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
}
