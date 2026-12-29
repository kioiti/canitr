import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Look } from "./data";
import { createAvatar, disposeAvatar, disposeAvatars, setFace, updateSprings, type Avatar } from "./avatar";

export interface Runner {
  avatar: Avatar;
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  shinL: THREE.Group;
  shinR: THREE.Group;
  footL: THREE.Group;
  footR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  chest: THREE.Group;
  hips: THREE.Group;
  turn: number;
  accel: number;
  land: number;
  gait: number;
  from: Target;
  cur: Target;
  springs: { a: number; v: number; s: number; sv: number }[];
  lastY: number;
  lastYaw: number;
  eyes: THREE.Object3D[];
  tails: THREE.Object3D[];
  wings: THREE.Object3D[];
  aura: THREE.Mesh;
  shadow: THREE.Mesh;
  pose: Pose;
  blend: number;
  lean: number;
  squash: number;
  seed: number;
  owned: THREE.BufferGeometry[];
}

const geos = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) geos.set(key, (g = make()));
  return g;
}

const mats = new Map<number, THREE.MeshToonMaterial>();
const extras = new Map<string, THREE.Material>();
let gradient: THREE.DataTexture | null = null;

function ramp() {
  if (!gradient) {
    const n = 64;
    const data = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const s1 = THREE.MathUtils.smoothstep(x, 0.36, 0.44);
      const s2 = THREE.MathUtils.smoothstep(x, 0.66, 0.78);
      const v = 0.5 + s1 * 0.32 + s2 * 0.18;
      // cool shadows, warm lights
      data[i * 4] = Math.min(255, 255 * v * (0.92 + s1 * 0.1));
      data[i * 4 + 1] = Math.min(255, 255 * v * (0.92 + s1 * 0.08));
      data[i * 4 + 2] = Math.min(255, 255 * v * (1.12 - s1 * 0.12));
      data[i * 4 + 3] = 255;
    }
    gradient = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
    gradient.minFilter = gradient.magFilter = THREE.LinearFilter;
    gradient.needsUpdate = true;
  }
  return gradient;
}

let soft: THREE.DataTexture | null = null;
/** Softer, brighter ramp used only for characters. */
function softRamp() {
  if (!soft) {
    const n = 64;
    const data = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      const s = THREE.MathUtils.smoothstep(x, 0.3, 0.62);
      const v = 0.68 + s * 0.32;
      data[i * 4] = 255 * v;
      data[i * 4 + 1] = 255 * v * (0.94 + s * 0.06);
      data[i * 4 + 2] = Math.min(255, 255 * v * (1.06 - s * 0.06));
      data[i * 4 + 3] = 255;
    }
    soft = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
    soft.minFilter = soft.magFilter = THREE.LinearFilter;
    soft.needsUpdate = true;
  }
  return soft;
}

export function toon(color: number) {
  let m = mats.get(color);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: ramp() });
    mats.set(color, m);
  }
  return m;
}

/** Character material with a soft rim light. */
function skinMat(color: number, kind: "cloth" | "skin" | "hair" | "metal" = "cloth") {
  const key = `${kind}:${color}`;
  let m = extras.get(key);
  if (!m) {
    const mat = kind === "metal"
      ? new THREE.MeshPhongMaterial({ color, shininess: 80, specular: 0x888888 })
      : new THREE.MeshToonMaterial({ color, gradientMap: softRamp() });
    if (kind === "skin") (mat as THREE.MeshToonMaterial).emissive.set(color).multiplyScalar(0.16);
    else if (kind !== "metal") (mat as THREE.MeshToonMaterial).emissive.set(color).multiplyScalar(0.06);
    const rim = kind === "skin" ? 0.16 : kind === "hair" ? 0.3 : kind === "metal" ? 0.3 : 0.22;
    const sheen = kind === "hair" ? 0.22 : 0;
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        "#include <opaque_fragment>",
        `{ vec3 nn = normalize(normal); vec3 vv = normalize(vViewPosition);
           float fr = pow(1.0 - clamp(dot(nn, vv), 0.0, 1.0), 3.0);
           outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.6) * smoothstep(0.25, 0.6, fr) * ${rim.toFixed(2)};
           float band = smoothstep(0.55, 0.7, nn.y) * (1.0 - smoothstep(0.72, 0.85, nn.y));
           outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.7) * band * ${sheen.toFixed(2)}; }
         #include <opaque_fragment>`,
      );
    };
    mat.customProgramCacheKey = () => `rim${rim}_${sheen}`;
    extras.set(key, (m = mat));
  }
  return m;
}

function flat(color: number, opacity = 1) {
  const key = `f:${color}:${opacity}`;
  let m = extras.get(key);
  if (!m) extras.set(key, (m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 })));
  return m;
}

function glossy(color: number) {
  const key = `g:${color}`;
  let m = extras.get(key);
  if (!m) extras.set(key, (m = new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x666666 })));
  return m;
}

const shade = (c: number, l: number, s = 0) => {
  const col = new THREE.Color(c);
  const h = col.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  const nl = l < 0 ? h.l * (1 + l * 2.2) : h.l + l * (1 - h.l) * 1.6;
  return col.setHSL(h.h, THREE.MathUtils.clamp(h.s + s, 0, 1), THREE.MathUtils.clamp(nl, 0.04, 0.97), THREE.SRGBColorSpace).getHex();
};

const outlines = new Map<number, THREE.MeshBasicMaterial>();
function outlineMat(color: number) {
  let m = outlines.get(color);
  if (!m) {
    const c = new THREE.Color(color).lerp(new THREE.Color(0x5a3a48), 0.5).multiplyScalar(0.75);
    m = new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nmvPosition.xyz += normalize(normalMatrix * normal) * 0.007;\ngl_Position = projectionMatrix * mvPosition;",
      );
    };
    outlines.set(color, m);
  }
  return m;
}

let blobTex: THREE.CanvasTexture | null = null;
let blobMat: THREE.MeshBasicMaterial | null = null;
function blob() {
  if (!blobMat) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(20,10,40,.5)");
    gr.addColorStop(1, "rgba(20,10,40,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
    blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  }
  return blobMat;
}

export function disposeRunner(r: Runner) {
  (r.aura.material as THREE.Material).dispose();
  r.owned.forEach((g) => g.dispose());
  disposeAvatar(r.avatar);
}

export function disposeShared() {
  disposeAvatars();
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  extras.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
  outlines.forEach((m) => m.dispose());
  geos.clear();
  mats.clear();
  extras.clear();
  outlines.clear();
  blobTex?.dispose();
  blobMat?.dispose();
  blobTex = blobMat = null;
  gradient?.dispose();
  gradient = null;
  soft?.dispose();
  soft = null;
}

type V3 = [number, number, number];
type Mat = number | THREE.Material;

function part(parent: THREE.Object3D, g: THREE.BufferGeometry, mat: Mat, pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0], line = true) {
  const material = typeof mat === "number" ? skinMat(mat) : mat;
  const m = new THREE.Mesh(g, material);
  m.position.set(...pos);
  m.scale.set(...scale);
  m.rotation.set(...rot);
  m.castShadow = line;
  parent.add(m);
  if (line && Math.max(...scale) > 0.06) {
    const col = (material as THREE.MeshToonMaterial).color?.getHex() ?? 0x333333;
    m.add(new THREE.Mesh(g, outlineMat(col)));
  }
  return m;
}
const detail = (parent: THREE.Object3D, g: THREE.BufferGeometry, mat: Mat, pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) =>
  part(parent, g, mat, pos, scale, rot, false);

function grp(parent: THREE.Object3D, pos: V3) {
  const g = new THREE.Group();
  g.position.set(...pos);
  parent.add(g);
  return g;
}

const sphere = () => geo("s", () => new THREE.SphereGeometry(1, 20, 14));
const half = () => geo("h", () => new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2));
const capsule = () => geo("c", () => new THREE.CapsuleGeometry(1, 2, 8, 16));
const coneG = () => geo("k", () => new THREE.ConeGeometry(1, 2, 16));
const rbox = () => geo("b", () => new RoundedBoxGeometry(2, 2, 2, 3, 0.45));
const torus = () => geo("t", () => new THREE.TorusGeometry(1, 0.12, 10, 28));
const ring = () => geo("r", () => new THREE.TorusGeometry(1, 0.18, 10, 28).rotateX(Math.PI / 2));
const brow = () => geo("br", () => new THREE.TorusGeometry(1, 0.16, 6, 12, Math.PI * 0.7).rotateZ(Math.PI * 0.15));

/** Hair lock hanging down from origin, length 1. */
const lock = () => geo("lock", () => {
  const g = new THREE.LatheGeometry(new THREE.SplineCurve([
    new THREE.Vector2(0, -1), new THREE.Vector2(0.35, -0.8), new THREE.Vector2(0.8, -0.45), new THREE.Vector2(1, -0.15), new THREE.Vector2(0.6, 0.05), new THREE.Vector2(0, 0.08),
  ]).getPoints(12), 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setZ(i, p.getZ(i) * 0.55 + y * y * 0.5);
  }
  g.computeVertexNormals();
  return g;
});
const HS: V3 = [0.36, 0.35, 0.33];
function headShape(x: number, y: number, z: number): V3 {
  if (y < 0) {
    const k = -y;
    x *= 1 + Math.sin(k * Math.PI) * 0.04 - k * k * 0.36;
    z *= 1 - k * k * 0.12;
    if (z < 0) z -= k * 0.05;
  }
  // flatten the face a little so features read cleanly
  if (z < -0.5) z = -0.5 + (z + 0.5) * 0.82;
  return [x, y, z];
}

/** Front surface depth of the head at head-local (x, y). */
function faceZ(x: number, y: number) {
  const ny = y / HS[1];
  const k = Math.max(0, -ny);
  const sx = ny < 0 ? 1 + Math.sin(k * Math.PI) * 0.04 - k * k * 0.36 : 1;
  const nx = x / HS[0] / sx;
  const nz = -Math.sqrt(Math.max(0.02, 1 - nx * nx - ny * ny));
  return headShape(nx, ny, nz)[2] * HS[2];
}

const witchG = () => geo("witch", () => {
  const g = new THREE.ConeGeometry(1, 2, 24, 8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) + 1) / 2;
    p.setZ(i, p.getZ(i) + t * t * t * 1.1);
  }
  g.computeVertexNormals();
  return g;
});
const capeG = () => geo("cape", () => {
  const g = new THREE.PlaneGeometry(1, 1, 10, 8).translate(0, -0.5, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = -p.getY(i), x = p.getX(i);
    p.setXYZ(i, x * (0.7 + t * 0.5), -t, Math.cos(x * Math.PI) * 0.08 + Math.sin(x * 12) * 0.02 * t + t * 0.1);
  }
  g.computeVertexNormals();
  return g;
});
const wingG = () => geo("w", () => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.2, 0.5, 0.7, 0.8, 1.05, 0.7);
  s.quadraticCurveTo(0.95, 0.45, 0.98, 0.3);
  s.quadraticCurveTo(0.8, 0.25, 0.82, 0.05);
  s.quadraticCurveTo(0.62, 0.05, 0.58, -0.15);
  s.quadraticCurveTo(0.4, -0.08, 0.32, -0.25);
  s.quadraticCurveTo(0.15, -0.12, 0, -0.15);
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
});
const batG = () => geo("bat", () => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.45, 0.55);
  s.lineTo(1.05, 0.45);
  s.quadraticCurveTo(0.85, 0.2, 0.9, -0.05);
  s.quadraticCurveTo(0.7, 0.08, 0.6, -0.2);
  s.quadraticCurveTo(0.45, -0.05, 0.3, -0.28);
  s.quadraticCurveTo(0.2, -0.1, 0, -0.12);
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
});
const starG = () => geo("star", () => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.45 : 1;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15);
});
const crownG = () => geo("crown", () => {
  const g = new THREE.CylinderGeometry(1, 0.9, 1, 30, 1, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, 0.2 + Math.abs(Math.sin(a * 2.5)) * 0.8);
    }
  }
  g.computeVertexNormals();
  return g;
});

/** Merges sibling meshes that share a material to cut draw calls. */
function flatten(group: THREE.Object3D) {
  for (const child of [...group.children]) {
    if (!child.userData.static) continue;
    child.updateMatrix();
    for (const c of [...child.children]) {
      c.applyMatrix4(child.matrix);
      group.add(c);
    }
    group.remove(child);
  }
}

function mergeParts(group: THREE.Object3D, owned: THREE.BufferGeometry[]) {
  flatten(group);
  const buckets = new Map<THREE.Material, THREE.Mesh[]>();
  for (const child of [...group.children]) {
    const m = child as THREE.Mesh;
    if (!m.isMesh) { mergeParts(child, owned); continue; }
    if ((m.material as THREE.MeshBasicMaterial).map) continue;
    const list = buckets.get(m.material as THREE.Material) ?? [];
    list.push(m);
    buckets.set(m.material as THREE.Material, list);
  }
  for (const [mat, list] of buckets) {
    if (list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [], lines: THREE.BufferGeometry[] = [];
    let lineMat: THREE.Material | null = null;
    let cast = false;
    for (const m of list) {
      m.updateMatrix();
      const src = m.geometry;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", src.attributes.position.clone());
      g.setAttribute("normal", src.attributes.normal.clone());
      g.setIndex(src.index ? src.index.clone() : Array.from({ length: src.attributes.position.count }, (_, i) => i));
      g.applyMatrix4(m.matrix);
      geos.push(g);
      cast ||= m.castShadow;
      const o = m.children[0] as THREE.Mesh | undefined;
      if (o) { lines.push(g); lineMat = o.material as THREE.Material; }
      group.remove(m);
    }
    const merged = mergeGeometries(geos);
    owned.push(merged);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = cast;
    if (lineMat) {
      const lg = lines.length === geos.length ? merged : mergeGeometries(lines);
      if (lg !== merged) owned.push(lg);
      mesh.add(new THREE.Mesh(lg, lineMat));
    }
    geos.forEach((g) => g.dispose());
    group.add(mesh);
  }
}

/** Faces -Z. The joint groups drive the skinned avatar. */
export function createRunner(look: Look): Runner {
  const root = new THREE.Group();
  const body = grp(root, [0, 0, 0]);
  const tails: THREE.Object3D[] = [];
  const wings: THREE.Object3D[] = [];
  const eyes: THREE.Object3D[] = [];
  const { hair, outfit, accent } = look;
  const H = skinMat(hair, "hair");
  const O = skinMat(outfit);
  const O2 = skinMat(shade(outfit, -0.1));
  const A = skinMat(accent);
  const steel = skinMat(0xc9d1e0, "metal");
  const gold = skinMat(0xffc93c, "metal");

  const hips = grp(body, [0, HIP, 0]);
  const chest = grp(hips, [0, 0.12, 0]);
  const head = grp(chest, [0, 0.5, 0]);
  const legL = grp(hips, [-0.1, 0, 0]);
  const legR = grp(hips, [0.1, 0, 0]);
  const shinL = grp(legL, [0, -LEG, 0]);
  const shinR = grp(legR, [0, -LEG, 0]);
  const feet = [grp(shinL, [0, -LEG, 0]), grp(shinR, [0, -LEG, 0])];
  const armL = grp(chest, [-0.2, 0.4, 0]);
  const armR = grp(chest, [0.2, 0.4, 0]);
  const foreL = grp(armL, [0, -0.28, 0]);
  const foreR = grp(armR, [0, -0.28, 0]);
  const hands = [grp(foreL, [0, -0.26, 0]), grp(foreR, [0, -0.26, 0])];

  const avatar = createAvatar(look, HIP);
  body.add(avatar.root);

  const tail = (parent: THREE.Object3D, pos: V3) => { const t = grp(parent, pos); tails.push(t); return t; };
  const hat = grp(avatar.headAnchor, [0, 0, 0]);
  hat.userData.static = true;
  const faceAcc = grp(avatar.headAnchor, [0, -0.33, 0]);
  faceAcc.userData.static = true;
  const backAcc = grp(avatar.backAnchor, [0, -1.12, 0]);
  backAcc.userData.static = true;
  const HY = 0.33;

  switch (look.hat) {
    case "cap":
      part(hat, half(), O, [0, 0.17, 0.03], [0.43, 0.32, 0.41]);
      part(hat, ring(), O2, [0, 0.17, 0.03], [0.42, 0.15, 0.4]);
      part(hat, sphere(), O2, [0, 0.2, -0.42], [0.26, 0.025, 0.2], [0.12, 0, 0]);
      part(hat, sphere(), A, [0, 0.49, 0.03], [0.05, 0.03, 0.05]);
      detail(hat, starG(), A, [0, 0.3, -0.36], [0.06, 0.06, 0.04], [0.4, 0, 0]);
      break;
    case "crown": {
      const cm = extras.get("crownM") ?? (() => { const m = new THREE.MeshPhongMaterial({ color: 0xffc93c, shininess: 90, side: THREE.DoubleSide }); extras.set("crownM", m); return m; })();
      part(hat, crownG(), cm, [0, 0.46, 0.03], [0.24, 0.18, 0.24], [0, 0, 0], false);
      part(hat, ring(), gold, [0, 0.39, 0.03], [0.22, 0.2, 0.22]);
      part(hat, half(), 0xc0264a, [0, 0.4, 0.03], [0.2, 0.14, 0.2]);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
        detail(hat, sphere(), glossy(i % 2 ? 0x3b82f6 : 0xef4444), [Math.cos(a) * 0.24, 0.42, -Math.sin(a) * 0.24 + 0.03], [0.035, 0.035, 0.035]);
      }
      break;
    }
    case "witch":
      part(hat, witchG(), O, [0, 0.6, 0.05], [0.3, 0.32, 0.3], [0.1, 0, 0]);
      part(hat, sphere(), O, [0, 0.3, 0.02], [0.56, 0.035, 0.56]);
      part(hat, ring(), A, [0, 0.36, 0.04], [0.28, 0.3, 0.28]);
      detail(hat, starG(), glossy(accent), [0, 0.37, -0.26], [0.07, 0.07, 0.05]);
      break;
    case "bunny": {
      part(hat, brow(), A, [0, 0.05, 0.02], [0.42, 0.4, 0.15]);
      const t = tail(hat, [0, 0.38, 0.02]);
      for (const s of [-1, 1]) {
        part(t, capsule(), 0xffffff, [s * 0.15, 0.28, 0], [0.085, 0.16, 0.05], [0, 0, -s * 0.2]);
        detail(t, capsule(), 0xffb3c6, [s * 0.15, 0.28, -0.04], [0.045, 0.12, 0.02], [0, 0, -s * 0.2]);
      }
      break;
    }
    case "cat":
      for (const s of [-1, 1]) {
        part(hat, coneG(), H, [s * 0.23, 0.4, 0.02], [0.13, 0.14, 0.08], [0, 0, -s * 0.35]);
        detail(hat, coneG(), 0xffb3c6, [s * 0.23, 0.39, -0.05], [0.07, 0.09, 0.03], [0, 0, -s * 0.35]);
      }
      break;
    case "halo":
      detail(hat, ring(), flat(0xffe680), [0, 0.62, 0.03], [0.25, 0.15, 0.25]);
      break;
    case "helmet":
      part(hat, half(), steel, [0, 0.08, 0.03], [0.44, 0.4, 0.42], [0, 0, 0], false);
      part(hat, ring(), gold, [0, 0.1, 0.03], [0.43, 0.2, 0.41]);
      part(hat, lock(), A, [0, 0.5, -0.1], [0.07, 0.5, 0.2], [-1.9, 0, 0]);
      for (const s of [-1, 1]) part(hat, rbox(), steel, [s * 0.4, -0.05, 0.02], [0.04, 0.14, 0.16]);
      break;
    case "flower":
      part(hat, ring(), 0x5fae4e, [0, 0.27, 0.03], [0.35, 0.12, 0.33]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const f = grp(hat, [Math.cos(a) * 0.35, 0.29, Math.sin(a) * 0.33 + 0.03]);
        f.rotation.y = -a + Math.PI / 2;
        const c = [0xff8fab, 0xffe066, 0xffffff][i % 3];
        for (let k = 0; k < 5; k++) {
          const b = (k / 5) * Math.PI * 2;
          detail(f, sphere(), c, [Math.cos(b) * 0.04, Math.sin(b) * 0.04, 0], [0.035, 0.035, 0.02]);
        }
        detail(f, sphere(), 0xffa62b, [0, 0, 0.015], [0.025, 0.025, 0.02]);
      }
      break;
  }

  // ---- face accessories
  switch (look.face) {
    case "glasses":
      for (const s of [-1, 1]) {
        const z = faceZ(s * 0.135, -0.055) - 0.04;
        detail(faceAcc, torus(), 0x3a2a3a, [s * 0.135, HY - 0.055, z], [0.09, 0.09, 0.06], [0, -s * 0.3, 0]);
        detail(faceAcc, sphere(), flat(0xcff4ff, 0.2), [s * 0.135, HY - 0.055, z], [0.085, 0.085, 0.01], [0, -s * 0.3, 0]);
      }
      detail(faceAcc, rbox(), 0x3a2a3a, [0, HY - 0.03, faceZ(0, -0.03) - 0.04], [0.05, 0.01, 0.01]);
      break;
    case "shades":
      for (const s of [-1, 1]) detail(faceAcc, sphere(), glossy(0x15151f), [s * 0.135, HY - 0.05, faceZ(s * 0.135, -0.05) - 0.03], [0.095, 0.065, 0.025], [0, -s * 0.3, 0]);
      detail(faceAcc, rbox(), 0x15151f, [0, HY - 0.01, faceZ(0, -0.01) - 0.03], [0.2, 0.012, 0.015]);
      break;
    case "mask":
      part(faceAcc, sphere(), O, [0, HY - 0.27, -0.12], [0.27, 0.12, 0.2]);
      detail(faceAcc, ring(), A, [0, HY - 0.2, -0.12], [0.25, 0.08, 0.19]);
      break;
    case "star":
      detail(faceAcc, starG(), glossy(0xffd23f), [0.22, HY - 0.15, faceZ(0.22, -0.15) - 0.02], [0.045, 0.045, 0.03], [0, -0.6, 0]);
      break;
  }

  // ---- back
  switch (look.back) {
    case "cape": {
      const t = tail(backAcc, [0, 1.17, 0.18]);
      const key = `cape:${accent}`;
      let cm = extras.get(key);
      if (!cm) extras.set(key, (cm = new THREE.MeshToonMaterial({ color: accent, gradientMap: ramp(), side: THREE.DoubleSide })));
      const c = new THREE.Mesh(capeG(), cm);
      c.scale.set(0.6, 0.85, 1);
      c.castShadow = true;
      t.add(c);
      for (const s of [-1, 1]) detail(backAcc, sphere(), gold, [s * 0.18, 1.17, -0.12], [0.04, 0.04, 0.03]);
      break;
    }
    case "pack":
      part(backAcc, rbox(), 0xa0612b, [0, 0.95, 0.3], [0.19, 0.21, 0.11]);
      part(backAcc, rbox(), A, [0, 1.08, 0.32], [0.2, 0.07, 0.12]);
      part(backAcc, rbox(), 0x8a5222, [0, 0.86, 0.41], [0.11, 0.07, 0.04]);
      part(backAcc, capsule(), 0x6a8f4e, [0, 1.22, 0.3], [0.07, 0.1, 0.07], [0, 0, Math.PI / 2]);
      for (const s of [-1, 1]) detail(backAcc, rbox(), 0x6b4a2f, [s * 0.15, 1.0, -0.17], [0.025, 0.17, 0.03], [0, 0, 0]);
      break;
    case "angel":
    case "devil":
    case "fairy": {
      for (const s of [-1, 1]) {
        const w = grp(backAcc, [s * 0.08, 1.05, 0.2]);
        const inner = grp(w, [0, 0, 0]);
        inner.scale.x = s;
        if (look.back === "fairy") {
          const key = "fairy";
          let fm = extras.get(key);
          if (!fm) extras.set(key, (fm = new THREE.MeshPhongMaterial({ color: 0x9be7ff, emissive: 0x2a6a88, transparent: true, opacity: 0.7, shininess: 100 })));
          detail(inner, sphere(), fm, [0.35, 0.22, 0], [0.34, 0.2, 0.02], [0, 0, 0.5]);
          detail(inner, sphere(), fm, [0.25, -0.14, 0], [0.22, 0.13, 0.02], [0, 0, -0.4]);
          detail(inner, sphere(), flat(0xffffff, 0.6), [0.4, 0.26, 0.02], [0.12, 0.05, 0.01], [0, 0, 0.5]);
        } else if (look.back === "angel") {
          part(inner, wingG(), 0xffffff, [0, 0, 0], [0.8, 0.8, 1]);
          part(inner, wingG(), 0xeef3ff, [0, -0.02, 0.04], [0.55, 0.55, 1]);
        } else {
          part(inner, batG(), 0x4a1d5e, [0, 0, 0], [0.8, 0.8, 1]);
          detail(inner, capsule(), 0x2a0f38, [0.18, 0.22, 0.02], [0.025, 0.13, 0.025], [0, 0, -0.68]);
        }
        w.userData.side = s;
        wings.push(w);
      }
      break;
    }
  }

  // outfit accents
  if (look.wear === "armor") {
    for (const sd of [-1, 1]) {
      const sh = avatar.bone(sd < 0 ? "leftUpperArm" : "rightUpperArm");
      const pad = grp(sh, [sd * 0.02, 0, 0]);
      pad.scale.setScalar(avatar.backAnchor.scale.x);
      part(pad, half(), steel, [0, 0.03, 0], [0.1, 0.07, 0.1]);
      detail(pad, ring(), gold, [0, 0.03, 0], [0.095, 0.08, 0.095]);
    }
  }

  const owned: THREE.BufferGeometry[] = [];
  mergeParts(avatar.headAnchor, owned);
  mergeParts(avatar.backAnchor, owned);

  const aura = new THREE.Mesh(
    geo("aura", () => new THREE.SphereGeometry(1, 24, 16)),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 } },
      vertexShader: `uniform float time; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vec3 p = position; float w = sin(p.y*8.-time*14.+p.x*5.)*0.08; p.xz *= 1.+w; p.y += max(p.y,0.)*0.4;
          vY = position.y; vec4 mv = modelViewMatrix*vec4(p,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float time; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ float f = pow(1.-abs(dot(vN,vV)), 2.); float fl = 0.75+0.25*sin(vY*12.-time*18.);
          vec3 c = mix(vec3(1.,.25,.05), vec3(1.,.8,.3), clamp(vY*.5+.5,0.,1.)); gl_FragColor = vec4(c*f*fl*1.4, 1.); }`,
    }),
  );
  aura.position.y = 1.1;
  aura.scale.set(0.75, 1.25, 0.75);
  aura.visible = false;
  root.add(aura);

  const shadow = new THREE.Mesh(geo("blob", () => new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2)), blob());
  shadow.position.y = 0.03;
  shadow.renderOrder = 1;
  root.add(shadow);

  return {
    root, body, head, armL, armR, legL, legR, foreL, foreR, shinL, shinR, footL: feet[0], footR: feet[1], handL: hands[0], handR: hands[1], chest, hips,
    turn: 0, accel: 0, land: 0, gait: 0,
    cur: { ...BASE }, from: { ...BASE }, springs: tails.map(() => ({ a: 0, v: 0, s: 0, sv: 0 })), lastY: 0, lastYaw: 0,
    avatar, eyes, tails, wings, aura, shadow, pose: "idle", blend: 1, lean: 0, squash: 0, seed: Math.random() * 10, owned,
  };
}

export type Pose = "idle" | "brace" | "run" | "dash" | "jump" | "fall" | "flip" | "hit" | "trip" | "knock" | "cheer" | "sad" | "exit" | "glide" | "dive" | "land" | "super" | "fury" | "tired" | "stun" | "spin";

const BASE = {
  bx: 0, bz: 0, by: 0, px: 0, py: 0, pz: 0,
  hipY: 0, hipZ: 0, hipX: 0, cx: 0, cy: 0, cz: 0,
  alx: 0, alz: -0.12, aly: 0, arx: 0, arz: 0.12, ary: 0,
  ll: 0, lr: 0, llz: -0.03, lrz: 0.03, kl: 0, kr: 0, fl: 0, fr: 0,
  el: 0.2, er: 0.2, elz: 0, erz: 0, wl: 0, wr: 0,
  hx: 0, hy: 0, hz: 0, sway: 0,
};
type Target = typeof BASE;
const KEYS = Object.keys(BASE) as (keyof Target)[];
const T: Target = { ...BASE };

const sm = (x: number) => x * x * (3 - 2 * x);
const pos01 = (x: number) => Math.max(0, x);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const TAU = Math.PI * 2;

const LEG = 0.44;
const ANKLE = 0.07;
const HIP = LEG * 2 + ANKLE;

/** Two-bone IK in the sagittal plane. f = forward offset of the ankle, d = drop below the hip. */
function legIK(f: number, d: number, pitch: number) {
  const dist = clamp(Math.hypot(f, d), 0.12, LEG * 2 - 0.002);
  const bend = Math.acos(clamp(dist / (LEG * 2), -1, 1));
  const thigh = Math.atan2(f, d) + bend;
  const knee = -2 * bend;
  return [thigh, knee, -(thigh + knee) + pitch] as const;
}

/** Foot trajectory for one gait cycle. u in [0,1). */
function footPath(u: number, run: number, stride: number) {
  const duty = lerp(0.62, 0.32, run);
  const front = stride * lerp(0.5, 0.42, run);
  const back = -stride * lerp(0.5, 0.58, run);
  if (u < duty) {
    const k = u / duty;
    const f = lerp(front, back, k);
    // heel strike -> flat -> toe off
    const pitch = k < 0.2 ? lerp(0.25, 0, k / 0.2) : k > 0.65 ? lerp(0, -0.55, (k - 0.65) / 0.35) : 0;
    const lift = k > 0.65 ? ((k - 0.65) / 0.35) * 0.05 : 0;
    return { f, lift, pitch };
  }
  const k = (u - duty) / (1 - duty);
  const e = sm(k);
  const f = lerp(back, front, e);
  // running: heel kicks up early, knee drives forward
  const peak = lerp(0.5, 0.32, run);
  const h = k < peak ? Math.sin((k / peak) * Math.PI / 2) : Math.cos(((k - peak) / (1 - peak)) * Math.PI / 2);
  const lift = 0.05 * (1 - k) + h * lerp(0.12, 0.42, run);
  const pitch = lerp(-0.55, 0.25, sm(k));
  return { f, lift, pitch };
}

function runCycle(t: number, sp: number, sprint: boolean) {
  const run = sprint ? 1 : clamp((sp - 0.12) / 0.55, 0, 1);
  const amp = sprint ? 1.15 : clamp(0.45 + sp * 0.7, 0.45, 1.1);
  const stride = lerp(0.5, 1.05, run) * (sprint ? 1.1 : 1);
  const u = (((t / TAU) % 1) + 1) % 1;
  const s = Math.cos(u * TAU); // +1 when left foot lands in front
  const c = Math.sin(u * TAU);

  // pelvis height: walk peaks at mid-stance, run dips at mid-stance
  const duty = lerp(0.62, 0.32, run);
  const ph = ((u * 2 - duty) % 1 + 1) % 1;
  const wave = Math.cos(ph * TAU);
  const bob = lerp(wave * 0.018, -wave * 0.05, run);
  const drop = lerp(0.025, 0.06, run) * amp;
  T.py = bob - drop;
  T.px = -c * lerp(0.025, 0.012, run);

  const hipDrop = HIP - ANKLE + T.py;
  const L = footPath(u, run, stride), R = footPath((u + 0.5) % 1, run, stride);
  [T.ll, T.kl, T.fl] = legIK(L.f, hipDrop - L.lift, L.pitch);
  [T.lr, T.kr, T.fr] = legIK(R.f, hipDrop - R.lift, R.pitch);
  T.llz = 0.02; T.lrz = -0.02;

  // arms swing opposite to legs with a slight lag
  const as = Math.cos(u * TAU - 0.25);
  const swing = lerp(0.35, 0.95, run) * amp;
  T.alx = -as * swing + 0.08 * run;
  T.arx = as * swing + 0.08 * run;
  T.alz = -0.1 - pos01(-as) * 0.05;
  T.arz = 0.1 + pos01(as) * 0.05;
  T.aly = -0.2 * pos01(-as) * run;
  T.ary = 0.2 * pos01(as) * run;
  const elbow = lerp(0.3, 1.35, run);
  T.el = elbow + pos01(-as) * 0.35 * run;
  T.er = elbow + pos01(as) * 0.35 * run;
  T.elz = 0.18 * pos01(-as) * run;
  T.erz = -0.18 * pos01(as) * run;
  T.wl = -as * 0.2; T.wr = as * 0.2;

  T.hipY = -s * 0.14 * amp;
  T.hipZ = c * 0.05 * amp;
  T.cy = s * 0.28 * amp;
  T.cz = -c * 0.06 * amp;
  T.cx = -(sprint ? 0.32 : lerp(0.04, 0.18, run)) - wave * 0.02 * run;
  T.hx = -T.cx * 0.85 + wave * 0.02;
  T.hy = -(T.hipY + T.cy) * 0.85;
  T.hz = -(T.hipZ + T.cz);
  T.sway = -lerp(0.1, sprint ? 0.8 : 0.4, run) + Math.sin(u * TAU * 2) * 0.06;
}

function pivot(a: number) {
  T.bx = a;
  T.py = 1 - Math.cos(a);
  T.pz = -Math.sin(a);
}

// ---------- keyframed motions ----------

const AV_HIP = HIP * 1.1;
type Frame = Target & { hh: number; hz0: number };
type KeySpec = Partial<Frame> & { at: number; feet?: [number, number, number?] };
const FKEYS = [...KEYS, "hh", "hz0"] as (keyof Frame)[];

/** Builds a clip whose keys inherit nothing implicitly; missing channels use the rest pose. */
function clip(specs: KeySpec[]) {
  return specs.map(({ at, feet, ...s }) => {
    const f: Frame = { ...BASE, hh: AV_HIP, hz0: 0, ...s };
    if (feet) {
      const [fl, fr, pitch = 0] = feet;
      const d = f.hh - HIP * 0.1 - ANKLE;
      [f.ll, f.kl, f.fl] = legIK(fl, d, pitch);
      [f.lr, f.kr, f.fr] = legIK(fr, d, pitch);
      // keep the legs vertical in world space when the body tilts
      f.ll -= f.bx; f.lr -= f.bx;
    }
    return { at, f };
  });
}
type Clip = ReturnType<typeof clip>;
const F: Frame = { ...BASE, hh: AV_HIP, hz0: 0 };

/** Cubic Hermite sampling with clamped tangents so holds stay still. */
function sample(c: Clip, t: number) {
  let i = 0;
  while (i < c.length - 2 && t > c[i + 1].at) i++;
  const a = c[i], b = c[i + 1];
  const p = c[i - 1] ?? a, n = c[i + 2] ?? b;
  const span = b.at - a.at;
  const u = clamp((t - a.at) / span, 0, 1);
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  for (const k of FKEYS) {
    const v0 = p.f[k], v1 = a.f[k], v2 = b.f[k], v3 = n.f[k];
    const tan = (x0: number, x1: number, x2: number, t0: number, t1: number, t2: number) => {
      const d0 = x1 - x0, d1 = x2 - x1;
      if (d0 * d1 <= 0) return 0;
      const m = (x2 - x0) / (t2 - t0);
      const lim = 3 * Math.min(Math.abs(d0) / (t1 - t0), Math.abs(d1) / (t2 - t1));
      return clamp(m, -lim, lim);
    };
    const m1 = tan(v0, v1, v2, p.at, a.at, b.at) * span;
    const m2 = tan(v1, v2, v3, a.at, b.at, n.at) * span;
    F[k] = h00 * v1 + h10 * m1 + h01 * v2 + h11 * m2;
  }
  for (const k of KEYS) T[k] = F[k];
}

/** Places the avatar's hips at (height, back) regardless of body tilt. */
function anchorHips(h: number, back: number) {
  T.py = h - AV_HIP * Math.cos(T.bx);
  T.pz = back - AV_HIP * Math.sin(T.bx);
}

const arms = (x: number, z: number, e: number, ez = 0, w = 0): Partial<Frame> =>
  ({ alx: x, arx: x, alz: -z, arz: z, el: e, er: e, elz: ez, erz: -ez, wl: w, wr: w });
const legs = (l: number, k: number, z = 0.06, f = 0): Partial<Frame> =>
  ({ ll: l, lr: l, kl: k, kr: k, llz: -z, lrz: z, fl: f, fr: f });
const stand: Partial<Frame> = { ...arms(0.08, 0.18, 0.3, 0.1) };

// Knocked flat onto the back, then sits up and pushes back to the feet.
const KNOCKDOWN = clip([
  { at: 0, ...stand, feet: [0.05, -0.05] },
  { at: 0.06, bx: 0.28, hh: AV_HIP - 0.04, hz0: 0.08, cx: 0.35, hx: 0.45, cy: 0.25,
    alx: 1.1, arx: 0.7, alz: -1.0, arz: 1.2, el: 0.5, er: 0.7, wl: 0.4, wr: 0.4,
    ll: 0.55, kl: -0.6, lr: -0.1, kr: -0.5, fl: -0.2, fr: -0.3, sway: 0.4 },
  { at: 0.17, bx: 0.95, hh: AV_HIP - 0.12, hz0: 0.3, bz: 0.12, cx: -0.15, hx: -0.35, cy: -0.15,
    alx: 1.5, arx: 1.2, alz: -0.7, arz: 0.9, el: 0.4, er: 0.5, wl: 0.5, wr: 0.5,
    ll: 0.75, kl: -0.35, lr: 0.35, kr: -0.8, llz: -0.15, lrz: 0.12, fl: -0.3, fr: -0.3, sway: 0.6 },
  { at: 0.27, bx: 1.5, hh: 0.2, hz0: 0.45, bz: 0.05, cx: 0.05, hx: 0.1,
    ...arms(0.05, 1.35, 0.3, -0.3, 0.2),
    ll: 0.55, kl: -0.5, lr: 0.3, kr: -0.3, llz: -0.18, lrz: 0.18, fl: -0.2, fr: -0.2, sway: 0.2 },
  { at: 0.33, bx: 1.38, hh: 0.34, hz0: 0.5, bz: -0.04, cx: -0.12, hx: -0.25,
    ...arms(0.35, 1.2, 0.5, -0.2, 0.3),
    ll: 0.45, kl: -0.7, lr: 0.25, kr: -0.45, llz: -0.16, lrz: 0.16, fl: -0.2, fr: -0.2 },
  { at: 0.4, bx: 1.52, hh: 0.19, hz0: 0.52, cx: 0.02, hx: 0.05, hy: 0.35,
    ...arms(0, 1.25, 0.35, -0.4),
    ll: 0.18, kl: -0.35, lr: 0.05, kr: -0.1, llz: -0.2, lrz: 0.2, fl: 0.1, fr: 0.1 },
  { at: 0.52, bx: 1.5, hh: 0.19, hz0: 0.52, cx: -0.05, hx: -0.1, hy: -0.2,
    ...arms(0.05, 1.05, 0.45, -0.3),
    ll: 0.35, kl: -0.7, lr: 0.1, kr: -0.2, llz: -0.18, lrz: 0.18 },
  { at: 0.64, bx: 0.55, hh: 0.24, hz0: 0.4, cx: -0.35, hx: -0.15,
    ...arms(-0.35, 0.45, 0.15, 0, -0.6),
    ll: 1.35, kl: -1.2, lr: 1.05, kr: -0.5, llz: -0.15, lrz: 0.15, fl: 0.1, fr: 0.1 },
  { at: 0.76, bx: -0.15, hh: 0.42, hz0: 0.15, cx: -0.6, hx: 0.35,
    alx: 0.9, arx: 0.4, alz: -0.35, arz: 0.5, el: 0.3, er: 0.6,
    ll: 1.75, kl: -2.2, lr: 1.2, kr: -2.0, llz: -0.15, lrz: 0.12, fl: 0.4, fr: 0.2 },
  { at: 0.88, bx: -0.08, hh: AV_HIP - 0.25, hz0: 0.05, cx: -0.4, hx: 0.3, feet: [0.12, -0.12],
    ...arms(0.45, 0.4, 0.6), llz: -0.1, lrz: 0.1 },
  { at: 1, ...stand, feet: [0.03, -0.03] },
]);

// Trips forward onto the belly, pushes up through the knees and rises.
const TRIP = clip([
  { at: 0, ...stand, feet: [0.05, -0.05] },
  { at: 0.07, bx: -0.3, hh: AV_HIP - 0.05, hz0: -0.12, cx: -0.2, hx: 0.4, cy: -0.2,
    alx: 0.9, arx: 1.3, alz: -1.1, arz: 0.8, el: 0.5, er: 0.4, wl: 0.4, wr: 0.4,
    ll: 0.5, kl: -0.5, lr: -0.5, kr: -0.9, fl: 0, fr: -0.4, sway: -0.6 },
  { at: 0.18, bx: -0.95, hh: AV_HIP - 0.25, hz0: -0.35, bz: -0.1, cx: 0.1, hx: 0.5,
    ...arms(1.7, 0.55, 0.35, 0, 0.6),
    ll: 0.1, kl: -0.6, lr: -0.35, kr: -1.0, llz: -0.12, lrz: 0.12, fl: -0.4, fr: -0.5, sway: -0.8 },
  { at: 0.28, bx: -1.5, hh: 0.2, hz0: -0.5, cx: 0.08, hx: 0.25, hy: 0.6,
    ...arms(0.1, 2.1, 0.6, -0.6, 0.3),
    ll: -0.05, kl: -0.9, lr: -0.1, kr: -0.5, llz: -0.15, lrz: 0.15, fl: -0.7, fr: -0.7, sway: -0.3 },
  { at: 0.34, bx: -1.4, hh: 0.32, hz0: -0.55, cx: 0.15, hx: 0.4, hy: 0.5,
    ...arms(0.2, 2.0, 0.7, -0.5, 0.3),
    ll: -0.15, kl: -1.1, lr: -0.1, kr: -0.7, llz: -0.15, lrz: 0.15, fl: -0.7, fr: -0.7 },
  { at: 0.41, bx: -1.52, hh: 0.19, hz0: -0.57, cx: 0.05, hx: 0.15, hy: 0.8,
    ...arms(0.05, 1.9, 0.8, -0.7, 0.2),
    ll: 0, kl: -0.3, lr: -0.02, kr: -0.15, llz: -0.16, lrz: 0.16, fl: -0.8, fr: -0.8 },
  { at: 0.52, bx: -1.5, hh: 0.2, hz0: -0.57, cx: 0.1, hx: 0.3, hy: 0.3,
    ...arms(0.6, 1.0, 1.6, 0, 0.8),
    ll: 0.05, kl: -0.4, lr: 0, kr: -0.2, llz: -0.14, lrz: 0.14, fl: -0.8, fr: -0.8 },
  { at: 0.64, bx: -1.2, hh: 0.42, hz0: -0.45, cx: 0.25, hx: 0.6,
    ...arms(1.05, 0.3, 0.25, 0, 1.0),
    ll: 1.1, kl: -1.6, lr: 0.9, kr: -1.5, llz: -0.12, lrz: 0.12, fl: -0.6, fr: -0.6 },
  { at: 0.77, bx: -0.35, hh: 0.55, hz0: -0.2, cx: -0.35, hx: 0.45,
    alx: 0.8, arx: 0.6, alz: -0.3, arz: 0.35, el: 0.5, er: 0.7,
    ll: 1.6, kl: -1.6, lr: 0.45, kr: -1.9, llz: -0.1, lrz: 0.1, fl: 0.3, fr: -0.3 },
  { at: 0.89, bx: -0.08, hh: AV_HIP - 0.22, hz0: -0.05, cx: -0.35, hx: 0.3, feet: [0.12, -0.12],
    ...arms(0.4, 0.4, 0.6), llz: -0.1, lrz: 0.1 },
  { at: 1, ...stand, feet: [0.03, -0.03] },
]);

export const FURY_BURST = 0.46;
const FURY = clip([
  { at: 0, ...stand, feet: [0.03, -0.03] },
  // snap into a wide stance and clench
  { at: 0.08, hh: AV_HIP - 0.12, feet: [0.12, -0.12], llz: -0.2, lrz: 0.2, cx: -0.15, hx: -0.1,
    ...arms(0.35, 0.45, 1.5, 0.3, -0.2) },
  // sink and pull the fists in
  { at: 0.22, hh: AV_HIP - 0.26, feet: [0.14, -0.14], llz: -0.26, lrz: 0.26, cx: -0.4, hx: -0.35, cy: 0.12,
    ...arms(0.55, 0.2, 1.9, 0.55, -0.3), sway: 0.1 },
  { at: 0.34, hh: AV_HIP - 0.3, feet: [0.14, -0.14], llz: -0.28, lrz: 0.28, cx: -0.48, hx: -0.4, cy: -0.1,
    ...arms(0.65, 0.15, 2.0, 0.7, -0.3), sway: 0.15 },
  // anticipation: deepest coil
  { at: 0.43, hh: AV_HIP - 0.38, feet: [0.15, -0.15], llz: -0.3, lrz: 0.3, cx: -0.6, hx: -0.45,
    ...arms(0.8, 0.1, 2.1, 0.8, -0.3), sway: 0.2 },
  // explosion
  { at: 0.49, hh: AV_HIP + 0.45, cx: 0.4, hx: 0.55,
    ...arms(-0.25, 1.15, 0.15, -0.2, -0.5), ...legs(0.05, -0.15, 0.22, -0.8), sway: -1.2 },
  { at: 0.56, hh: AV_HIP + 0.55, cx: 0.3, hx: 0.45,
    ...arms(-0.1, 0.95, 0.5, -0.9, -0.4), ll: 0.25, kl: -0.5, lr: 0.0, kr: -0.2, llz: -0.18, lrz: 0.18, fl: -0.8, fr: -0.8, sway: -1.3 },
  { at: 0.68, hh: AV_HIP + 0.5, cx: 0.22, hx: 0.3,
    ...arms(0.05, 0.85, 0.9, -1.2, -0.4), ll: 0.15, kl: -0.35, lr: 0.2, kr: -0.45, llz: -0.18, lrz: 0.18, fl: -0.8, fr: -0.8, sway: -1.2 },
  // drop into a heavy power stance
  { at: 0.77, hh: AV_HIP - 0.3, feet: [0.16, -0.16], llz: -0.28, lrz: 0.28, cx: -0.35, hx: 0.2,
    ...arms(0.2, 0.7, 1.3, 0.2, -0.2), sway: -0.4 },
  { at: 0.85, hh: AV_HIP - 0.16, feet: [0.16, -0.16], llz: -0.24, lrz: 0.24, cx: -0.05, hx: 0.05, cy: 0.2, hy: -0.15,
    alx: 0.3, alz: -0.6, el: 1.6, elz: 0.2, arx: 1.1, arz: 0.35, er: 1.2, erz: -0.3, wl: -0.2, wr: -0.2, sway: -0.6 },
  // launch
  { at: 0.93, bx: -0.2, hh: AV_HIP - 0.25, feet: [0.25, -0.3, -0.3], llz: -0.1, lrz: 0.1, cx: -0.45, hx: 0.5,
    alx: 0.9, arx: -0.7, alz: -0.2, arz: 0.2, el: 1.4, er: 1.2, sway: -0.9 },
  { at: 1, bx: -0.1, hh: AV_HIP - 0.08, feet: [0.3, -0.3], cx: -0.32, hx: 0.3,
    alx: -0.8, arx: 0.8, alz: -0.12, arz: 0.12, el: 1.4, er: 1.4, sway: -0.8 },
]);

function computePose(pose: Pose, t: number, sp: number) {
  Object.assign(T, BASE);
  switch (pose) {
    case "idle": {
      const br = Math.sin(t * 2.2);
      const shift = Math.sin(t * 0.6);
      T.px = shift * 0.02;
      T.py = -0.015 + br * 0.004;
      T.cx = br * 0.025;
      T.hipZ = shift * 0.04;
      T.cz = -shift * 0.06;
      T.alz = -0.2 - br * 0.02;
      T.arz = 0.2 + br * 0.02;
      T.alx = 0.08 + br * 0.03; T.arx = 0.08 - br * 0.03;
      T.el = 0.3 + br * 0.04; T.er = 0.32 - br * 0.04;
      T.elz = 0.12; T.erz = -0.12;
      T.llz = 0.03; T.lrz = -0.03;
      T.wl = T.wr = 0.1;
      T.hz = Math.sin(t * 0.9) * 0.05;
      T.hy = Math.sin(t * 0.45) * 0.22;
      T.hx = Math.sin(t * 0.7) * 0.03;
      const d = HIP - ANKLE + T.py;
      [T.ll, T.kl, T.fl] = legIK(0.02, d - pos01(-shift) * 0.01, 0);
      [T.lr, T.kr, T.fr] = legIK(-0.02, d - pos01(shift) * 0.01, 0);
      break;
    }
    case "brace": {
      const w = Math.sin(t * 12);
      T.py = -0.12;
      const d = HIP - ANKLE + T.py;
      [T.ll, T.kl, T.fl] = legIK(0.1, d, 0);
      [T.lr, T.kr, T.fr] = legIK(-0.1, d, 0);
      T.llz = -0.12; T.lrz = 0.12;
      T.cx = -0.25; T.hx = -0.15;
      T.alz = -0.7 + w * 0.08; T.arz = 0.7 - w * 0.08;
      T.alx = T.arx = 0.4; T.el = T.er = 0.7;
      break;
    }
    case "run": runCycle(t, sp, false); break;
    case "dash": runCycle(t, 1.2, true); break;
    case "jump": {
      // sp is vertical velocity: +1 takeoff, -1 falling
      const up = clamp(sp, 0, 1), dn = clamp(-sp, 0, 1);
      const w = Math.sin(t * 8);
      T.ll = lerp(0.35, 1.15, up) + w * 0.08 * dn;
      T.kl = -lerp(0.55, 1.5, up);
      T.lr = lerp(0.0, -0.4, up) - w * 0.08 * dn;
      T.kr = -lerp(0.45, 0.8, up);
      T.fl = -0.2; T.fr = -0.45;
      T.alx = lerp(0.35, -0.5, up);
      T.arx = lerp(0.35, 1.7, up);
      T.alz = -lerp(1.25, 0.5, up) + w * 0.12 * dn;
      T.arz = lerp(1.25, 0.4, up) - w * 0.12 * dn;
      T.el = lerp(0.45, 0.8, up); T.er = lerp(0.45, 0.6, up);
      T.elz = -0.4 * dn; T.erz = 0.4 * dn;
      T.wl = T.wr = 0.25 * dn;
      T.cx = lerp(0.05, -0.15, up);
      T.cy = 0.2 * up; T.hy = -0.15 * up;
      T.hx = -0.15 * dn;
      T.sway = -0.3 - dn * 0.7;
      break;
    }
    case "fall": {
      const w = Math.sin(t * 9), v = Math.sin(t * 5.3);
      T.ll = 0.5 + w * 0.15; T.kl = -0.8 - v * 0.15; T.fl = -0.15;
      T.lr = 0.1 - w * 0.15; T.kr = -0.55 + v * 0.15; T.fr = -0.25;
      T.llz = -0.1; T.lrz = 0.1;
      T.alz = -1.25 + w * 0.15; T.arz = 1.25 - w * 0.15;
      T.alx = 0.35 + v * 0.15; T.arx = 0.35 - v * 0.15;
      T.el = T.er = 0.5;
      T.elz = -0.5; T.erz = 0.5;
      T.wl = T.wr = 0.3;
      T.cx = -0.08; T.hx = -0.25;
      T.bz = v * 0.05;
      T.sway = -1.0;
      break;
    }
    case "land": {
      T.py = -0.18;
      const d = HIP - ANKLE + T.py;
      [T.ll, T.kl, T.fl] = legIK(0.08, d, 0);
      [T.lr, T.kr, T.fr] = legIK(-0.06, d, 0);
      T.cx = -0.35; T.hx = 0.28;
      T.alx = T.arx = 0.6; T.alz = -0.45; T.arz = 0.45; T.el = T.er = 0.6;
      break;
    }
    case "fury": {
      sample(FURY, t);
      const sec = t * 3.5;
      const charge = sm(clamp(t / FURY_BURST, 0, 1)) * (t < FURY_BURST ? 1 : 0);
      const roar = t >= FURY_BURST ? 1 - sm(clamp((t - 0.7) / 0.1, 0, 1)) : 0;
      const jit = Math.sin(sec * 61) * 0.6 + Math.sin(sec * 43 + 1) * 0.4;
      const jit2 = Math.sin(sec * 53 + 2);
      const amp = charge * 0.05 + roar * 0.025;
      T.px = jit * amp * 0.4;
      T.cz += jit * amp;
      T.cx += jit2 * amp * 0.5;
      T.alz += jit * amp; T.arz -= jit2 * amp;
      T.el += jit2 * amp * 1.5; T.er -= jit * amp * 1.5;
      T.hz += jit2 * amp;
      // breathing pulse while charging and floating
      const pulse = Math.sin(sec * 9);
      T.cx += pulse * 0.03 * charge;
      let h = F.hh + Math.sin(sec * 5) * 0.04 * roar;
      if (t < FURY_BURST) h -= Math.abs(pulse) * 0.01 * charge;
      T.sway += Math.sin(sec * 18) * 0.12 * (charge + roar);
      anchorHips(h, F.hz0);
      break;
    }
    case "super": {
      const w = Math.sin(t * 10) * 0.06;
      pivot(-0.55);
      T.arx = 2.9; T.arz = 0.15; T.er = 0.1;
      T.alx = -0.4; T.alz = -0.3; T.el = 0.3;
      T.ll = 0.6 + w; T.kl = -1.1;
      T.lr = -0.3 - w; T.kr = -0.3;
      T.fl = T.fr = -0.5;
      T.cx = 0.1; T.hx = 0.45;
      T.sway = -1.1;
      break;
    }
    case "exit": {
      // startled hop out of the hatch
      const w = Math.sin(t * 14);
      T.alz = -2.3 + w * 0.2; T.arz = 2.3 - w * 0.2;
      T.alx = T.arx = 0.3;
      T.el = 0.5 + w * 0.2; T.er = 0.5 - w * 0.2;
      T.ll = 0.7 + w * 0.3; T.kl = -1.0;
      T.lr = 0.2 - w * 0.3; T.kr = -0.7;
      T.fl = T.fr = -0.4;
      T.cx = 0.12; T.hx = 0.2;
      T.bz = w * 0.06;
      T.sway = -0.8;
      break;
    }
    case "glide": {
      // upright float: arms out for balance, legs gently pedalling
      const f = Math.sin(t * 3.2), g = Math.sin(t * 4.6 + 1);
      T.bx = -0.12 + f * 0.04;
      T.bz = g * 0.06;
      T.cx = 0.06 + f * 0.03;
      T.cy = g * 0.08;
      T.hx = -0.12;
      T.hy = Math.sin(t * 0.9) * 0.25;
      T.alz = -1.55 + f * 0.18; T.arz = 1.55 - f * 0.18;
      T.alx = 0.25 + g * 0.12; T.arx = 0.25 - g * 0.12;
      T.el = 0.35 + g * 0.1; T.er = 0.35 - g * 0.1;
      T.elz = -0.45; T.erz = 0.45;
      T.wl = 0.25 + f * 0.15; T.wr = 0.25 - f * 0.15;
      T.ll = 0.6 + f * 0.35; T.kl = -1.0 - f * 0.3;
      T.lr = 0.6 - f * 0.35; T.kr = -1.0 + f * 0.3;
      T.llz = -0.14; T.lrz = 0.14;
      T.fl = T.fr = -0.4;
      T.sway = -1.1 + Math.sin(t * 12) * 0.1;
      break;
    }
    case "dive": {
      // spinning drop: t is the spin angle, arms raised overhead
      T.by = t;
      const w = Math.sin(t * 2) * 0.06;
      T.alz = -2.75 + w; T.arz = 2.75 - w;
      T.alx = T.arx = 0.15;
      T.el = T.er = 0.15;
      T.elz = -0.2; T.erz = 0.2;
      T.wl = T.wr = -0.1;
      T.ll = 0.05; T.lr = 0.35;
      T.kl = -0.05; T.kr = -0.7;
      T.llz = 0.03; T.lrz = -0.03;
      T.fl = T.fr = -0.8;
      T.cx = 0.05; T.hx = 0.1;
      T.sway = -1.2;
      break;
    }
    case "flip": {
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      pivot(-e * TAU);
      const tuck = Math.sin(Math.min(1, t) * Math.PI);
      T.ll = T.lr = 0.6 + tuck * 1.0;
      T.kl = T.kr = -(0.6 + tuck * 1.4);
      T.alx = T.arx = 0.8 + tuck * 0.5;
      T.el = T.er = 0.9;
      T.cx = -0.3 * tuck;
      T.hx = -0.3 * tuck;
      T.fl = T.fr = -0.4;
      break;
    }
    case "hit":
    case "trip": {
      // t in [0,1]: impact, fall, bounce, lie dazed, get back up
      sample(pose === "trip" ? TRIP : KNOCKDOWN, t);
      const flail = Math.sin(clamp(t / 0.3, 0, 1) * Math.PI);
      const w = Math.sin(t * 70);
      T.alx += w * 0.25 * flail; T.arx -= w * 0.25 * flail;
      T.ll += w * 0.15 * flail; T.lr -= w * 0.15 * flail;
      // limbs keep settling after the impact
      const settle = t > 0.27 && t < 0.6 ? Math.exp(-(t - 0.27) * 12) * Math.sin((t - 0.27) * 60) : 0;
      T.kl -= settle * 0.2; T.kr += settle * 0.15;
      T.el += settle * 0.2; T.er += settle * 0.15;
      T.hx += settle * 0.12;
      // shake the dizziness off while getting up
      const daze = Math.sin(clamp((t - 0.6) / 0.3, 0, 1) * Math.PI);
      T.hy += Math.sin(t * 55) * 0.3 * daze;
      T.hz += Math.sin(t * 40) * 0.08 * daze;
      anchorHips(F.hh, F.hz0);
      break;
    }
    case "knock": {
      const w = Math.sin(t * 16), v = Math.sin(t * 11 + 1);
      T.bx = 0.55 + v * 0.08;
      T.bz = w * 0.08;
      T.cx = 0.15 + v * 0.1;
      T.hx = 0.2 - v * 0.15;
      T.alx = 0.9 + w * 0.4; T.arx = 0.9 - w * 0.4;
      T.alz = -1.3 + v * 0.2; T.arz = 1.3 - v * 0.2;
      T.el = 0.5 + v * 0.2; T.er = 0.5 - v * 0.2;
      T.wl = T.wr = 0.4;
      T.ll = 0.8 + w * 0.3; T.kl = -0.7 - v * 0.2;
      T.lr = 0.4 - w * 0.3; T.kr = -0.8 + v * 0.2;
      T.llz = -0.15; T.lrz = 0.15;
      T.fl = T.fr = -0.3;
      T.sway = -0.8;
      anchorHips(AV_HIP, 0);
      break;
    }
    case "cheer": {
      const j = Math.abs(Math.sin(t * 5));
      T.py = j * 0.25;
      T.alz = -2.5 + Math.sin(t * 10) * 0.2;
      T.arz = 2.5 - Math.sin(t * 10) * 0.2;
      T.el = T.er = 0.3;
      T.wl = T.wr = Math.sin(t * 10) * 0.4;
      T.ll = T.lr = 0.2 * (1 - j);
      T.kl = T.kr = -0.4 * (1 - j) - 0.1;
      T.fl = T.fr = -0.3 * j;
      T.hx = 0.15;
      break;
    }
    case "tired": {
      const b = Math.sin(t * 7);
      T.py = -0.12;
      const d = HIP - ANKLE + T.py;
      [T.ll, T.kl, T.fl] = legIK(0.05, d, 0);
      [T.lr, T.kr, T.fr] = legIK(-0.05, d, 0);
      T.cx = -0.75 + b * 0.06;
      T.hx = 0.3 + b * 0.05;
      T.alx = T.arx = 0.9; T.alz = -0.1; T.arz = 0.1;
      T.el = T.er = 0.2;
      break;
    }
    case "stun": {
      const w = Math.sin(t * 5);
      T.bz = w * 0.1;
      T.cx = 0.1;
      T.hz = Math.sin(t * 6) * 0.25;
      T.hx = 0.15;
      T.alz = -0.25; T.arz = 0.25;
      T.el = T.er = 0.1;
      break;
    }
    case "spin": {
      T.by = t * Math.PI * 4;
      T.alz = -1.2; T.arz = 1.2;
      T.el = T.er = 0.3;
      T.cx = 0.15;
      break;
    }
    case "sad":
      T.hx = -0.45;
      T.cx = -0.25;
      T.el = T.er = 0.1;
      T.alz = -0.05; T.arz = 0.05;
      break;
  }
}

const BLEND: Partial<Record<Pose, number>> = { glide: 0.3, dive: 0.12, exit: 0.15, fall: 0.3, land: 0.06, jump: 0.12, hit: 0.05, trip: 0.05, knock: 0.08, flip: 0.05, fury: 0.12 };

export function animateRunner(r: Runner, pose: Pose, t: number, speed01 = 1, dt = 1 / 60, lean = 0) {
  const cyclic = pose === "run" || pose === "dash";
  if (cyclic) r.gait += (speed01 - r.gait) * (1 - Math.exp(-dt * 8));
  computePose(pose, t, cyclic ? r.gait : speed01);

  if (cyclic) {
    // lean into acceleration and absorb landings
    T.cx -= r.accel * 0.15;
    T.hx += r.accel * 0.1;
    if (r.land > 0) {
      T.py -= r.land * 0.1;
      T.cx -= r.land * 0.15;
      T.ll += r.land * 0.25; T.lr += r.land * 0.25;
      T.kl -= r.land * 0.5; T.kr -= r.land * 0.5;
      T.fl += r.land * 0.25; T.fr += r.land * 0.25;
    }
  }
  if (cyclic || pose === "idle" || pose === "jump") {
    T.hy += r.turn * 0.5;
    T.cy += r.turn * 0.2;
  }

  const C = r.cur;
  if (pose !== r.pose) {
    if (r.pose === "flip") { C.bx = 0; C.py = 0; C.pz = 0; }
    if (r.pose === "spin") C.by = 0;
    if (r.pose === "dive") C.by = Math.atan2(Math.sin(C.by), Math.cos(C.by));
    const sameGait = cyclic && (r.pose === "run" || r.pose === "dash");
    r.pose = pose;
    if (!sameGait) {
      Object.assign(r.from, C);
      r.blend = 0;
    }
  }
  r.blend = Math.min(1, r.blend + dt / (BLEND[pose] ?? 0.18));
  const w = sm(r.blend);
  if (cyclic || pose === "flip" || pose === "fury" || pose === "spin" || pose === "dive" || pose === "hit" || pose === "trip") {
    for (const key of KEYS) C[key] = lerp(r.from[key], T[key], w);
    if (pose === "flip") { C.bx = T.bx; C.py = T.py; C.pz = T.pz; }
    if (pose === "spin" || pose === "dive") C.by = T.by;
  } else {
    const k = 1 - Math.exp(-dt * 18);
    for (const key of KEYS) {
      const target = lerp(r.from[key], T[key], w);
      C[key] += (target - C[key]) * (w < 1 ? 1 : k);
    }
  }

  r.lean += (lean - r.lean) * (1 - Math.exp(-dt * 8));
  r.squash -= r.squash * (1 - Math.exp(-dt * 10));

  r.body.rotation.set(C.bx, C.by, C.bz + r.lean);
  r.body.position.set(C.px, C.py, C.pz);
  r.body.scale.set(1 + r.squash * 0.2, 1 - r.squash * 0.4, 1 + r.squash * 0.2);
  r.hips.rotation.set(C.hipX, C.hipY, C.hipZ);
  r.chest.rotation.set(C.cx, C.cy, C.cz + r.lean * 0.4);
  r.armL.rotation.set(C.alx, C.aly, C.alz);
  r.armR.rotation.set(C.arx, C.ary, C.arz);
  r.foreL.rotation.set(C.el, 0, C.elz);
  r.foreR.rotation.set(C.er, 0, C.erz);
  r.handL.rotation.x = C.wl;
  r.handR.rotation.x = C.wr;
  r.legL.rotation.set(C.ll, -C.hipY * 0.7, C.llz - C.hipZ);
  r.legR.rotation.set(C.lr, -C.hipY * 0.7, C.lrz - C.hipZ);
  r.shinL.rotation.x = C.kl;
  r.shinR.rotation.x = C.kr;
  r.footL.rotation.x = C.fl;
  r.footR.rotation.x = C.fr;
  r.head.rotation.set(C.hx, C.hy, C.hz);

  // springy secondary motion for hair, capes and ears
  const y = r.root.position.y, yaw = r.root.rotation.y;
  const vy = dt > 0 ? (y - r.lastY) / dt : 0;
  let dyaw = yaw - r.lastYaw;
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  r.lastY = y; r.lastYaw = yaw;
  const lift = clamp(-vy * 0.04, -0.6, 0.6);
  const side = clamp(dt > 0 ? (dyaw / dt) * 0.08 : 0, -0.5, 0.5) - r.lean;
  const h = Math.min(dt, 1 / 30);
  r.tails.forEach((tl, i) => {
    const s = r.springs[i];
    const target = C.sway + lift;
    s.v += ((target - s.a) * 120 - s.v * 11) * h;
    s.a += s.v * h;
    s.sv += ((side - s.s) * 90 - s.sv * 10) * h;
    s.s += s.sv * h;
    tl.rotation.set(s.a, 0, s.s);
  });

  const now = performance.now() / 1000 + r.seed;
  const flap = Math.sin(now * (pose === "idle" ? 3 : 11)) * 0.35;
  for (const wg of r.wings) wg.rotation.y = (wg.userData.side as number) * (-0.4 + flap);
  const blink = now % 3.6;
  const ey = pose === "hit" || pose === "tired" ? 0.2 : pose === "stun" ? 0.45 : blink < 0.12 ? 0.1 : 1;
  for (const e of r.eyes) e.scale.y = ey;
  driveAvatar(r, pose, t, dt, blink < 0.12 ? 1 : 0);
  if (r.aura.visible) (r.aura.material as THREE.ShaderMaterial).uniforms.time.value = now;
}

const Z = new THREE.Vector3(0, 0, 1);
const HANG_L = new THREE.Quaternion().setFromAxisAngle(Z, Math.PI / 2);
const HANG_R = new THREE.Quaternion().setFromAxisAngle(Z, -Math.PI / 2);
const UNHANG_L = HANG_L.clone().invert();
const UNHANG_R = HANG_R.clone().invert();
const EXPR: Partial<Record<Pose, [string, number]>> = {
  cheer: ["joy", 1], super: ["joy", 0.8], fury: ["angry", 1], dash: ["angry", 0.35], hit: ["a", 1], trip: ["a", 1], knock: ["a", 1],
  sad: ["sorrow", 1], tired: ["sorrow", 0.8], stun: ["sorrow", 0.6], idle: ["fun", 0.3], glide: ["fun", 0.6], dive: ["joy", 0.8],
};

/** Copies the driver joints onto the avatar skeleton, which rests in a T-pose. */
function driveAvatar(r: Runner, pose: Pose, t: number, dt: number, blink: number) {
  const a = r.avatar;
  const b = a.bone;
  b("hips").quaternion.copy(r.hips.quaternion);
  b("spine").quaternion.copy(r.chest.quaternion);
  b("head").quaternion.copy(r.head.quaternion);
  b("leftUpperLeg").quaternion.copy(r.legL.quaternion);
  b("rightUpperLeg").quaternion.copy(r.legR.quaternion);
  b("leftLowerLeg").quaternion.copy(r.shinL.quaternion);
  b("rightLowerLeg").quaternion.copy(r.shinR.quaternion);
  b("leftFoot").quaternion.copy(r.footL.quaternion);
  b("rightFoot").quaternion.copy(r.footR.quaternion);
  b("leftUpperArm").quaternion.copy(r.armL.quaternion).multiply(HANG_L);
  b("rightUpperArm").quaternion.copy(r.armR.quaternion).multiply(HANG_R);
  b("leftLowerArm").quaternion.copy(UNHANG_L).multiply(r.foreL.quaternion).multiply(HANG_L);
  b("rightLowerArm").quaternion.copy(UNHANG_R).multiply(r.foreR.quaternion).multiply(HANG_R);
  b("leftHand").quaternion.copy(UNHANG_L).multiply(r.handL.quaternion).multiply(HANG_L);
  b("rightHand").quaternion.copy(UNHANG_R).multiply(r.handR.quaternion).multiply(HANG_R);

  const curl = pose === "run" || pose === "dash" || pose === "fury" ? 1.6 : pose === "cheer" || pose === "glide" ? 0.1 : 0.5;
  for (const f of a.fingers) f.bone.rotation.z = f.side * f.k * curl;

  const e = EXPR[pose];
  if (pose === "hit" || pose === "trip") {
    if (t < 0.3) setFace(a, "a", 1, 0);
    else if (t < 0.62) setFace(a, "sorrow", 1, 1);
    else setFace(a, "sorrow", 1 - sm(clamp((t - 0.62) / 0.38, 0, 1)), 0.3);
  } else if (pose === "fury") {
    if (t < FURY_BURST) setFace(a, "angry", 0.5 + 0.5 * (t / FURY_BURST), 0.4);
    else if (t < 0.72) setFace(a, "a", 1, 0);
    else setFace(a, "angry", 1, 0);
  } else setFace(a, e?.[0] ?? null, e?.[1] ?? 0, e?.[0] === "joy" ? 0 : blink);
  updateSprings(a, r.root, dt);
}
