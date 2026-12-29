import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { PowerId } from "./data";

const MODELS = [
  "chicken", "ghost", "penguin", "pig", "bee", "dragon", "octopus", "octo2", "dog", "slime", "bunny", "cat", "bat", "chaser",
  "chick", "mole", "tray", "bucket", "cloud", "shield", "lock", "honey", "present", "doll", "potion", "trophy", "mushroom",
  "bomb", "thunder", "gem", "star", "n1", "n2", "n3", "cannon", "witch", "knight",
] as const;
type ModelId = (typeof MODELS)[number];

const HIDE = new Set(["1H_Sword_Offhand", "Rectangle_Shield", "Round_Shield", "Spike_Shield", "2H_Sword", "Spellbook", "Spellbook_open", "1H_Wand"]);
const RECOLOR: Partial<Record<ModelId, Record<string, number>>> = {
  dragon: { Main: 0xef4444, Wings: 0xb91c1c, Belly: 0xfde68a, Claws: 0xfff7ed, Eyes: 0x111827 },
  slime: { Body: 0x4ade80 },
  bee: { Main: 0xfacc15 },
  star: { Gold: 0xffd23f },
  thunder: { Gold: 0xffe14d },
  gem: { Gem_Blue: 0x38bdf8 },
  n1: { White: 0x9a3412 }, n2: { White: 0x1e3a8a }, n3: { White: 0x431407 },
};

interface Template { scene: THREE.Group; clip: THREE.AnimationClip | null; box: THREE.Box3 }
const templates = new Map<ModelId, Template>();
const icons = new Map<string, THREE.Texture>();
let loading: Promise<void> | null = null;

let rampTex: THREE.DataTexture | null = null;
function ramp() {
  if (!rampTex) {
    const n = 32, d = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const s = THREE.MathUtils.smoothstep(i / (n - 1), 0.3, 0.6);
      const v = 0.62 + s * 0.38;
      d.set([255 * v, 255 * v * (0.95 + s * 0.05), 255 * Math.min(1, v * (1.08 - s * 0.08)), 255], i * 4);
    }
    rampTex = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
    rampTex.minFilter = rampTex.magFilter = THREE.LinearFilter;
    rampTex.needsUpdate = true;
  }
  return rampTex;
}

function toonMat(color: THREE.Color, map: THREE.Texture | null, vertexColors = false) {
  const m = new THREE.MeshToonMaterial({ color, map, vertexColors, gradientMap: ramp() });
  // a little self light and rim so props stay vivid in dark maps
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      float rim = 1.0 - max(dot(normalize(vViewPosition), normal), 0.0);
      outgoingLight += diffuseColor.rgb * 0.18 + vec3(1.0, 0.97, 0.92) * pow(rim, 3.0) * 0.35;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "item-toon";
  return m;
}

export function loadItems() {
  if (!loading) {
    const loader = new GLTFLoader();
    const tex = new THREE.TextureLoader();
    loading = Promise.all([
      ...MODELS.map(async (id) => {
        const gltf = await loader.loadAsync(`/items/${id}.glb`);
        const scene = gltf.scene;
        const drop: THREE.Object3D[] = [];
        const mats = new Map<THREE.Material, THREE.Material>();
        scene.traverse((o) => {
          if (HIDE.has(o.name)) { drop.push(o); return; }
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const conv = (src: THREE.Material) => {
            let out = mats.get(src);
            if (!out) {
              const s = src as THREE.MeshStandardMaterial;
              const over = RECOLOR[id]?.[s.name];
              out = toonMat(over !== undefined ? new THREE.Color(over) : s.color.clone(), s.map, s.vertexColors);
              out.name = s.name;
              mats.set(src, out);
              s.dispose();
            }
            return out;
          };
          m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
          m.castShadow = true;
          if ((m as THREE.SkinnedMesh).isSkinnedMesh) m.frustumCulled = false;
        });
        drop.forEach((o) => o.removeFromParent());
        const clip = gltf.animations.find((a) => /^idle$/i.test(a.name)) ?? gltf.animations[0] ?? null;
        if (clip) {
          const mx = new THREE.AnimationMixer(scene);
          mx.clipAction(clip).play();
          mx.update(0);
        }
        scene.updateMatrixWorld(true);
        templates.set(id, { scene, clip, box: new THREE.Box3().setFromObject(scene, true) });
      }),
      ...["fairy", "shoes", "shield"].map(async (k) => {
        const t = await tex.loadAsync(`/icons/${k}.webp`);
        t.colorSpace = THREE.SRGBColorSpace;
        icons.set(k, t);
      }),
    ]).then(() => undefined);
  }
  return loading;
}

interface Anim { root: THREE.Object3D; mixer: THREE.AnimationMixer | null; tick?: (t: number) => void; seed: number }

/** CC0 models for race items, pets and the survival chaser. */
export class ItemKit {
  private res: { dispose(): void }[] = [];
  private anims: Anim[] = [];
  private podiumGeo: THREE.BufferGeometry[] = [];
  private time = 0;
  private ball = this.own(new THREE.SphereGeometry(1, 24, 16));
  private box = this.own(new THREE.BoxGeometry(2, 2, 2));
  private cyl = this.own(new THREE.CylinderGeometry(1, 1, 2, 32));
  private ring = this.own(new THREE.TorusGeometry(1, 0.06, 8, 48));
  private glow = new Map<number, THREE.Material>();
  private tinted = new Map<string, THREE.Material>();
  private sprites = new Map<string, THREE.SpriteMaterial>();
  private bubble = this.own(new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(0x7dd3fc) } },
    vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 p = modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-p.xyz); gl_Position=projectionMatrix*p; }",
    fragmentShader: "uniform vec3 color; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0-abs(dot(normalize(vN),normalize(vV))); float h = smoothstep(0.93,0.97,dot(normalize(vN),normalize(vec3(-0.5,0.6,0.6)))); gl_FragColor=vec4(mix(color,vec3(1.0),h), clamp(pow(f,2.2)*0.85+0.06+h*0.8,0.0,1.0)); }",
    transparent: true, depthWrite: false,
  }));
  private haloTex = this.own(this.makeHalo());
  private halos = new Map<number, THREE.SpriteMaterial>();
  private capHalf = this.own(new THREE.LatheGeometry([
    ...Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI / 2; return new THREE.Vector2(Math.sin(a) * 0.34, 0.18 + Math.cos(a) * 0.34); }),
    new THREE.Vector2(0.34, 0),
  ], 24));
  private capBand = this.own(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 24));
  private capMat = this.own(new THREE.MeshPhongMaterial({ color: 0x2f80ff, emissive: 0x0b2f8a, shininess: 140, specular: 0xffffff }));
  private capMat2 = this.own(new THREE.MeshPhongMaterial({ color: 0xffffff, emissive: 0x3a3a4a, shininess: 140 }));
  private capMat3 = this.own(new THREE.MeshPhongMaterial({ color: 0xa855f7, emissive: 0x4c1d95, shininess: 140, specular: 0xffffff }));
  private gold = this.own(new THREE.MeshPhongMaterial({ color: 0xffc93c, emissive: 0x6b4400, shininess: 120, specular: 0xfff2b0 }));

  private makeHalo() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,0.9)");
    r.addColorStop(0.35, "rgba(255,255,255,0.35)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private own<T extends { dispose(): void }>(o: T) { this.res.push(o); return o; }

  private g(color: number, opacity = 1) {
    const key = color * 10 + Math.round(opacity * 9);
    let m = this.glow.get(key);
    if (!m) {
      m = this.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.3), transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
      this.glow.set(key, m);
    }
    return m;
  }

  private solid(color: number) {
    const key = `solid${color}`;
    let m = this.tinted.get(key);
    if (!m) { m = this.own(toonMat(new THREE.Color(color), null)); this.tinted.set(key, m); }
    return m;
  }

  private add(p: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    p.add(m);
    return m;
  }

  private halo(p: THREE.Object3D, color: number, x: number, y: number, z: number, size: number) {
    let m = this.halos.get(color);
    if (!m) {
      m = this.own(new THREE.SpriteMaterial({ map: this.haloTex, color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.halos.set(color, m);
    }
    const s = new THREE.Sprite(m);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    p.add(s);
    return s;
  }

  private icon(p: THREE.Object3D, key: string, x: number, y: number, z: number, size: number) {
    let m = this.sprites.get(key);
    if (!m) {
      m = this.own(new THREE.SpriteMaterial({ map: icons.get(key)!, transparent: true, depthWrite: false }));
      this.sprites.set(key, m);
    }
    const s = new THREE.Sprite(m);
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    p.add(s);
    return s;
  }

  private floorRing(p: THREE.Object3D, color: number, r: number) {
    this.add(p, this.cyl, this.g(color, 0.3), 0, 0.05, 0, r, 0.03, r);
    this.add(p, this.ring, this.g(color, 0.8), 0, 0.1, 0, r).rotation.x = Math.PI / 2;
  }

  /**
   * Places a model facing -Z. `size` is the largest dimension unless `byHeight`.
   * The origin is the model center, or its base when `base` is set.
   */
  private model(p: THREE.Object3D, id: ModelId, size: number, o: { x?: number; y?: number; z?: number; base?: boolean; byHeight?: boolean; tint?: number; opacity?: number; yaw?: number; speed?: number; glow?: number } = {}) {
    const t = templates.get(id)!;
    const inst = t.clip ? cloneSkinned(t.scene) : t.scene.clone();
    const dim = t.box.getSize(new THREE.Vector3());
    const c = t.box.getCenter(new THREE.Vector3());
    const k = size / (o.byHeight ? dim.y : Math.max(dim.x, dim.y, dim.z));
    const wrap = new THREE.Group();
    wrap.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
    wrap.rotation.y = Math.PI + (o.yaw ?? 0);
    const inner = new THREE.Group();
    inner.scale.setScalar(k);
    inner.position.set(-c.x * k, -(o.base ? t.box.min.y : c.y) * k, -c.z * k);
    inner.add(inst);
    wrap.add(inner);
    p.add(wrap);
    if (o.tint !== undefined || o.opacity !== undefined || o.glow !== undefined) {
      inst.traverse((n) => {
        const m = n as THREE.Mesh;
        if (!m.isMesh) return;
        const conv = (src: THREE.Material) => {
          const key = `${src.uuid}:${o.tint}:${o.opacity}:${o.glow}`;
          let out = this.tinted.get(key);
          if (!out) {
            const s = src as THREE.MeshToonMaterial;
            const col = s.color.clone();
            if (o.tint !== undefined) col.multiply(new THREE.Color(o.tint));
            const mat = toonMat(col, s.map, s.vertexColors);
            if (o.glow !== undefined) { mat.emissive.set(o.glow); mat.emissiveMap = s.map; }
            if (o.opacity !== undefined) { mat.transparent = true; mat.opacity = o.opacity; }
            out = this.own(mat);
            this.tinted.set(key, out);
          }
          return out;
        };
        m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
      });
    }
    if (t.clip) {
      const mixer = new THREE.AnimationMixer(inst);
      const a = mixer.clipAction(t.clip);
      a.timeScale = o.speed ?? 1;
      a.play();
      mixer.update(Math.random() * t.clip.duration);
      this.anims.push({ root: wrap, mixer, seed: 0 });
    }
    return wrap;
  }

  private animate(root: THREE.Object3D, tick: (t: number) => void) {
    this.anims.push({ root, mixer: null, tick, seed: Math.random() * 6 });
  }

  update(dt: number) {
    this.time += dt;
    let n = 0;
    for (const a of this.anims) {
      let top = a.root.parent ?? a.root, shown = true;
      while (top.parent) { if (!top.visible) shown = false; top = top.parent; }
      if (!(top as THREE.Scene).isScene) { a.mixer?.stopAllAction(); continue; }
      this.anims[n++] = a;
      if (!shown) continue;
      a.mixer?.update(dt);
      a.tick?.(this.time + a.seed);
    }
    this.anims.length = n;
  }

  capsule(purple = false) {
    const g = new THREE.Group();
    const c = new THREE.Group();
    c.rotation.z = 0.45;
    g.add(c);
    c.add(new THREE.Mesh(this.capHalf, purple ? this.capMat3 : this.capMat));
    const low = new THREE.Mesh(this.capHalf, this.capMat2);
    low.rotation.x = Math.PI;
    c.add(low, new THREE.Mesh(this.capBand, this.gold));
    const col = purple ? 0xc084fc : 0x60a5fa;
    this.add(g, this.ring, this.g(col, 0.7), 0, 0, 0, 0.8).rotation.x = Math.PI / 2 - 0.35;
    this.add(g, this.ball, this.g(0xffffff), 0.8, 0.27, 0, 0.07);
    this.halo(g, col, 0, 0, 0, 2.1);
    return g;
  }

  jack() {
    const g = new THREE.Group();
    this.floorRing(g, 0xff4d6d, 0.95);
    const m = this.model(g, "present", 1.3, { base: true });
    this.animate(m, (t) => { m.rotation.z = Math.sin(t * 9) * 0.08 * (Math.sin(t * 1.5) > 0 ? 1 : 0); });
    return g;
  }

  mole() {
    const g = new THREE.Group();
    this.add(g, this.ball, this.solid(0x8b5a3c), 0, 0, 0, 0.65, 0.14, 0.65);
    this.model(g, "mole", 1.1, { base: true, y: 0.05, speed: 2 });
    return g;
  }

  mushroom() {
    const g = new THREE.Group();
    this.floorRing(g, 0xc084fc, 0.8);
    const m = this.model(g, "mushroom", 1.15, { base: true });
    this.animate(m, (t) => { m.scale.set(1 + Math.sin(t * 4) * 0.05, 1 - Math.sin(t * 4) * 0.05, 1 + Math.sin(t * 4) * 0.05); });
    return g;
  }

  orb() {
    const g = new THREE.Group();
    this.model(g, "gem", 0.75, { y: 0.7, glow: 0x0e5a8a });
    this.add(g, this.ring, this.g(0xe0f2fe, 0.8), 0, 0.7, 0, 0.55);
    this.halo(g, 0x38bdf8, 0, 0.7, 0, 1.8);
    return g;
  }

  fairy() {
    const g = new THREE.Group();
    const orbit = new THREE.Group();
    g.add(orbit);
    this.icon(orbit, "fairy", 0.9, 0, 0, 0.9);
    this.halo(orbit, 0xfde68a, 0.9, 0, 0, 1.8);
    this.model(orbit, "star", 0.3, { x: -0.9, y: -0.3, glow: 0x8a6a00 });
    this.model(orbit, "star", 0.22, { z: 0.9, y: 0.2, glow: 0x8a6a00 });
    return g;
  }

  shoes() {
    const g = new THREE.Group();
    this.icon(g, "shoes", 0, 0, 0, 0.8);
    this.halo(g, 0xff4d6d, 0, 0, 0, 1.6);
    return g;
  }

  potion() {
    const g = new THREE.Group();
    this.model(g, "potion", 0.7, { x: 0.8 });
    this.halo(g, 0x4ade80, 0.8, 0, 0, 1.4);
    return g;
  }

  cannon() {
    const g = new THREE.Group();
    this.model(g, "cannon", 2.2, { base: true, yaw: -Math.PI / 2 });
    return g;
  }

  knight() {
    const g = new THREE.Group();
    this.model(g, "knight", 1.9, { base: true, byHeight: true, x: 1.6, z: 0.2, tint: 0xa5b4fc, glow: 0x6366f1, opacity: 0.65 });
    this.add(g, this.ball, this.bubble, 0, 1.1, 0, 1.0, 1.3, 1.0);
    return g;
  }

  animal(kind: number) {
    const g = new THREE.Group();
    const id = (["dog", "pig", "bunny", "cat"] as const)[kind] ?? "dog";
    this.model(g, id, 1.3, { base: true, speed: 2 });
    return g;
  }

  podium() {
    const g = new THREE.Group();
    const cols = [0xc98a12, 0x7f8ea3, 0xa65a12];
    ([[0, 1.6, "n1"], [-2.6, 1.1, "n2"], [2.6, 0.7, "n3"]] as const).forEach(([x, h, n], i) => {
      const geo = this.podiumGeo[i] ??= this.own(new RoundedBoxGeometry(2.4, h, 2.2, 3, 0.12));
      const b = new THREE.Mesh(geo, this.solid(cols[i]));
      b.position.set(x, h / 2, 0);
      b.castShadow = b.receiveShadow = true;
      g.add(b);
      this.add(g, this.box, this.solid(0xb8c0cc), x, h + 0.02, 0, 1.22, 0.04, 1.12);
      this.model(g, n, Math.min(0.8, h * 0.7), { x, y: h / 2, z: 1.13, byHeight: true, yaw: Math.PI });
    });
    this.model(g, "trophy", 1.1, { x: 4.6, base: true, yaw: Math.PI });
    return g;
  }

  shield() {
    const g = new THREE.Group();
    this.add(g, this.ball, this.bubble, 0, 1.1, 0, 1.0, 1.3, 1.0);
    const orbit = new THREE.Group();
    g.add(orbit);
    this.icon(orbit, "shield", 1.15, 1.8, 0, 0.75);
    this.model(orbit, "shield", 0.7, { x: -1.15, y: 1.1, yaw: Math.PI / 2 });
    this.animate(orbit, (t) => { orbit.rotation.y = t * 2; });
    return g;
  }

  tray() {
    const g = new THREE.Group();
    this.model(g, "tray", 1.5, { tint: 0xdbeafe });
    this.add(g, this.ring, this.gold, 0, 0.02, 0, 0.72, 0.72, 0.6).rotation.x = Math.PI / 2;
    return g;
  }

  bucket(worn = false) {
    const g = new THREE.Group();
    const m = this.model(g, "bucket", worn ? 0.8 : 1.1, { tint: 0xc7d7ff });
    if (worn) m.rotation.z = Math.PI;
    return g;
  }

  hive() {
    const g = new THREE.Group();
    this.floorRing(g, 0xfbbf24, 0.85);
    this.model(g, "honey", 1.1, { base: true });
    const swarm = new THREE.Group();
    swarm.position.y = 1.4;
    g.add(swarm);
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI;
      this.model(swarm, "bee", 0.7, { x: Math.cos(a) * 0.65, y: i * 0.25, z: Math.sin(a) * 0.65, yaw: -a + Math.PI, speed: 2 });
    }
    this.animate(swarm, (t) => { swarm.rotation.y = t * 3; });
    return g;
  }

  cloud() {
    const g = new THREE.Group();
    this.model(g, "cloud", 2.0, { tint: 0x7b84b0 });
    const b = this.model(g, "thunder", 0.9, { y: -1.15, glow: 0xffb000 });
    this.animate(b, (t) => { b.visible = Math.sin(t * 14) > -0.3; });
    return g;
  }

  bolt() {
    const g = new THREE.Group();
    this.model(g, "thunder", 4.2, { base: true, byHeight: true, glow: 0xffc000 });
    this.halo(g, 0xffe14d, 0, 1.5, 0, 5);
    return g;
  }

  zone(color: number, r: number) {
    const g = new THREE.Group();
    this.add(g, this.cyl, this.g(color, 0.25), 0, 0.4, 0, r, 0.4, r);
    this.add(g, this.ring, this.g(color), 0, 0.1, 0, r, r, 0.4).rotation.x = Math.PI / 2;
    this.add(g, this.ring, this.g(0xff6ec7, 0.8), 0, 0.15, 0, r * 0.6, r * 0.6, 0.4).rotation.x = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.model(g, "star", 0.45, { x: Math.cos(a) * r * 0.8, y: 0.8 + (i % 2) * 0.5, z: Math.sin(a) * r * 0.8, yaw: -a, glow: 0x6b5000 });
    }
    return g;
  }

  projectile(id: PowerId) {
    const g = new THREE.Group();
    switch (id) {
      case "tray": return this.tray();
      case "chicken": this.model(g, "chicken", 1.2, { speed: 3 }); break;
      case "bomb":
        this.model(g, "bomb", 0.85, { tint: 0xff9ad5 });
        this.add(g, this.ring, this.g(0x7dffcf), 0, 0, 0, 0.6);
        this.halo(g, 0xff6ec7, 0, 0, 0, 1.6);
        break;
      case "lock":
        this.model(g, "lock", 0.8);
        this.halo(g, 0xfbbf24, 0, 0, 0, 1.4);
        break;
      case "ghost": this.model(g, "ghost", 1.0, { opacity: 0.9, glow: 0x333355 }); break;
      case "ghosts":
        this.model(g, "ghost", 1.1, { tint: 0xff8a8a, glow: 0x661111 });
        this.halo(g, 0xff4d4d, 0, 0, 0, 1.8);
        break;
      case "octopus":
      case "octo2": {
        const m = id === "octopus" ? this.model(g, "octo2", 1.9, { tint: 0xffb0d0 }) : this.model(g, "octopus", 1.8, { speed: 2 });
        this.animate(m, (t) => { m.rotation.z = Math.sin(t * 8) * 0.15; });
        const r = this.add(g, this.ring, this.g(0xfff27a), 0, 0, 0, 1.2);
        r.rotation.x = Math.PI / 2;
        this.animate(r, (t) => { r.rotation.y = t * 4; r.rotation.x = Math.PI / 2 + Math.sin(t * 3) * 0.4; });
        this.halo(g, 0xfde047, 0, 0, 0, 3);
        break;
      }
      case "penguin": this.model(g, "penguin", 1.1, { speed: 3 }); break;
      case "witch": {
        this.model(g, "witch", 2.4, { byHeight: true, y: 0.6, speed: 2 });
        this.model(g, "bat", 1.2, { x: 1.5, y: 1.2, speed: 2 });
        this.model(g, "bat", 1.0, { x: -1.5, y: 0.8, speed: 2 });
        this.halo(g, 0xa855f7, 0, 0.5, 0, 4);
        break;
      }
      case "curse":
        this.model(g, "doll", 0.9, { tint: 0xd8b4fe });
        this.add(g, this.ring, this.g(0xa855f7), 0, 0, 0, 0.6);
        this.halo(g, 0xa855f7, 0, 0, 0, 1.6);
        break;
      default:
        this.model(g, "star", 0.6);
    }
    return g;
  }

  pet(kind: string) {
    const g = new THREE.Group();
    const id = (["chick", "slime", "ghost", "dragon"] as const).find((k) => k === kind);
    if (!id) return g;
    const m = this.model(g, id, id === "dragon" ? 0.75 : 0.5, { speed: 1.5 });
    if (id === "slime") this.animate(m, (t) => { const s = Math.sin(t * 6) * 0.08; m.scale.set(1 + s, 1 - s, 1 + s); });
    if (id === "dragon") this.animate(m, (t) => { m.scale.x = 1 + Math.sin(t * 10) * 0.12; });
    return g;
  }

  chaser() {
    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);
    this.model(body, "chaser", 11, { base: true, speed: 1.5, glow: 0x553333 });
    this.halo(body, 0xc084fc, 0, 5, 1, 16);
    // danger line on the ground marking the catch range
    this.add(g, this.cyl, this.g(0xc084fc, 0.3), 0, 0.15, -2, 7, 0.1, 5);
    this.add(g, this.box, this.g(0xe879f9), 0, 0.3, -4, 7, 0.12, 0.2);
    return g;
  }

  dispose() {
    this.anims.forEach((a) => a.mixer?.stopAllAction());
    this.anims = [];
    this.res.forEach((r) => r.dispose());
  }
}

type Table = [PowerId, number][];
const SET1: Table[] = [
  [["shield", 3], ["hive", 3], ["bucket", 2.5], ["jack", 2.5], ["potion", 1.5], ["bomb", 1]],
  [["potion", 3], ["chicken", 3], ["tray", 2.5], ["bomb", 2.5], ["shield", 1.5], ["hive", 1], ["jack", 1], ["octo2", 1]],
  [["potion", 2.5], ["octopus", 2.5], ["octo2", 2], ["bomb", 2], ["chicken", 1.5], ["tray", 1], ["shoes", 1.2]],
  [["shoes", 3.5], ["curse", 3], ["octopus", 2], ["potion", 1]],
];
const SET2: Table[] = [
  [["knight", 3], ["mole", 3], ["mushroom", 3], ["witch", 1]],
  [["lock", 2.5], ["ghost", 2], ["penguin", 2.5], ["witch", 2], ["knight", 1.5], ["mole", 1], ["mushroom", 1], ["cloud", 1]],
  [["cannon", 2.5], ["cloud", 2.5], ["witch", 2], ["fairy", 1.5], ["penguin", 1.5], ["lock", 1], ["ghost", 1]],
  [["fairy", 3.5], ["ghosts", 3], ["cannon", 2.5], ["cloud", 1.5]],
];

/** Rank-weighted item roll. k = 0 for first place, 1 for last. */
export function rollPower(k: number, set2 = false): PowerId {
  const i = k < 0.15 ? 0 : k < 0.5 ? 1 : k < 0.99 ? 2 : 3;
  const table = (set2 ? SET2 : SET1)[i];
  let r = Math.random() * table.reduce((a, [, w]) => a + w, 0);
  for (const [id, w] of table) if ((r -= w) <= 0) return id;
  return table[0][0];
}
