import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { AVATARS, type ColorKey, type HairStyle, type Look } from "./data";

interface SpringDef { kind: string; stiff: number; drag: number; grav: number; bones: string[] }
interface Meta { bones: Record<string, string>; springs: SpringDef[] }

interface Template {
  scene: THREE.Group;
  meta: Meta;
  lum: Map<string, number>;
  hip: number;
  head: THREE.Vector3;
  face: THREE.Box3;
  eye: THREE.Vector3;
  chest: THREE.Vector3;
  shoulder: THREE.Vector3;
  top: number;
}

const templates = new Map<string, Template>();
let loading: Promise<void> | null = null;

function luminance(tex: THREE.Texture) {
  const img = tex.image as CanvasImageSource;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let sum = 0, n = 0;
  const col = new THREE.Color();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    sum += col.r * 0.2126 + col.g * 0.7152 + col.b * 0.0722;
    n++;
  }
  return n ? Math.max(0.02, sum / n) : 0.5;
}

function prepare(gltf: GLTF): Template {
  const scene = gltf.scene;
  const meta = scene.userData as Meta;
  scene.updateMatrixWorld(true);
  const at = (k: string) => scene.getObjectByName(meta.bones[k])!.getWorldPosition(new THREE.Vector3());
  const lum = new Map<string, number>();
  const face = new THREE.Box3();
  let top = 0;
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat.map && !lum.has(mat.name)) lum.set(mat.name, luminance(mat.map));
    m.geometry.computeBoundingBox();
    const bb = m.geometry.boundingBox!;
    top = Math.max(top, bb.max.y);
    if (/Face_00_SKIN/.test(mat.name)) {
      // bounds of the vertices actually used by this primitive
      const pos = m.geometry.attributes.position, idx = m.geometry.index!;
      const v = new THREE.Vector3();
      for (let i = 0; i < idx.count; i++) face.expandByPoint(v.fromBufferAttribute(pos, idx.getX(i)));
    }
  });
  return {
    scene, meta, lum, face, top,
    hip: at("leftUpperLeg").y,
    head: at("head"),
    eye: at("leftEye"),
    chest: at("upperChest"),
    shoulder: at("leftUpperArm"),
  };
}

export function loadAvatars() {
  if (!loading) {
    const loader = new GLTFLoader();
    loading = Promise.all(Object.values(AVATARS).map(async (a) => {
      if (templates.has(a.file)) return;
      const gltf = await loader.loadAsync(`/models/${a.file}.glb`);
      templates.set(a.file, prepare(gltf));
    })).then(() => undefined);
  }
  return loading;
}

export function disposeAvatars() {
  for (const t of templates.values()) {
    t.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
  }
  templates.clear();
  loading = null;
}

let rampTex: THREE.DataTexture | null = null;
function toonRamp() {
  if (!rampTex) {
    const n = 32, data = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const s = THREE.MathUtils.smoothstep(i / (n - 1), 0.35, 0.55);
      const v = 0.62 + s * 0.26;
      data.set([255 * v, 255 * v * (0.93 + s * 0.07), 255 * v * (0.97 + s * 0.03), 255], i * 4);
    }
    rampTex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
    rampTex.minFilter = rampTex.magFilter = THREE.LinearFilter;
    rampTex.needsUpdate = true;
  }
  return rampTex;
}

function region(name: string): ColorKey | null {
  if (/HAIR|FaceBrow/.test(name)) return "hair";
  if (/SKIN/.test(name)) return "skin";
  if (/Shoes/.test(name)) return "shoes";
  if (/Bottoms|Accessory/.test(name)) return "accent";
  if (/CLOTH/.test(name)) return "outfit";
  return null;
}

function makeMaterial(src: THREE.MeshStandardMaterial, lum: number, dye: number | null, metal = false) {
  const blend = src.transparent;
  const base = new THREE.Color().setRGB(src.color.r, src.color.g, src.color.b, THREE.SRGBColorSpace);
  const mat = new THREE.MeshToonMaterial({
    name: src.name,
    map: src.map,
    color: base,
    gradientMap: toonRamp(),
    transparent: blend,
    alphaTest: blend ? 0.02 : src.alphaTest,
    depthWrite: !blend,
    side: src.side,
  });
  // keep faces bright under the scene lighting
  mat.emissive.copy(base);
  mat.emissiveMap = src.map;
  mat.emissiveIntensity = /EYE|FACE/.test(src.name) ? 0.2 : 0.04;
  if (dye !== null) {
    const tint = new THREE.Color(dye);
    const strength = /SKIN/.test(src.name) ? 0.75 : 0.92;
    const avg = lum * (base.r * 0.2126 + base.g * 0.7152 + base.b * 0.0722);
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.dye = { value: tint };
      sh.uniforms.dyeAvg = { value: Math.max(0.01, avg) };
      sh.fragmentShader = "uniform vec3 dye; uniform float dyeAvg;\n" + sh.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
          float dl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / dyeAvg;
          vec3 dyed = dye * clamp(${metal ? "0.45 + dl * 0.7" : "0.25 + dl * 0.75"}, 0.15, 1.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, dyed, ${strength.toFixed(2)});`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          totalEmissiveRadiance = diffuseColor.rgb * 0.04;`);
    };
    mat.customProgramCacheKey = () => `dye${strength}${metal}`;
  }
  return mat;
}

const WEAR_TINT: Record<string, { top: number; bottom: number; metal?: boolean } | undefined> = {
  hoodie: { top: 0x3f7fd8, bottom: 0x2f3a55 },
  dress: { top: 0xff8fb8, bottom: 0xfff0f5 },
  robe: { top: 0x6d4cff, bottom: 0x2a1f5c },
  armor: { top: 0xc9d1e0, bottom: 0x7b8499, metal: true },
};

interface Joint { bone: THREE.Object3D; axis: THREE.Vector3; len: number; cur: THREE.Vector3; prev: THREE.Vector3; stiff: number; drag: number; grav: number }

export interface Avatar {
  root: THREE.Object3D;
  scale: number;
  bone: (k: string) => THREE.Object3D;
  face: THREE.SkinnedMesh[];
  joints: Joint[];
  mats: THREE.Material[];
  skeletons: THREE.Skeleton[];
  headAnchor: THREE.Group;
  backAnchor: THREE.Group;
  eyeY: number;
  last: THREE.Vector3;
  ready: boolean;
  fingers: { bone: THREE.Object3D; side: number; k: number }[];
}

export function createAvatar(look: Look, hipHeight: number): Avatar {
  const def = AVATARS[look.style as HairStyle] ?? AVATARS.bob;
  const t = templates.get(def.file)!;
  const root = cloneSkinned(t.scene);
  const scale = (hipHeight / t.hip) * 1.1;
  const byName = new Map<string, THREE.Object3D>();
  root.traverse((o) => byName.set(o.name, o));
  const bones = new Map(Object.entries(t.meta.bones).map(([k, n]) => [k, byName.get(n)!]));
  const bone = (k: string) => bones.get(k)!;
  const mats: THREE.Material[] = [];
  const face: THREE.SkinnedMesh[] = [];
  const skeletons = new Set<THREE.Skeleton>();
  const wear = WEAR_TINT[look.wear];
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const key = region(src.name);
    let dye: number | null = key && look.dyes?.[key] ? look[key] : null;
    let metal = false;
    if (dye === null && wear && (key === "outfit" || key === "accent")) {
      dye = key === "outfit" ? wear.top : wear.bottom;
      metal = !!wear.metal;
    }
    const mat = makeMaterial(src, t.lum.get(src.name) ?? 0.5, dye, metal);
    mats.push(mat);
    m.material = mat;
    m.frustumCulled = false;
    m.castShadow = !mat.transparent;
    m.renderOrder = mat.transparent ? 2 + ((src.userData.queue as number) ?? 3000) / 10000 : 0;
    if (m.morphTargetDictionary) face.push(m);
    if (m.skeleton) skeletons.add(m.skeleton);
  });

  // anchors use the same local units as the accessory builders
  const headB = bone("head");
  headB.scale.setScalar(1.12);
  const headAnchor = new THREE.Group();
  const fc = t.face.getCenter(new THREE.Vector3());
  const fs = t.face.getSize(new THREE.Vector3());
  headAnchor.position.copy(fc).sub(t.head);
  headAnchor.scale.setScalar((fs.x / 2) / 0.36);
  headB.add(headAnchor);

  const chestB = bone("upperChest");
  const backAnchor = new THREE.Group();
  backAnchor.position.set(0, t.shoulder.y - t.chest.y, 0);
  backAnchor.scale.setScalar(Math.abs(t.shoulder.x) / 0.195);
  chestB.add(backAnchor);

  const joints: Joint[] = [];
  for (const s of t.meta.springs) {
    for (const name of s.bones) {
      let b = byName.get(name);
      let onHead = false;
      for (let p = b?.parent; p; p = p.parent) if (p === headB) { onHead = true; break; }
      while (b && b.children[0]) {
        const c = b.children[0];
        const len = c.position.length();
        if (len > 1e-4) joints.push({
          bone: b, axis: c.position.clone().normalize(), len: len * (onHead ? 1.12 : 1), cur: new THREE.Vector3(), prev: new THREE.Vector3(),
          stiff: s.kind === "Skirt" ? Math.max(1.5, s.stiff) : Math.max(0.8, s.stiff), drag: Math.max(0.3, s.drag), grav: s.grav,
        });
        b = c;
      }
    }
  }

  const fingers: Avatar["fingers"] = [];
  for (const [side, pre] of [[1, "left"], [-1, "right"]] as const) {
    for (const f of ["Index", "Middle", "Ring", "Little"]) {
      for (const [seg, k] of [["Proximal", 0.5], ["Intermediate", 0.6], ["Distal", 0.4]] as const) {
        const b = t.meta.bones[`${pre}${f}${seg}`] && bone(`${pre}${f}${seg}`);
        if (b) fingers.push({ bone: b, side, k });
      }
    }
  }

  root.scale.setScalar(scale);
  return {
    root, scale, bone, face, joints, mats, skeletons: [...skeletons], headAnchor, backAnchor,
    eyeY: (t.head.y + (t.eye.y - t.head.y) * 1.12) * scale, last: new THREE.Vector3(), ready: false, fingers,
  };
}

export function disposeAvatar(a: Avatar) {
  a.mats.forEach((m) => m.dispose());
  a.skeletons.forEach((s) => s.dispose());
}

const q = new THREE.Quaternion();
const pq = new THREE.Quaternion();
const origin = new THREE.Vector3();
const dir = new THREE.Vector3();
const next = new THREE.Vector3();
const inertia = new THREE.Vector3();

export function updateSprings(a: Avatar, world: THREE.Object3D, dt: number) {
  world.updateMatrixWorld(true);
  const p = world.position;
  const reset = !a.ready || p.distanceToSquared(a.last) > 9;
  a.last.copy(p);
  a.ready = true;
  const h = Math.min(dt, 1 / 30);
  for (const j of a.joints) {
    const b = j.bone;
    b.quaternion.identity();
    b.updateMatrixWorld(true);
    b.getWorldPosition(origin);
    b.parent!.getWorldQuaternion(pq);
    dir.copy(j.axis).applyQuaternion(pq);
    const len = j.len * a.scale;
    if (reset) {
      j.cur.copy(origin).addScaledVector(dir, len);
      j.prev.copy(j.cur);
      continue;
    }
    inertia.subVectors(j.cur, j.prev).multiplyScalar(1 - j.drag);
    next.copy(j.cur).add(inertia).addScaledVector(dir, j.stiff * h * a.scale);
    next.y -= j.grav * h;
    next.sub(origin).normalize();
    // limit swing to avoid hair flying through the body
    const d = next.dot(dir);
    if (d < 0.5) next.lerp(dir, 0.5).normalize();
    q.setFromUnitVectors(j.axis, inertia.copy(next).applyQuaternion(pq.invert()));
    b.quaternion.copy(q);
    b.updateMatrixWorld(true);
    j.prev.copy(j.cur);
    j.cur.copy(origin).addScaledVector(next, len);
  }
}

export function setFace(a: Avatar, expr: string | null, amount: number, blink: number) {
  for (const m of a.face) {
    const dict = m.morphTargetDictionary!, inf = m.morphTargetInfluences!;
    for (const k in dict) inf[dict[k]] = k === expr ? amount : k === "blink" ? blink : 0;
  }
}
