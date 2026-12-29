import * as THREE from "three";

const MAX = 1500;

function softTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.4, "rgba(255,255,255,0.7)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Particles {
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 4);
  private size = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private max = new Float32Array(MAX);
  private base = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private cursor = 0;
  private points: THREE.Points;
  private tex = softTexture();
  private mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("rgba", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { map: { value: this.tex }, scale: { value: 400 } },
      vertexShader: `
        attribute vec4 rgba; attribute float size; uniform float scale; varying vec4 vC;
        void main(){ vC = rgba; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = size*scale/max(0.1,-mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `
        uniform sampler2D map; varying vec4 vC;
        void main(){ float a = texture2D(map, gl_PointCoord).a*vC.a; if(a<0.01) discard; gl_FragColor = vec4(vC.rgb, a);
        #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  setScale(h: number) { this.mat.uniforms.scale.value = h * 0.9; }

  emit(at: THREE.Vector3, color: number, n: number, speed = 3, size = 0.35, life = 0.6, gravity = 6, inherit?: THREE.Vector3) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (i + 1) % MAX;
      const j = i * 3;
      this.pos[j] = at.x + (Math.random() - 0.5) * 0.2;
      this.pos[j + 1] = at.y + (Math.random() - 0.5) * 0.2;
      this.pos[j + 2] = at.z + (Math.random() - 0.5) * 0.2;
      this.vel[j] = (Math.random() - 0.5) * speed + (inherit?.x ?? 0);
      this.vel[j + 1] = Math.random() * speed + (inherit?.y ?? 0);
      this.vel[j + 2] = (Math.random() - 0.5) * speed + (inherit?.z ?? 0);
      this.col.set([c.r, c.g, c.b, 1], i * 4);
      this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.6);
      this.base[i] = size * (0.7 + Math.random() * 0.6);
      this.grav[i] = gravity;
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-2 * dt);
      this.vel[j] *= drag; this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      this.col[i * 4 + 3] = k;
      this.size[i] = this.base[i] * (0.4 + k * 0.6);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.rgba.needsUpdate = a.size.needsUpdate = true;
  }

  clear() { this.life.fill(0); this.size.fill(0); }

  dispose() {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}
