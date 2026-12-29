import * as THREE from "three";

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
`;

/** A soft glowing ribbon that follows a point. */
class Ribbon {
  mesh: THREE.Mesh;
  private n = 16;
  private pts: THREE.Vector3[] = [];
  private pos: Float32Array;
  private mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Object3D, private width: number, private vertical: boolean) {
    this.pos = new Float32Array(this.n * 6);
    const uv = new Float32Array(this.n * 4);
    const idx: number[] = [];
    for (let i = 0; i < this.n; i++) {
      const u = i / (this.n - 1);
      uv.set([u, 0, u, 1], i * 4);
      if (i < this.n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { color: { value: new THREE.Color() }, core: { value: new THREE.Color(1, 1, 1) }, strength: { value: 0 }, time: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform vec3 color; uniform vec3 core; uniform float strength; uniform float time; varying vec2 vUv; ${NOISE}
        void main(){
          float e = 1.-abs(vUv.y*2.-1.);
          float tail = pow(max(1.-vUv.x,0.), 1.6) * smoothstep(0., .06, vUv.x);
          float flow = .65 + .35*noise(vec2(vUv.x*10.-time*14., vUv.y*3.));
          float glow = e*e*tail*flow;
          vec3 c = mix(color, core, smoothstep(.6, 1., e)*.6) * glow * strength * 1.7;
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }

  update(at: THREE.Vector3, strength: number, color: THREE.Color, time: number, scale: number) {
    if (!this.pts.length) this.pts.push(at.clone());
    // resample at fixed spacing so the ribbon length is frame-rate independent
    let d = this.pts[0].distanceTo(at);
    if (d > 8) { this.pts = [at.clone()]; d = 0; }
    while (d >= 0.25) {
      const next = this.pts[0].clone().lerp(at, 0.25 / d);
      this.pts.unshift(next);
      if (this.pts.length > this.n) this.pts.pop();
      d -= 0.25;
    }
    this.mesh.visible = strength > 0.02;
    if (!this.mesh.visible) return;
    const u = this.mat.uniforms;
    u.color.value.copy(color);
    u.strength.value = strength;
    u.time.value = time;
    for (let i = 0; i < this.n; i++) {
      const p = i === 0 ? at : this.pts[Math.min(i, this.pts.length - 1)];
      const k = 1 - i / (this.n - 1);
      const h = this.width * scale * (0.15 + 0.85 * k);
      const j = i * 6;
      if (this.vertical) {
        this.pos[j] = p.x; this.pos[j + 1] = p.y - h; this.pos[j + 2] = p.z;
        this.pos[j + 3] = p.x; this.pos[j + 4] = p.y + h; this.pos[j + 5] = p.z;
      } else {
        const q = this.pts[Math.min(i + 1, this.pts.length - 1)];
        const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz);
        const nx = l > 1e-4 ? (-dz / l) * h : h, nz = l > 1e-4 ? (dx / l) * h : 0;
        this.pos[j] = p.x - nx; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z - nz;
        this.pos[j + 3] = p.x + nx; this.pos[j + 4] = p.y; this.pos[j + 5] = p.z + nz;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }

  reset() { this.pts = []; this.mesh.visible = false; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}

let shared: { shell: THREE.BufferGeometry; disc: THREE.BufferGeometry; streak: THREE.BufferGeometry } | null = null;
function geos() {
  if (!shared) {
    // open cone along +Z: narrow at the front, flaring behind the runner
    const shell = new THREE.CylinderGeometry(1.05, 0.55, 3.2, 32, 8, true).rotateX(Math.PI / 2).translate(0, 0, 1.0);
    const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const streak = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    shared = { shell, disc, streak };
  }
  return shared;
}
export function disposeDashShared() {
  if (!shared) return;
  Object.values(shared).forEach((g) => g.dispose());
  shared = null;
}

/** Per-runner dash aura: ribbons, a wind shell and streaking speed lines. */
export class SpeedFx {
  private group = new THREE.Group();
  private ribbons: Ribbon[];
  private shell: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private floor: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lines: THREE.InstancedMesh;
  private lineMat: THREE.ShaderMaterial;
  private seeds: { a: number; r: number; z: number; len: number; sp: number }[] = [];
  private strength = 0;
  private color = new THREE.Color();
  private time = Math.random() * 10;
  private tmp = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();

  constructor(scene: THREE.Scene, private detail: boolean) {
    const g = geos();
    this.ribbons = detail
      ? [new Ribbon(scene, 0.22, false), new Ribbon(scene, 0.22, false), new Ribbon(scene, 0.3, true), new Ribbon(scene, 0.3, true)]
      : [new Ribbon(scene, 0.3, false), new Ribbon(scene, 0.25, true)];
    const uni = () => ({ color: { value: this.color }, strength: { value: 0 }, time: { value: 0 } });
    this.shell = new THREE.Mesh(g.shell, new THREE.ShaderMaterial({
      ...additive, uniforms: uni(),
      vertexShader: "varying vec2 vUv; varying float vF; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vF=abs(dot(normalize(normalMatrix*normal), normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }",
      fragmentShader: `uniform vec3 color; uniform float strength; uniform float time; varying vec2 vUv; varying float vF; ${NOISE}
        void main(){
          float along = 1.-vUv.y;
          float n = noise(vec2(vUv.x*28., along*2.5-time*9.));
          float streak = smoothstep(.55, .95, n);
          float fade = smoothstep(0., .25, along) * (1.-smoothstep(.45, 1., along));
          float rim = .35 + .65*(1.-vF);
          gl_FragColor = vec4(mix(color, vec3(1.), streak*.3) * (streak*.8 + .05) * fade * rim * strength * 1.1, 1.);
        }`,
    }));
    this.shell.position.y = 1.0;
    this.shell.scale.set(0.85, 1.05, 1);
    this.floor = new THREE.Mesh(g.disc, new THREE.ShaderMaterial({
      ...additive, uniforms: uni(),
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform vec3 color; uniform float strength; uniform float time; varying vec2 vUv;
        void main(){ vec2 d=vUv*2.-1.; float r=length(d); float a=(1.-smoothstep(0.,1.,r)); gl_FragColor=vec4(color*a*a*.35*strength,1.); }`,
    }));
    this.floor.position.set(0, 0.06, 0.4);
    this.floor.scale.set(0.8, 1, 1.2);
    this.lineMat = new THREE.ShaderMaterial({
      ...additive, uniforms: uni(),
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }",
      fragmentShader: `uniform vec3 color; uniform float strength; varying vec2 vUv;
        void main(){ float e=1.-abs(vUv.x*2.-1.); float l=sin(vUv.y*3.14159); gl_FragColor=vec4(mix(color,vec3(1.),.4)*e*e*l*strength*1.1,1.); }`,
    });
    const count = detail ? 18 : 6;
    this.lines = new THREE.InstancedMesh(g.streak, this.lineMat, count);
    for (let i = 0; i < count; i++) this.seeds.push({ a: Math.random() * Math.PI * 2, r: 0.55 + Math.random() * 0.7, z: Math.random() * 3, len: 0.8 + Math.random() * 1.4, sp: 8 + Math.random() * 8 });
    for (const o of [this.shell, this.floor, this.lines]) { o.frustumCulled = false; o.renderOrder = 6; this.group.add(o); }
    this.group.visible = false;
    scene.add(this.group);
  }

  update(root: THREE.Object3D, on: boolean, color: number, power: number, grounded: boolean, dt: number) {
    this.time += dt;
    this.strength += ((on ? power : 0) - this.strength) * (1 - Math.exp(-dt * (on ? 12 : 6)));
    if (on) this.color.set(color);
    const st = this.strength;
    const yaw = root.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    const base = root.position;
    const at = (x: number, y: number, z: number) => this.tmp.set(base.x + x * c + z * s, base.y + y, base.z - x * s + z * c);
    const w = 0.8 + st * 0.4;
    if (this.detail) {
      this.ribbons[0].update(at(-0.22, 0.12, 0.2), st, this.color, this.time, w);
      this.ribbons[1].update(at(0.22, 0.12, 0.2), st, this.color, this.time + 3, w);
      this.ribbons[2].update(at(-0.42, 1.05 + Math.sin(this.time * 9) * 0.08, 0.25), st * 0.8, this.color, this.time + 5, w);
      this.ribbons[3].update(at(0.42, 1.05 + Math.cos(this.time * 9) * 0.08, 0.25), st * 0.8, this.color, this.time + 7, w);
    } else {
      this.ribbons[0].update(at(0, 0.15, 0.2), st * 0.8, this.color, this.time, w);
      this.ribbons[1].update(at(0, 0.9, 0.3), st * 0.5, this.color, this.time + 2, w);
    }
    this.group.visible = st > 0.02;
    if (!this.group.visible) return;
    this.group.position.copy(base);
    this.group.rotation.y = yaw;
    for (const mat of [this.shell.material, this.floor.material, this.lineMat]) {
      mat.uniforms.strength.value = st;
      mat.uniforms.time.value = this.time;
    }
    this.floor.visible = grounded;
    this.shell.scale.z = 0.8 + st * 0.5;
    this.seeds.forEach((l, i) => {
      l.z += l.sp * dt * (0.6 + st * 0.6);
      if (l.z > 3.2) { l.z = -0.8; l.a = Math.random() * Math.PI * 2; }
      this.p.set(Math.cos(l.a) * l.r, 1.0 + Math.sin(l.a) * l.r * 1.1, l.z);
      this.q.setFromAxisAngle(Z, l.a + Math.PI / 2);
      this.s.set(0.05, 1, l.len * (0.7 + st * 0.5));
      this.lines.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    });
    this.lines.instanceMatrix.needsUpdate = true;
  }

  reset() { this.strength = 0; this.group.visible = false; this.ribbons.forEach((r) => r.reset()); }
  dispose() {
    this.ribbons.forEach((r) => r.dispose());
    this.group.removeFromParent();
    this.shell.material.dispose();
    this.floor.material.dispose();
    this.lineMat.dispose();
    this.lines.dispose();
  }
}
const Z = new THREE.Vector3(0, 0, 1);

interface Burst { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; t: number; dur: number; from: number; to: number; kind: "ring" | "flash" | "sonic"; follow: THREE.Object3D | null; off: number }

/** One-shot shockwaves, flashes and sparks. */
export class Bursts {
  private list: Burst[] = [];
  private pool: Burst[] = [];
  private ringGeo = new THREE.RingGeometry(0.78, 1, 64, 1);
  private quad = new THREE.PlaneGeometry(2, 2);
  private sparkN = 600;
  private sparkPos = new Float32Array(this.sparkN * 3);
  private sparkVel = new Float32Array(this.sparkN * 3);
  private sparkCol = new Float32Array(this.sparkN * 3);
  private sparkBase = new Float32Array(this.sparkN * 3);
  private sparkLife = new Float32Array(this.sparkN);
  private sparkMax = new Float32Array(this.sparkN);
  private sparkSize = new Float32Array(this.sparkN);
  private sparkSz0 = new Float32Array(this.sparkN);
  private cursor = 0;
  private sparks: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private c = new THREE.Color();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("col", new THREE.BufferAttribute(this.sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("size", new THREE.BufferAttribute(this.sparkSize, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { scale: { value: 400 } },
      vertexShader: `attribute vec3 col; attribute float size; uniform float scale; varying vec3 vC;
        void main(){ vC=col; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/max(.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 d=gl_PointCoord*2.-1.; float r=length(d);
        float star = max(0., 1.-abs(d.x)*6.)*max(0.,1.-abs(d.y)) + max(0.,1.-abs(d.y)*6.)*max(0.,1.-abs(d.x));
        float a = (1.-smoothstep(0.,1.,r)); gl_FragColor=vec4(vC*(a*a + star*.6), 1.); }`,
    });
    this.sparks = new THREE.Points(g, mat);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 7;
    scene.add(this.sparks);
  }

  setScale(h: number) { this.sparks.material.uniforms.scale.value = h * 0.9; }

  private take(kind: Burst["kind"]) {
    const i = this.pool.findIndex((b) => b.kind === kind);
    if (i >= 0) { const b = this.pool.splice(i, 1)[0]; b.mesh.visible = true; return b; }
    const mat = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { color: { value: new THREE.Color() }, k: { value: 0 } },
      vertexShader: "varying vec2 vP; void main(){ vP=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: kind === "flash"
        ? `uniform vec3 color; uniform float k; varying vec2 vP;
           void main(){ float r=length(vP); float a=(1.-smoothstep(0.,1.,r)); float rays = pow(abs(cos(atan(vP.y,vP.x+1e-5)*4.)), 12.)*(1.-smoothstep(.1,1.,r));
           gl_FragColor=vec4(mix(color, vec3(1.), a*a*.5)*(a*a*a*.7 + rays*.35)*(1.-k)*(1.-k), 1.); }`
        : `uniform vec3 color; uniform float k; varying vec2 vP;
           void main(){ float r=length(vP); float e=smoothstep(.78, .95, r)*(1.-smoothstep(.96, 1., r));
           gl_FragColor=vec4(mix(color, vec3(1.), e*e*.35)*e*(1.-k)*(1.-k)*1.1, 1.); }`,
    });
    const mesh = new THREE.Mesh(kind === "flash" ? this.quad : this.ringGeo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    this.scene.add(mesh);
    return { mesh, t: 0, dur: 1, from: 0, to: 1, kind, follow: null, off: 0 } as Burst;
  }

  private spawn(kind: Burst["kind"], at: THREE.Vector3, color: number, from: number, to: number, dur: number, delay = 0) {
    const b = this.take(kind);
    b.mesh.position.copy(at);
    b.mesh.rotation.set(0, 0, 0);
    b.mesh.material.uniforms.color.value.set(color);
    b.mesh.material.uniforms.k.value = 1;
    b.t = -delay; b.dur = dur; b.from = from; b.to = to;
    b.follow = null;
    this.list.push(b);
    return b;
  }

  /** Expanding ring lying on the ground. */
  shock(at: THREE.Vector3, color: number, size: number, dur = 0.5, delay = 0) {
    const b = this.spawn("ring", at, color, 0.3, size, dur, delay);
    b.mesh.rotation.x = -Math.PI / 2;
  }

  /** Vertical ring facing along the runner's heading. */
  sonic(at: THREE.Vector3, yaw: number, color: number, size: number, dur = 0.4, delay = 0, follow: THREE.Object3D | null = null) {
    const b = this.spawn("sonic", at, color, 0.4, size, dur, delay);
    b.mesh.rotation.y = yaw;
    b.follow = follow;
    b.off = 1;
  }

  flash(at: THREE.Vector3, color: number, size: number, dur = 0.3, follow: THREE.Object3D | null = null) {
    const b = this.spawn("flash", at, color, size * 0.4, size * 0.7, dur);
    b.follow = follow;
    b.off = 1;
  }

  spark(at: THREE.Vector3, color: number, n: number, speed: number, size = 0.25, life = 0.5, dir?: THREE.Vector3, flat = false) {
    this.c.set(color).multiplyScalar(1.2);
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (i + 1) % this.sparkN;
      const j = i * 3;
      this.sparkPos[j] = at.x; this.sparkPos[j + 1] = at.y; this.sparkPos[j + 2] = at.z;
      const a = Math.random() * Math.PI * 2, sp = speed * (0.4 + Math.random() * 0.6);
      this.sparkVel[j] = Math.cos(a) * sp + (dir?.x ?? 0);
      this.sparkVel[j + 1] = (flat ? Math.random() * 0.25 : Math.random()) * speed + (dir?.y ?? 0);
      this.sparkVel[j + 2] = Math.sin(a) * sp + (dir?.z ?? 0);
      this.sparkBase[j] = this.c.r; this.sparkBase[j + 1] = this.c.g; this.sparkBase[j + 2] = this.c.b;
      this.sparkLife[i] = this.sparkMax[i] = life * (0.6 + Math.random() * 0.6);
      this.sparkSz0[i] = size * (0.6 + Math.random() * 0.8);
    }
  }

  update(dt: number) {
    this.list = this.list.filter((b) => {
      b.t += dt;
      if (b.t < 0) { b.mesh.visible = false; return true; }
      b.mesh.visible = true;
      const k = b.t / b.dur;
      if (k >= 1) { b.mesh.visible = false; this.pool.push(b); return false; }
      const e = 1 - Math.pow(1 - k, 3);
      b.mesh.scale.setScalar(b.from + (b.to - b.from) * e);
      b.mesh.material.uniforms.k.value = k;
      if (b.follow) {
        const f = b.follow, yaw = f.rotation.y, back = k * 1.2;
        b.mesh.position.set(f.position.x + Math.sin(yaw) * back, f.position.y + b.off, f.position.z + Math.cos(yaw) * back);
      }
      if (b.kind === "flash") b.mesh.quaternion.copy(this.camera.quaternion);
      return true;
    });
    const drag = Math.exp(-3 * dt);
    for (let i = 0; i < this.sparkN; i++) {
      if (this.sparkLife[i] <= 0) { this.sparkSize[i] = 0; continue; }
      this.sparkLife[i] -= dt;
      const j = i * 3;
      this.sparkVel[j] *= drag; this.sparkVel[j + 1] = this.sparkVel[j + 1] * drag - 4 * dt; this.sparkVel[j + 2] *= drag;
      this.sparkPos[j] += this.sparkVel[j] * dt; this.sparkPos[j + 1] += this.sparkVel[j + 1] * dt; this.sparkPos[j + 2] += this.sparkVel[j + 2] * dt;
      const k = Math.max(0, this.sparkLife[i] / this.sparkMax[i]);
      this.sparkCol[j] = this.sparkBase[j] * k; this.sparkCol[j + 1] = this.sparkBase[j + 1] * k; this.sparkCol[j + 2] = this.sparkBase[j + 2] * k;
      this.sparkSize[i] = this.sparkSz0[i] * (0.3 + k * 0.7);
    }
    const a = this.sparks.geometry.attributes;
    a.position.needsUpdate = a.col.needsUpdate = a.size.needsUpdate = true;
  }

  clear() {
    for (const b of this.list) { b.mesh.visible = false; this.pool.push(b); }
    this.list = [];
    this.sparkLife.fill(0);
    this.sparkSize.fill(0);
  }

  dispose() {
    this.clear();
    for (const b of this.pool) { b.mesh.removeFromParent(); b.mesh.material.dispose(); }
    this.pool = [];
    this.ringGeo.dispose();
    this.quad.dispose();
    this.sparks.removeFromParent();
    this.sparks.geometry.dispose();
    this.sparks.material.dispose();
  }
}

/** Speed lines streaming past the camera. */
export class SpeedLines {
  private n = 48;
  private mesh: THREE.InstancedMesh;
  private mat: THREE.ShaderMaterial;
  private seeds: { a: number; r: number; z: number; len: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private strength = 0;

  constructor(camera: THREE.Camera, scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({
      ...additive, depthTest: false,
      uniforms: { color: { value: new THREE.Color(0xbfe9ff) }, strength: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }",
      fragmentShader: `uniform vec3 color; uniform float strength; varying vec2 vUv;
        void main(){ float e=1.-abs(vUv.x*2.-1.); float l=sin(vUv.y*3.14159); gl_FragColor=vec4(color*e*e*l*strength*.45,1.); }`,
    });
    this.mesh = new THREE.InstancedMesh(geos().streak, this.mat, this.n);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    for (let i = 0; i < this.n; i++) this.seeds.push({ a: Math.random() * Math.PI * 2, r: 4 + Math.random() * 3, z: -Math.random() * 30, len: 1.5 + Math.random() * 2.5 });
    scene.add(camera);
    camera.add(this.mesh);
    this.mesh.visible = false;
  }

  update(level: number, color: number, dt: number) {
    this.strength += (level - this.strength) * (1 - Math.exp(-dt * 6));
    this.mesh.visible = this.strength > 0.02;
    if (!this.mesh.visible) return;
    this.mat.uniforms.strength.value = this.strength;
    if (level > 0) this.mat.uniforms.color.value.set(color).lerp(WHITE, 0.45);
    this.seeds.forEach((l, i) => {
      l.z += dt * (30 + this.strength * 30);
      if (l.z > -2) { l.z = -30; l.a = Math.random() * Math.PI * 2; }
      this.p.set(Math.cos(l.a) * l.r * 1.4, Math.sin(l.a) * l.r, l.z);
      this.q.setFromAxisAngle(Z, l.a + Math.PI / 2);
      this.s.set(0.035, 1, l.len * (0.6 + this.strength * 0.8));
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); this.mat.dispose(); }
}
const WHITE = new THREE.Color(1, 1, 1);
