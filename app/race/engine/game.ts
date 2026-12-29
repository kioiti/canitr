import * as THREE from "three";
import { AVATARS, DEFAULT_LOOK, friendLine, isItemMode, MACROS, type RaceSetup, MAPS, NO_PERKS, POWERS, RIVALS, hex, type CharacterDef, type Outcome, type Perks, type PowerId, type RaceMode, type HudState, type Look, type MapDef, type Phase, type RaceResult, type RacerHud } from "./data";
import { ItemKit, rollPower } from "./items";
import { animateRunner, createRunner, FURY_BURST, disposeRunner, disposeShared, type Runner } from "./character";
import { setFace } from "./avatar";
import { Track, superArc, type Obstacle } from "./track";
import { Sound } from "./audio";
import { Particles } from "./fx";
import { Bursts, SpeedFx, SpeedLines, disposeDashShared } from "./dashfx";
import { buildPlane } from "./props";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

interface Racer {
  def: CharacterDef;
  model: Runner;
  isPlayer: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  speed: number;
  onGround: boolean;
  jumps: number;
  flip: number;
  perks: Perks;
  maxStamina: number;
  furyMax: number;
  stamina: number;
  fury: number;
  furyT: number;
  dashing: boolean;
  boostT: number;
  hitT: number;
  hitMax: number;
  hitKind: "hit" | "trip" | "knock";
  invuln: number;
  runT: number;
  finishTime: number | null;
  lastGroundY: number;
  lane: number;
  skill: number;
  aiDash: boolean;
  aiT: number;
  hitSet: Set<Obstacle>;
  label: HTMLDivElement;
  maxSpeed: number;
  accel: number;
  coyote: number;
  buffer: number;
  trail: SpeedFx;
  boostKind: "land" | "pad";
  ringT: number;
  exhausted: boolean;
  yaw: number;
  dropping: boolean;
  diving: boolean;
  aiDive: boolean;
  twirl: number;
  landDash: number;
  landT: number;
  stepPhase: number;
  lastMove: number;
  furyAnim: number;
  peakY: number;
  landGrace: number;
  flight: { from: THREE.Vector3; to: THREE.Vector3; h: number; t: number; dur: number; off: number } | null;
  rank: number;
  out: boolean;
  tired: number;
  overDash: number;
  stun: number;
  spin: number;
  knock: number;
  stumble: number;
  pushCd: number;
  power: PowerId | null;
  roll: number;
  aiItem: number;
  st: Record<Status, number>;
  trayHp: number;
  fxRoot: THREE.Group;
  fxShown: Map<Status, THREE.Object3D>;
  bubble: HTMLDivElement;
  bubbleT: number;
  team: 0 | 1;
  animal: number;
  moleT: number;
}

type Status = "potion" | "shoes" | "tray" | "lock" | "ghost" | "bucket" | "shield" | "frog" | "curse" | "cloud" | "mole";
const STATUSES: Status[] = ["potion", "shoes", "tray", "lock", "ghost", "bucket", "shield", "frog", "curse", "cloud", "mole"];
const STATUS_LABEL: Record<Status, string> = {
  potion: "대시포션", shoes: "빨간구두", tray: "점프 봉인", lock: "대시 잠김", ghost: "좌우 반전",
  bucket: "양동이", shield: "에어백군", frog: "동물 변신", curse: "부두돌", cloud: "번개 주의!", mole: "두더지",
};
const ANIMALS = ["강아지", "돼지", "토끼", "고양이"];
const ANIMAL_ICONS = ["dog", "pig", "rabbit", "cat"];
const CHEERS = ["같이 가요~", "나이스!", "재밌다!", "끝까지 달려!", "기다려줘~", "오늘 컨디션 최고", "우리 다 같이 골인하자"];
const OUCH = ["앗!", "으악!", "아이고~", "깜짝이야!", "다시 간다!"];
const REPLIES = ["ㅋㅋㅋ 좋아!", "응응!", "같이 가요~", "파이팅!", "나이스!", "오케이!"];
const anyOf = (a: readonly string[]) => a[Math.floor(Math.random() * a.length)];
const RANGE: Partial<Record<PowerId, number>> = { tray: 160, ghost: 120, lock: 120, curse: 120, penguin: 90, chicken: 90, ghosts: 140 };

interface Capsule { pos: THREE.Vector3; mesh: THREE.Object3D; cool: number }
interface Shot { id: PowerId; owner: Racer; target: Racer | null; pos: THREE.Vector3; mesh: THREE.Object3D; life: number; from?: THREE.Vector3; to?: THREE.Vector3; t?: number; hit?: Set<Racer>; orbit?: number; drops?: number }
interface Trap { id: "hive" | "bucket" | "zone" | "jack" | "mole" | "mushroom" | "orb"; owner: Racer; pos: THREE.Vector3; mesh: THREE.Object3D; life: number; age: number }

const LAND_DASH_H = 5;
const FURY_ANIM = 3.5;
const TIRED = 3;

const DROP_H = 70;
const PLANE_Z = 4;

export type Control = "up" | "down" | "left" | "right" | "dash";

const KEYMAP: Record<string, Control> = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  KeyZ: "dash",
};

const baseSpeed = (d: CharacterDef) => 13 + d.stats.speed * 0.4;
const damp = (a: number, b: number, l: number, dt: number) => a + (b - a) * (1 - Math.exp(-l * dt));

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, speed: { value: 0 }, fury: { value: 0 }, kick: { value: 0 }, tint: { value: new THREE.Color(0x60c5ff) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float speed; uniform float fury; uniform float kick; uniform vec3 tint; varying vec2 vUv;
    void main(){
      vec2 d = vUv-0.5; float r = length(d);
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (speed > 0.01) {
        vec3 acc = c; float edge = smoothstep(0.18,0.7,r); float amt = speed*edge*0.05;
        for (int i=1;i<8;i++) acc += texture2D(tDiffuse, vUv - d*amt*float(i)/7.).rgb;
        c = acc/8.;
        float ca = (speed*0.004 + kick*0.008)*edge;
        c.r = mix(c.r, texture2D(tDiffuse, vUv + d*ca).r, 0.6);
        c.b = mix(c.b, texture2D(tDiffuse, vUv - d*ca).b, 0.6);
        c += tint * smoothstep(0.5, 0.95, r) * (speed*0.06 + kick*0.15);
      }
      float l = dot(c, vec3(.299,.587,.114));
      c = mix(vec3(l), c, 1.12);
      c = mix(c, c*vec3(1.15,.9,.85), fury*smoothstep(.25,.75,r));
      c *= 1.-smoothstep(.45,.95,r)*.28;
      gl_FragColor = vec4(c,1.);
    }`,
};

export class RaceGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private sound = new Sound();
  private overlay: HTMLDivElement;
  private raf = 0;
  private last = performance.now();
  private clock = 0;
  private hudT = 0;

  private phase: Phase = "menu";
  private prevPhase: Phase = "racing";
  private track!: Track;
  private map: MapDef = MAPS[0];
  private charDef: CharacterDef = { id: "player", name: "카니", look: DEFAULT_LOOK, stats: { speed: 3, accel: 3, control: 3, power: 3 } };
  private coins = 0;
  private jumpsDone = 0;
  private furies = 0;
  private previewYaw = 0;
  private closeUp = false;
  private racers: Racer[] = [];
  private player!: Racer;
  private preview: Runner | null = null;
  private time = 0;
  private countdown = 0;
  private lastCount = 0;
  private message: HudState["message"] = null;
  private msgT = 0;
  private msgId = 0;
  private finishDelay = 0;
  private controls = new Set<Control>();
  private camPos = new THREE.Vector3(0, 6, 12);
  private camLook = new THREE.Vector3();
  private shake = 0;
  private bursts: Bursts;
  private lines: SpeedLines;
  private kick = 0;
  private cued = false;
  private burstId = 0;
  private burstKind = "";
  private burstT = 0;
  private tmpD = new THREE.Vector3();
  private fx: Particles;
  private composer: EffectComposer;
  private grade: ShaderPass;
  private camY = 0;
  private camX = 0;
  private camRoll = 0;
  private previewRot = 0;
  private tmp = new THREE.Vector3();
  private tmpW = new THREE.Vector3();
  private lookW = new THREE.Vector3();
  private plane: ReturnType<typeof buildPlane>;
  private planeRes: { dispose(): void }[] = [];
  private planeT = 0;
  private portrait = "";
  private dropCam = 0;
  private diveCharge = 0;
  private diveSfx = -1;
  private doorOpen = 0;
  private orbit = 0;
  private orbitT = 0;
  private pitch = 0;
  private pitchT = 0;
  private drag: { id: number; x: number; y: number } | null = null;
  private camKeys = new Set<string>();
  private mode: RaceMode = "item";
  private stompOn = true;
  private items = new ItemKit();
  private capsules: Capsule[] = [];
  private shots: Shot[] = [];
  private traps: Trap[] = [];
  private bolts: { mesh: THREE.Object3D; t: number }[] = [];
  private outcome: Outcome | null = null;
  private endTime = 0;
  private finalT: number | null = null;
  private lastFinal = 0;
  private chaser: THREE.Group | null = null;
  private chaserZ = 0;
  private shiftAt = -1;
  private shiftHeld = false;
  private pets = new Map<Runner, THREE.Object3D>();
  private setup: RaceSetup = { mode: "item", stomp: true, team: false, level: 1, rivals: [] };
  private team = false;
  private log: HudState["chat"] = [];
  private logId = 0;
  private watch: Racer | null = null;
  private podium: THREE.Group | null = null;
  private podiumAt = new THREE.Vector3();
  private podiumT = 0;
  private mini: { x: number; y: number }[] = [];
  private miniMap: (v: THREE.Vector3) => { x: number; y: number } = () => ({ x: 0, y: 0 });
  private talkT = 8;
  private replyT = 0;
  private ouchT = 0;
  private halfSaid = false;

  constructor(private host: HTMLElement, private onHud: (s: HudState) => void, private onFinish: (r: RaceResult) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const c = this.renderer.domElement;
    c.style.cssText = "display:block;width:100%;height:100%;touch-action:none;";
    host.appendChild(c);
    this.overlay = document.createElement("div");
    this.overlay.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;";
    host.appendChild(this.overlay);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(600, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, sunC: { value: new THREE.Color(0xfff2d0) }, sunK: { value: 1 } },
        vertexShader: "varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform vec3 sunC; uniform float sunK; varying vec3 vP;
          void main(){
            vec3 d = normalize(vP);
            float h = clamp(d.y*1.7, 0., 1.);
            vec3 c = mix(bottom, top, pow(h, 0.7));
            float s = max(dot(d, normalize(vec3(-0.35, 0.32, -1.))), 0.);
            c += sunC * (pow(s, 12.)*0.12 + pow(s, 120.)*0.15 + smoothstep(0.9985, 0.999, s)*0.5) * sunK;
            c = mix(c, bottom*0.92, clamp(-d.y*3., 0., 1.));
            gl_FragColor = vec4(c, 1.);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.scene.add(this.sky);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8877aa, 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 100 });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    const rim = new THREE.DirectionalLight(0xcfe0ff, 0.8);
    rim.position.set(-10, 8, -15);
    this.scene.add(rim);

    this.fx = new Particles(this.scene);
    this.bursts = new Bursts(this.scene, this.camera);
    this.lines = new SpeedLines(this.camera, this.scene);
    this.plane = buildPlane((o) => { this.planeRes.push(o); return o; });
    this.plane.group.visible = false;
    this.scene.add(this.plane.group);
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.4, 1.15));
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());

    this.loadMap(this.map);
    this.setPlayer(this.charDef);
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("pointerdown", this.onAnyInput, true);
    window.addEventListener("keydown", this.onAnyInput, true);
    window.addEventListener("keyup", this.onKeyUp);
    c.addEventListener("pointerdown", this.onDragStart);
    c.addEventListener("pointermove", this.onDragMove);
    c.addEventListener("lostpointercapture", this.onDragEnd);
    c.addEventListener("dblclick", this.resetOrbit);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.emit();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- API ----------

  setPlayer(def: CharacterDef) {
    const changed = !this.preview || JSON.stringify(def.look) !== JSON.stringify(this.charDef.look);
    this.charDef = def;
    if (changed) this.setPreview(def.look);
  }

  setPreview(look: Look) {
    if (this.preview) this.removeModel(this.preview);
    this.preview = createRunner(look);
    this.addPet(this.preview, look);
    this.preview.root.position.set(0, 0, 2);
    this.preview.root.visible = this.phase === "menu";
    this.scene.add(this.preview.root);
  }

  setCloseUp(on: boolean) {
    this.closeUp = on;
  }

  rotatePreview(d: number) {
    this.previewYaw += d;
  }

  selectMap(id: string) {
    const m = MAPS.find((x) => x.id === id) ?? MAPS[0];
    if (m !== this.map) this.loadMap(m);
    this.emit();
  }

  setSetup(s: RaceSetup) {
    this.setup = s;
    this.mode = s.mode;
    this.stompOn = s.stomp;
    this.team = s.team && s.mode !== "solo" && s.mode !== "survival";
  }

  private ally(a: Racer, b: Racer) {
    return a === b || (this.team && a.team === b.team);
  }

  private note(who: string, text: string, sys = false) {
    this.log = [...this.log.slice(-5), { id: ++this.logId, who, text, sys }];
  }

  private announce(text: string) {
    if (this.sound.muted || typeof speechSynthesis === "undefined") return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "en-US";
      u.rate = 1.15;
      u.pitch = 1.3;
      u.volume = 0.6;
      speechSynthesis.speak(u);
    } catch { /* voice is optional */ }
  }

  spectate() {
    if (this.phase !== "racing" || !this.player.out) return;
    const live = this.ranking().filter((r) => !r.out && r.finishTime === null);
    if (!live.length) return;
    const i = this.watch ? live.indexOf(this.watch) : -1;
    this.follow(live[(i + 1) % live.length]);
    this.emit();
  }

  private follow(r: Racer) {
    this.watch = r;
    this.camX = this.watch.pos.x;
    this.camY = this.watch.pos.y;
    this.camPos.set(this.watch.pos.x, this.watch.pos.y + 3, this.watch.pos.z + 6);
    this.camLook.set(this.watch.pos.x, this.watch.pos.y + 1.5, this.watch.pos.z - 8);
  }

  finishNow() {
    if (this.phase === "racing" && this.outcome !== null) this.toFinished();
  }

  private addPet(r: Runner, look: Look) {
    if (!look.pet || look.pet === "none") return;
    const p = this.items.pet(look.pet);
    p.position.set(0.65, 1.9, 0.2);
    r.root.add(p);
    this.pets.set(r, p);
  }

  private bobPet(r: Runner) {
    const p = this.pets.get(r);
    if (!p) return;
    const t = this.clock + r.seed;
    p.position.set(0.65 + Math.sin(t * 1.3) * 0.1, 1.9 + Math.sin(t * 3) * 0.1, 0.25);
    p.rotation.y = Math.sin(t * 0.8) * 0.5;
  }

  start() {
    this.sound.unlock();
    this.clearRace();
    if (this.preview) this.preview.root.visible = false;
    this.track.resetCoins();
    this.coins = this.jumpsDone = this.furies = 0;
    const ch = this.map.chapter;
    const picked = this.setup.rivals.map((id) => RIVALS.find((r) => r.id === id)).filter((r): r is CharacterDef => !!r);
    const pool = picked.length ? picked : [...RIVALS].sort(() => Math.random() - 0.5).slice(0, 7);
    const others = (this.mode === "solo" ? [] : pool.slice(0, 7)).map((rv) => {
      const bonus = Math.floor((ch - 1) * 0.8);
      const st = { ...rv.stats };
      for (const k of Object.keys(st) as (keyof typeof st)[]) st[k] = Math.min(15, st[k] + bonus);
      const lv = ch - 1;
      return { ...rv, stats: st, perks: { gauge: lv * 15, furyDur: lv * 3, furyGain: lv * 3, thrust: lv * 3, dashSpeed: lv } };
    });
    const order = [...others.slice(0, 5), this.charDef, ...others.slice(5)];
    order.forEach((def, i) => {
      const model = createRunner(def.look);
      this.addPet(model, def.look);
      this.scene.add(model.root);
      const isPlayer = def === this.charDef;
      const label = document.createElement("div");
      label.textContent = def.name;
      const team: 0 | 1 = isPlayer || others.findIndex((o) => o.id === def.id) % 2 === 1 ? 0 : 1;
      const bg = this.team ? (team === 0 ? "#dc2626" : "#2563eb") : isPlayer ? "#f59e0b" : "rgba(20,20,40,.6)";
      label.style.cssText = `position:absolute;left:0;top:0;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:800;white-space:nowrap;color:#fff;background:${bg};${isPlayer && this.team ? "outline:2px solid #fde047;" : ""}`;
      const bubble = document.createElement("div");
      bubble.style.cssText = "position:absolute;left:50%;bottom:100%;transform:translateX(-50%);margin-bottom:6px;padding:4px 10px;border-radius:12px;background:#fff;color:#1e293b;font-size:13px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.25);display:none;";
      label.appendChild(bubble);
      this.overlay.appendChild(label);
      const x = order.length === 1 ? 0 : ((i % 4) - 1.5) * 1.9;
      const z0 = PLANE_Z + (order.length === 1 ? -1 : i < 4 ? -2.6 : 0.4);
      const fxRoot = new THREE.Group();
      this.scene.add(fxRoot);
      const skill = isPlayer ? 1 : (0.88 + Math.random() * 0.1 + ch * 0.006) * this.setup.level;
      const perks = { ...NO_PERKS, ...def.perks };
      const maxStamina = Math.min(3, 1 + perks.gauge / 100);
      const r: Racer = {
        def, model, isPlayer, pos: new THREE.Vector3(x, DROP_H, z0), vel: new THREE.Vector3(), speed: 0,
        perks, maxStamina, furyMax: 6 * (1 + perks.furyDur / 100),
        onGround: false, jumps: 0, flip: 0, stamina: maxStamina, fury: 0, furyT: 0, dashing: false, boostT: 0,
        hitT: 0, hitMax: 1, hitKind: "hit", invuln: 0, runT: Math.random() * 6, finishTime: null, lastGroundY: 0,
        lane: (Math.random() - 0.5) * 1.2, skill, aiDash: false, aiT: 0, hitSet: new Set(), label,
        maxSpeed: baseSpeed(def) * skill, accel: 8 + def.stats.accel * 2.2,
        coyote: 0, buffer: 0, trail: new SpeedFx(this.scene, isPlayer), boostKind: "pad", ringT: 0, exhausted: false, yaw: 0,
        dropping: true, diving: false, aiDive: Math.random() < 0.55, twirl: 0, landDash: 0, landT: 0, stepPhase: 0, lastMove: 0, furyAnim: 0, peakY: DROP_H, landGrace: 0, flight: null,
        rank: i + 1, out: false, tired: 0, overDash: 0, stun: 0, spin: 0, knock: 0, stumble: 0, pushCd: 0,
        power: null, roll: 0, aiItem: 0, st: Object.fromEntries(STATUSES.map((k) => [k, 0])) as Record<Status, number>,
        trayHp: 0, fxRoot, fxShown: new Map(), bubble, bubbleT: 0, team, animal: 0, moleT: 0,
      };
      model.root.position.copy(r.pos);
      this.racers.push(r);
      if (isPlayer) this.player = r;
    });
    this.time = 0;
    this.countdown = 3;
    this.lastCount = 4;
    this.finishDelay = 0;
    this.phase = "countdown";
    this.camPos.set(this.player.pos.x * 0.6, DROP_H + 3.6, PLANE_Z + 7);
    this.camLook.set(this.player.pos.x * 0.6, DROP_H + 1, PLANE_Z - 3);
    this.camX = this.player.pos.x;
    this.camY = DROP_H;
    this.dropCam = 1;
    this.diveCharge = 0;
    this.planeT = 0;
    this.doorOpen = 0;
    this.orbit = this.orbitT = 0;
    this.pitch = this.pitchT = 0;
    this.plane.group.visible = true;
    this.plane.group.rotation.set(0, 0, 0);
    this.track.path.place(this.plane.group, 0, DROP_H, PLANE_Z);
    for (const d of this.plane.doors) d.rotation.z = 0;
    for (const r of this.racers) {
      this.track.path.world(r.pos, r.model.root.position);
      r.model.root.rotation.y = this.track.path.angle(r.pos.z);
      animateRunner(r.model, "idle", 0, 1, 1);
    }
    if (isItemMode(this.mode)) this.spawnCapsules();
    this.note("알림", `${this.map.name}에 입장했습니다.`, true);
    if (this.mode === "survival") {
      this.chaser = this.items.chaser();
      this.chaser.visible = false;
      this.chaserZ = 60;
      this.scene.add(this.chaser);
    }
    this.portrait = this.makePortrait();
    this.emit();
  }

  private makePortrait() {
    const size = 128;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8fd3ff);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8877aa, 2));
    const l = new THREE.DirectionalLight(0xffffff, 2);
    l.position.set(1, 2, -3);
    scene.add(l);
    const r = createRunner(this.charDef.look);
    r.shadow.visible = false;
    animateRunner(r, "idle", 0, 1, 1);
    setFace(r.avatar, "fun", 0.4, 0);
    scene.add(r.root);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    const ey = r.avatar.eyeY;
    cam.position.set(0.1, ey + 0.02, -0.8);
    cam.lookAt(0, ey - 0.02, 0);
    const rt = new THREE.WebGLRenderTarget(size, size);
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(rt);
    this.renderer.render(scene, cam);
    const px = new Uint8Array(size * size * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    this.renderer.setRenderTarget(prev);
    rt.dispose();
    this.removeModel(r);
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
    ctx.putImageData(img, 0, 0);
    return c.toDataURL();
  }

  toMenu() {
    this.clearRace();
    this.phase = "menu";
    this.camPos.set(0, 3, 12);
    this.camLook.set(0, 1, 2);
    if (this.preview) this.preview.root.visible = true;
    this.emit();
  }

  togglePause() {
    if (this.phase === "racing" || this.phase === "countdown") {
      this.prevPhase = this.phase;
      this.phase = "paused";
      this.sound.stopMusic();
      this.sound.setWind(0);
      this.sound.setRush(0);
    } else if (this.phase === "paused") {
      this.phase = this.prevPhase;
      if (this.phase === "racing") this.sound.startMusic();
    }
    this.controls.clear();
    this.emit();
  }

  toggleMute() {
    this.sound.unlock();
    this.sound.setMuted(!this.sound.muted);
    this.emit();
  }

  setControl(c: Control, on: boolean) {
    if (on && c === "dash") this.pressDash();
    if (on) this.controls.add(c);
    else this.controls.delete(c);
  }

  jump() {
    if (this.phase === "racing" && this.player.dropping && !this.player.out) {
      // each tap speeds up the descent; mashing keeps it at full speed
      this.diveCharge = Math.min(1, this.diveCharge + 0.3);
      this.player.vel.y = Math.max(-34, this.player.vel.y - 2.5);
      if (this.clock - this.diveSfx > 0.35) { this.diveSfx = this.clock; this.sound.play("dive"); }
      return;
    }
    if (this.phase !== "racing" || this.player.finishTime !== null || this.player.dropping || this.player.out) return;
    const p = this.player;
    if (!this.doJump(p)) {
      if (p.st.tray > 0) return;
      // extra presses while falling from height speed up the descent
      const floor = this.track.groundAt(p.pos.x, p.pos.z) ?? p.lastGroundY;
      if (!p.onGround && !p.flight && p.jumps >= 2 && p.hitT <= 0 && p.stun <= 0 && p.peakY - floor > LAND_DASH_H && p.pos.y - floor > 3) {
        this.diveCharge = Math.min(1, this.diveCharge + 0.35);
        p.vel.y = Math.min(p.vel.y, -12 - 14 * this.diveCharge);
        p.flip = 0;
        if (this.clock - this.diveSfx > 0.35) { this.diveSfx = this.clock; this.sound.play("dive"); }
      } else p.buffer = 0.15;
    }
  }

  useItem() {
    if (this.phase === "racing") this.activate(this.player);
  }

  /** Movement input rotated into track space by the camera orbit: [side, forward]. */
  private inputDir(): [number, number] {
    const f = (this.controls.has("up") ? 1 : 0) - (this.controls.has("down") ? 1 : 0);
    const s = (this.controls.has("right") ? 1 : 0) - (this.controls.has("left") ? 1 : 0);
    const c = Math.cos(this.orbit), n = Math.sin(this.orbit);
    return [s * c - f * n, f * c + s * n];
  }

  private pressDash() {
    if (this.phase !== "racing") return;
    const p = this.player;
    if (p.st.lock > 0 || p.out) return;
    if (p.dropping || !p.onGround) p.landDash = 0.35 * (1 + p.perks.landWindow / 100);
    else if (p.landGrace > 0) this.doLandDash(p);
  }

  private doLandDash(r: Racer) {
    r.landGrace = 0;
    r.landDash = 0;
    r.stumble = 0;
    r.hitT = 0;
    r.boostT = this.boostTime(r, 1.5 * (1 + r.perks.landDur / 100));
    r.speed = Math.max(r.speed, r.maxSpeed * 1.5);
    r.stamina = Math.min(r.maxStamina, r.stamina + 0.15);
    r.landT = 0;
    r.boostKind = "land";
    this.burst(r, "land");
    if (r.isPlayer) { this.sound.play("landDash"); this.say("착지 대시!", 1); }
  }

  private speedColor(r: Racer) {
    if (r.furyT > 0) return 0xff5a36;
    if (r.st.shoes > 0) return this.mode === "item2" ? 0xffe066 : 0xff2d55;
    if (r.st.potion > 0) return 0x4ade80;
    if (r.flight) return 0xff7ad9;
    if (r.boostT > 0) return r.boostKind === "land" ? 0xffc21a : 0x22d3ee;
    return 0x60c5ff;
  }

  /** One-shot visual for dashes, boosts and launches. */
  private burst(r: Racer, kind: "dash" | "land" | "pad" | "super" | "fury") {
    if (!r.isPlayer && r.pos.distanceToSquared((this.watch ?? this.player).pos) > 1600) return;
    const path = this.track.path;
    const yaw = path.angle(r.pos.z) + r.yaw;
    const color = kind === "super" ? 0xff7ad9 : kind === "fury" ? 0xff5a36 : kind === "land" ? 0xffc21a : kind === "pad" ? 0x22d3ee : this.speedColor(r);
    const foot = path.toWorld(r.pos.x, r.pos.y + 0.08, r.pos.z, this.tmpW);
    const back = this.tmpD.set(Math.sin(yaw) * 6, 0, Math.cos(yaw) * 6);
    const b = this.bursts, root = r.model.root;
    const k = r.isPlayer ? 1 : 0.5;
    if (kind === "dash") {
      b.shock(foot, color, 1.8 * k + 0.6, 0.35);
      b.spark(foot, color, Math.round(10 * k), 4, 0.22, 0.4, back, true);
      foot.y += 1;
      b.sonic(foot, yaw, color, 1.5, 0.3, 0, root);
    } else if (kind === "land") {
      b.shock(foot, color, 4.2, 0.55);
      b.shock(foot, 0xffffff, 2.8, 0.4, 0.06);
      b.shock(foot, 0xff8a00, 5.2, 0.7, 0.12);
      b.spark(foot, color, Math.round(36 * k), 9, 0.3, 0.6, undefined, true);
      foot.y += 1;
      b.flash(foot, color, 2.6, 0.35, root);
      b.sonic(foot, yaw, color, 2.4, 0.45, 0, root);
      b.sonic(foot, yaw, 0xffffff, 1.8, 0.4, 0.08, root);
      b.spark(foot, 0xfff1b0, Math.round(16 * k), 5, 0.25, 0.5, back);
    } else if (kind === "pad") {
      b.shock(foot, color, 3, 0.45);
      b.spark(foot, color, Math.round(20 * k), 6, 0.28, 0.5, back, true);
      foot.y += 1;
      b.flash(foot, color, 1.8, 0.25, root);
      b.sonic(foot, yaw, color, 2, 0.4, 0, root);
      b.sonic(foot, yaw, color, 1.6, 0.35, 0.1, root);
    } else if (kind === "super") {
      b.shock(foot, color, 4, 0.6);
      b.shock(foot, 0xffe066, 3, 0.5, 0.08);
      b.spark(foot, color, Math.round(30 * k), 8, 0.32, 0.7);
      foot.y += 1;
      b.flash(foot, color, 2.8, 0.4, root);
    } else {
      b.shock(foot, color, 5, 0.6);
      b.shock(foot, 0xffc23a, 3.5, 0.5, 0.08);
      foot.y += 1;
      b.flash(foot, color, 3.2, 0.4, root);
      b.spark(foot, 0xffc23a, Math.round(30 * k), 9, 0.3, 0.7);
    }
    if (r.isPlayer) {
      this.kick = Math.max(this.kick, kind === "dash" ? 0.35 : 1);
      if (kind !== "dash") {
        this.shake = Math.max(this.shake, kind === "land" ? 0.25 : 0.15);
        this.burstKind = kind;
        this.burstId++;
        this.burstT = 0.6;
        this.emit();
      }
    }
  }

  private launch(r: Racer, to: THREE.Vector3, h: number, dur: number) {
    const from = r.pos.clone();
    r.flight = { from, to, h, t: 0, dur, off: 0 };
    r.stun = r.spin = r.stumble = r.knock = 0;
    r.onGround = false;
    r.jumps = 2;
    r.flip = 0;
    r.hitT = 0;
    r.coyote = 0;
    r.buffer = 0;
    r.peakY = r.pos.y;
    r.model.squash = -0.15;
  }

  private startSuper(r: Racer, o: Obstacle) {
    const to = o.target!.clone();
    to.x += THREE.MathUtils.clamp(r.pos.x - o.x, -5, 5) * 0.6;
    this.launch(r, to, o.range, 1.7);
    this.emitFx(r.pos, 0xff7ad9, 24, 6, 0.5, 0.7, 2);
    this.burst(r, "super");
    if (r.isPlayer) {
      this.sound.play("spring");
      this.say("슈퍼 점프!", 1);
      this.jumpsDone++;
    }
  }

  private updateFlight(r: Racer, dt: number) {
    const f = r.flight!;
    f.t = Math.min(1, f.t + dt / f.dur);
    const side = r.isPlayer ? this.inputDir()[0] : 0;
    f.off = THREE.MathUtils.clamp(f.off + side * 5 * dt, -3, 3);
    const prevY = r.pos.y, prevZ = r.pos.z;
    superArc(f.from, f.to, f.h, f.t, r.pos);
    r.pos.x += f.off;
    r.vel.y = (r.pos.y - prevY) / dt;
    r.vel.x = side * 3;
    r.speed = (prevZ - r.pos.z) / dt;
    r.peakY = Math.max(r.peakY, r.pos.y);
    r.landDash = Math.max(0, r.landDash - dt);
    if (r.isPlayer) this.collectCoins(r);
    if (f.t >= 1) {
      r.flight = null;
      r.speed = r.maxSpeed;
      r.vel.y = -12;
      r.vel.x = 0;
      const g = this.track.groundAt(r.pos.x, r.pos.z) ?? f.to.y;
      this.land(r, g);
      r.lastGroundY = g;
    }
  }

  fury() {
    if (this.phase === "racing") this.doFury(this.player);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("pointerdown", this.onAnyInput, true);
    window.removeEventListener("keydown", this.onAnyInput, true);
    window.removeEventListener("keyup", this.onKeyUp);
    const cv = this.renderer.domElement;
    cv.removeEventListener("pointerdown", this.onDragStart);
    cv.removeEventListener("pointermove", this.onDragMove);
    cv.removeEventListener("lostpointercapture", this.onDragEnd);
    cv.removeEventListener("dblclick", this.resetOrbit);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.clearRace();
    if (this.preview) this.removeModel(this.preview);
    this.track.dispose();
    this.sound.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.fx.dispose();
    this.bursts.dispose();
    this.lines.dispose();
    disposeDashShared();
    this.planeRes.forEach((o) => o.dispose());
    this.items.dispose();
    this.composer.dispose();
    disposeShared();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.remove();
  }

  // ---------- setup ----------

  private loadMap(m: MapDef) {
    this.track?.dispose();
    this.map = m;
    this.track = new Track(m);
    this.scene.add(this.track.group);
    this.sky.material.uniforms.top.value.set(m.skyTop);
    this.sky.material.uniforms.bottom.value.set(m.skyBottom);
    this.scene.fog = new THREE.Fog(m.skyBottom, 90, 340);
    const su = this.sky.material.uniforms;
    su.sunK.value = m.id === "night" ? 0.5 : m.id === "volcano" ? 0.6 : 1;
    su.sunC.value.set(m.id === "night" ? 0x9fb8ff : m.id === "volcano" ? 0xff6a20 : m.id === "sky" ? 0xffb070 : 0xfff2d0);
    this.hemi.color.set(0xffffff).lerp(new THREE.Color(m.skyBottom), 0.3);
    this.hemi.groundColor.set(m.floor ?? m.side).lerp(new THREE.Color(0x8877aa), 0.5);
    this.sun.color.set(m.id === "night" ? 0xc8d4ff : m.id === "volcano" ? 0xffc090 : m.id === "sky" ? 0xffe0c0 : 0xfff4e0);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) pts.push(this.track.path.toWorld(0, 0, (this.track.finishZ * i) / 60));
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    const x0 = Math.min(...xs), z0 = Math.min(...zs);
    const span = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0, 1);
    const ox = (span - (Math.max(...xs) - x0)) / 2, oz = (span - (Math.max(...zs) - z0)) / 2;
    this.miniMap = (v) => ({ x: 8 + ((v.x - x0 + ox) / span) * 84, y: 8 + ((v.z - z0 + oz) / span) * 84 });
    this.mini = pts.map(this.miniMap);
  }

  private removeModel(r: Runner) {
    disposeRunner(r);
    this.pets.delete(r);
    r.root.removeFromParent();
  }

  private clearRace() {
    for (const r of this.racers) { this.removeModel(r.model); r.label.remove(); r.trail.dispose(); r.fxRoot.removeFromParent(); }
    this.racers = [];
    for (const o of [...this.capsules, ...this.shots, ...this.traps, ...this.bolts]) o.mesh.removeFromParent();
    this.capsules = []; this.shots = []; this.traps = []; this.bolts = [];
    this.chaser?.removeFromParent();
    this.chaser = null;
    this.outcome = null;
    this.finalT = null;
    this.shiftAt = -1;
    this.log = [];
    this.watch = null;
    this.podium?.removeFromParent();
    this.podium = null;
    this.talkT = 6;
    this.replyT = 0;
    this.ouchT = 0;
    this.halfSaid = false;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    this.fx.clear();
    this.bursts.clear();
    this.kick = 0;
    this.cued = false;
    this.burstT = 0;
    this.plane.group.visible = false;
    this.sound.setWind(0);
    this.sound.setRush(0);
    this.controls.clear();
    this.message = null;
    this.sound.stopMusic();
  }


  // ---------- input ----------

  private onAnyInput = () => this.sound.unlock();
  private onDragStart = (e: PointerEvent) => {
    if (this.phase !== "racing" && this.phase !== "menu") return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };
  private onDragMove = (e: PointerEvent) => {
    if (!this.drag || this.drag.id !== e.pointerId) return;
    const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
    if (this.phase === "menu") { this.previewYaw += dx * 0.01; return; }
    this.orbitT -= dx * 0.008;
    this.pitchT = THREE.MathUtils.clamp(this.pitchT + dy * 0.004, -0.3, 0.8);
  };
  private onDragEnd = () => { this.drag = null; };
  private resetOrbit = () => {
    this.orbitT = Math.round(this.orbitT / (Math.PI * 2)) * Math.PI * 2;
    this.pitchT = 0;
  };
  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Escape") { if (!e.repeat) this.togglePause(); return; }
    if (this.phase !== "racing" && this.phase !== "countdown") return;
    const isCtrl = e.key === "Control" || e.code.startsWith("Control");
    const isShift = e.key === "Shift" || e.code.startsWith("Shift");
    if (/^F[1-8]$/.test(e.code)) {
      e.preventDefault();
      if (!e.repeat) {
        this.chat(this.player, MACROS[Number(e.code[1]) - 1]);
        if (this.replyT <= 0) this.replyT = 0.8 + Math.random() * 0.6;
      }
      return;
    }
    if (e.code === "Tab") { e.preventDefault(); if (!e.repeat) this.spectate(); return; }
    if (isShift) this.shiftHeld = true;
    if (!e.repeat && e.code === "KeyZ" && (e.shiftKey || this.shiftHeld)) {
      this.shiftAt = -1;
      this.fury();
    } else if (!e.repeat && isShift) {
      if (this.controls.has("dash") && this.canFury(this.player)) this.fury();
      else if (this.canFury(this.player)) this.shiftAt = this.clock;
      else this.useItem();
    }
    if (e.code === "KeyQ" || e.code === "KeyE") { this.camKeys.add(e.code); return; }
    if (e.code === "KeyC") { this.resetOrbit(); return; }
    const c = KEYMAP[e.code];
    if (c) {
      e.preventDefault();
      if (c === "dash" && !e.repeat) this.pressDash();
      this.controls.add(c);
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) this.jump();
    } else if (isCtrl) {
      e.preventDefault();
      if (!e.repeat) this.jump();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.camKeys.delete(e.code);
    if (e.key === "Shift" || e.code.startsWith("Shift")) {
      this.shiftHeld = false;
      if (this.shiftAt >= 0) { this.shiftAt = -1; this.useItem(); }
    }
    const c = KEYMAP[e.code];
    if (c) this.controls.delete(c);
  };
  private onBlur = () => { this.controls.clear(); this.camKeys.clear(); this.shiftHeld = false; };
  private onVisibility = () => {
    if (document.hidden && (this.phase === "racing" || this.phase === "countdown")) this.togglePause();
  };
  private resize = () => {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.fx.setScale(h * this.renderer.getPixelRatio());
    this.bursts.setScale(h * this.renderer.getPixelRatio());
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  // ---------- actions ----------

  private doJump(r: Racer) {
    if (r.hitT > 0 || r.tired > 0 || r.stun > 0 || r.spin > 0 || r.furyAnim > 0 || r.out) return false;
    if (r.st.tray > 0) {
      if (r.onGround) {
        r.trayHp--;
        r.model.squash = 0.15;
        if (r.isPlayer) this.sound.play("push");
        if (r.trayHp <= 0) { r.st.tray = 0; if (r.isPlayer) this.say("쟁반을 부쉈어요!", 0.8); }
      }
      return false;
    }
    const gs = Math.sqrt(this.map.gravity ?? 1);
    if (r.onGround || r.coyote > 0) {
      r.vel.y = 11 * gs;
      if (r.isPlayer) this.jumpsDone++;
      r.onGround = false;
      r.coyote = 0;
      r.jumps = 1;
      r.model.squash = -0.12;
      if (r.isPlayer) this.sound.play("jump");
      this.puff(r.pos, 0xffffff, 6);
      return true;
    } else if (r.jumps < 2) {
      r.vel.y = 10.5 * gs;
      r.jumps = 2;
      r.flip = 0.001;
      if (r.isPlayer) { this.sound.play("double"); this.jumpsDone++; }
      this.emitFx(r.pos, r.def.look.accent, 14, 3, 0.4, 0.5, 2);
      if (r.isPlayer) this.bursts.shock(this.track.path.world(r.pos, this.tmpW), 0xbfe9ff, 1.4, 0.35);
      return true;
    }
    return false;
  }

  private canFury(r: Racer) {
    return r.fury >= 1 && (r === this.player || r.stamina >= 0.999) && r.furyT <= 0 && r.finishTime === null && !r.out && !r.dropping && r.st.lock <= 0 && r.st.frog <= 0;
  }

  private doFury(r: Racer) {
    if (!this.canFury(r)) return;
    r.furyT = r.furyMax;
    r.furyAnim = FURY_ANIM;
    r.fury = 0;
    r.hitT = r.stun = r.spin = r.tired = r.stumble = r.knock = r.flip = r.boostT = r.landGrace = 0;
    r.diving = false;
    if (r.isPlayer) this.diveCharge = 0;
    for (const k of ["tray", "ghost", "bucket", "curse", "mole"] as Status[]) r.st[k] = 0;
    r.stamina = r.maxStamina;
    r.exhausted = false;
    if (r.isPlayer) {
      this.furies++;
      this.sound.play("furyCharge");
      this.say("분노 충전!", 1.4);
      this.shake = 0.15;
    }
    this.emitFx(r.pos.clone().setY(r.pos.y + 1), 0xff5a36, 16, 4, 0.45, 0.6, 2);
  }

  private updateFuryAnim(r: Racer, dt: number) {
    const before = 1 - r.furyAnim / FURY_ANIM;
    r.furyAnim = Math.max(0, r.furyAnim - dt);
    const now = 1 - r.furyAnim / FURY_ANIM;
    const crossed = (x: number) => before < x && now >= x;
    const near = r.isPlayer || r.pos.distanceToSquared((this.watch ?? this.player).pos) < 900;
    const root = r.model.root;
    if (near && now < FURY_BURST) {
      const k = now / FURY_BURST;
      // energy streams inward toward the runner
      if (Math.random() < dt * (r.isPlayer ? 50 : 15)) {
        const a = Math.random() * Math.PI * 2, d = 2.2 - k * 0.8;
        this.tmpW.copy(root.position);
        this.tmpW.x += Math.cos(a) * d; this.tmpW.z += Math.sin(a) * d; this.tmpW.y += 0.2 + Math.random() * 1.8;
        this.bursts.spark(this.tmpW, Math.random() < 0.5 ? 0xff5a36 : 0xffc23a, 1, 0.2, 0.22, 0.4, this.tmpD.set(-Math.cos(a) * d * 4, 1, -Math.sin(a) * d * 4));
      }
      if (r.isPlayer) this.shake = Math.max(this.shake, 0.04 + k * 0.1);
    }
    for (const x of [0.1, 0.22, 0.32, 0.4]) {
      if (near && crossed(x)) {
        this.tmpW.copy(root.position).y += 0.08;
        this.bursts.shock(this.tmpW, 0xff6a2a, 1.5 + x * 4, 0.4);
      }
    }
    if (crossed(FURY_BURST)) {
      this.emitFx(r.pos.clone().setY(r.pos.y + 1), 0xff7a2a, 40, 9, 0.55, 0.7, 0);
      this.emitFx(r.pos.clone().setY(r.pos.y + 1), 0xffc23a, 24, 6, 0.4, 0.7, 2);
      this.burst(r, "fury");
      if (r.isPlayer) {
        this.shake = 0.45;
        this.sound.play("fury");
        this.say("분노 발동!", 1.4);
      }
    }
    if (near && now >= FURY_BURST && now < 0.9 && Math.random() < dt * (r.isPlayer ? 60 : 15)) {
      const a = Math.random() * Math.PI * 2;
      this.tmpW.copy(root.position);
      this.tmpW.x += Math.cos(a) * 0.7; this.tmpW.z += Math.sin(a) * 0.7; this.tmpW.y += 0.1 + Math.random() * 0.8;
      this.bursts.spark(this.tmpW, Math.random() < 0.6 ? 0xff5a36 : 0xffc23a, 1, 0.6, 0.24, 0.6, this.tmpD.set(0, 5, 0));
    }
    if (crossed(0.77)) {
      if (near) {
        this.tmpW.copy(root.position).y += 0.08;
        this.bursts.shock(this.tmpW, 0xffc23a, 3.5, 0.45);
        this.bursts.spark(this.tmpW, 0xff7a2a, r.isPlayer ? 20 : 8, 6, 0.25, 0.5, undefined, true);
      }
      if (r.isPlayer) { this.shake = Math.max(this.shake, 0.25); this.sound.play("heavyLand"); }
    }
    if (r.furyAnim <= 0) {
      r.speed = Math.max(r.speed, r.maxSpeed * 1.4);
      this.burst(r, "pad");
      if (r.isPlayer) this.sound.play("dash");
    }
  }

  private gainFury(r: Racer, amount: number) {
    if (r.furyT > 0) return;
    const before = r.fury;
    r.fury = Math.min(1, r.fury + amount * (1 + r.perks.furyGain / 100));
    if (r.isPlayer && before < 1 && r.fury >= 1) { this.say("분노 게이지 MAX!", 1.5); this.sound.play("ready"); }
  }

  private boostTime(r: Racer, t: number) {
    return t * (1 + r.perks.thrust / 200);
  }

  private chat(r: Racer, text: string) {
    r.bubble.textContent = text;
    r.bubble.style.display = "block";
    r.bubbleT = 2.5;
    this.note(r.def.name, text);
  }

  private dodge(r: Racer, chance: number) {
    if (chance <= 0 || Math.random() * 100 >= chance) return false;
    r.invuln = 1;
    this.emitFx(this.tmp.copy(r.pos).setY(r.pos.y + 1), 0xffffff, 12, 4, 0.3, 0.4, 0);
    if (r.isPlayer) { this.say("회피!", 0.7); this.sound.play("dodge"); }
    return true;
  }

  /** Returns true when an incoming attack is absorbed. */
  private blocked(r: Racer) {
    if (r.furyT > 0 || r.st.shoes > 0 || r.out || r.finishTime !== null || r.dropping) return true;
    if (r.st.shield > 0) {
      r.st.shield = 0;
      r.invuln = 1;
      this.emitFx(this.tmp.copy(r.pos).setY(r.pos.y + 1), 0x7dd3fc, 20, 5, 0.4, 0.5, 0);
      if (r.isPlayer) { this.sound.play("shield"); this.say("방어!", 0.8); }
      return true;
    }
    return false;
  }

  private stunRacer(r: Racer, t: number) {
    t *= 1 - r.perks.recover / 100;
    r.stun = t;
    r.invuln = t + 0.6;
    r.speed = 0;
    r.boostT = 0;
    r.st.potion = 0;
    this.gainFury(r, 0.25);
    if (r.isPlayer) { this.sound.play("hit"); this.shake = 0.25; }
  }

  /** Launches a racer backwards; a landing dash can recover from it. */
  private knockBack(r: Racer, up = 13, back = -8) {
    r.hitT = r.hitMax = 0.45;
    r.hitKind = "knock";
    r.invuln = 1.4;
    r.speed = back;
    r.vel.y = up;
    r.onGround = false;
    r.jumps = 2;
    r.boostT = 0;
    r.flip = 0;
    r.coyote = 0;
    r.knock = 1;
    r.st.potion = 0;
    this.gainFury(r, 0.25);
    if (r.isPlayer) { this.sound.play("boing"); this.shake = 0.3; }
  }

  private ouch(r: Racer) {
    if (r.isPlayer || this.clock < this.ouchT || r.pos.distanceTo(this.player.pos) > 40 || Math.random() < 0.4) return;
    this.ouchT = this.clock + 4;
    this.chat(r, anyOf(OUCH));
  }

  private say(text: string, dur = 1.3, icon?: string) {
    this.message = { text, id: ++this.msgId, icon };
    this.msgT = dur;
  }

  private puff(at: THREE.Vector3, color: number, n: number, sp = 3) {
    this.emitFx(at, color, n, sp);
  }

  private emitFx(at: THREE.Vector3, color: number, n: number, sp?: number, size?: number, life?: number, grav?: number) {
    this.fx.emit(this.track.path.world(at, this.tmpW), color, n, sp, size, life, grav);
  }

  private hit(r: Racer, trip = false) {
    if (r.invuln > 0 || this.blocked(r) || this.dodge(r, r.perks.dodge)) return;
    r.hitT = r.hitMax = Math.max(0.9, 1.6 - r.def.stats.power * 0.05) * (1 - r.perks.recover / 200);
    r.hitKind = trip ? "trip" : "hit";
    r.st.potion = 0;
    r.invuln = r.hitT + 0.8;
    // slide along the facing direction
    const push = trip ? 7 : -4;
    r.speed = Math.cos(r.yaw) * push;
    r.vel.x = -Math.sin(r.yaw) * push;
    r.vel.y = trip ? 4 : 5;
    r.onGround = false;
    r.jumps = 2;
    r.boostT = 0;
    r.flip = 0;
    r.coyote = 0;
    r.spin = r.stumble = r.landGrace = 0;
    this.gainFury(r, 0.25);
    this.puff(r.pos.clone().setY(r.pos.y + 1), 0xffd23f, 14, 5);
    if (r.isPlayer) {
      this.tmpW.copy(r.model.root.position).y += 1;
      this.bursts.flash(this.tmpW, 0xffe066, 1.6, 0.25);
      this.bursts.spark(this.tmpW, 0xffd23f, 14, 5, 0.22, 0.4);
    }
    if (r.isPlayer) {
      this.sound.play("hit");
      this.shake = 0.35;
    }
  }

  // ---------- loop ----------

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.phase !== "paused") {
      this.clock += dt;
      this.track.update(this.clock, dt, this.phase === "menu" || !this.player ? this.camLook : this.podium ? this.podiumAt : (this.watch ?? this.player).pos);
      this.step(dt);
      this.items.update(dt);
    }
    this.updateCamera(dt);
    this.updateLabels();
    const focus = this.phase === "menu" ? this.tmp.set(0, 0, 2) : this.podium ? this.podium.position : (this.watch ?? this.player).model.root.position;
    // snap shadow camera to texels to avoid shimmering
    const texel = 50 / 2048;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.position.set(fx + 15, focus.y + 30, fz + 10);
    this.sun.target.position.set(fx, focus.y, fz);
    this.sky.position.copy(this.camera.position);
    this.track.startGate.visible = this.phase !== "menu";
    const racing = this.phase === "racing";
    const u = this.grade.uniforms;
    const sp = racing ? this.player : null;
    const strong = !!sp && (sp.boostT > 0 || sp.furyT > 0 || sp.st.shoes > 0 || !!sp.flight);
    const level = !sp || sp.out ? 0 : strong ? 1 : sp.dashing || sp.diving ? 0.6 : 0;
    u.speed.value = damp(u.speed.value, Math.min(1.4, level + this.kick * 0.6), 5, dt);
    u.kick.value = this.kick;
    if (sp) u.tint.value.set(this.speedColor(sp));
    this.lines.update(level > 0 ? level + this.kick * 0.5 : 0, sp ? this.speedColor(sp) : 0xffffff, this.phase === "paused" ? 0 : dt);
    u.fury.value = damp(u.fury.value, racing && this.player.furyT > 0 ? 1 : 0, 4, dt);
    this.composer.render(dt);
    this.hudT -= dt;
    if (this.hudT <= 0 && (this.phase === "racing" || this.phase === "countdown" || this.phase === "finished")) {
      this.hudT = this.phase === "finished" ? 0.25 : 0.06;
      this.emit();
    }
  };

  private step(dt: number) {
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) this.message = null;

    if (this.phase === "menu") {
      if (this.preview) {
        this.previewRot = damp(this.previewRot, this.previewYaw, 8, dt);
        this.preview.root.rotation.y = Math.PI + this.previewRot + (this.closeUp ? 0 : Math.sin(this.clock * 0.8) * 0.6);
        animateRunner(this.preview, "idle", this.clock, 1, dt);
        this.bobPet(this.preview);
      }
      return;
    }

    if (this.phase === "countdown") {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount && n > 0) { this.lastCount = n; this.sound.play("count"); }
      for (const r of this.racers) {
        const m = r.model;
        m.root.position.y = this.plane.group.position.y;
        animateRunner(m, this.countdown < 0.8 ? "brace" : "idle", this.clock + m.seed, 1, dt);
        this.bobPet(m);
      }
      this.updatePlane(dt);
      if (this.countdown <= 0) {
        this.phase = "racing";
        this.sound.play("hatch");
        this.sound.play("go");
        this.sound.play("drop");
        for (const r of this.racers) r.vel.y = 1.5;
        this.sound.startMusic();
        this.say("START!", 1);
        this.announce("Start!");
        if (this.mode === "survival") this.sound.play("roar");
        const talkers = this.racers.filter((r) => !r.isPlayer).sort(() => Math.random() - 0.5).slice(0, 2);
        for (const t of talkers) this.chat(t, friendLine(t.def));
        this.emit();
      }
      return;
    }

    if (this.podium) {
      this.podiumT += dt;
      for (const r of this.racers) {
        if (!r.model.root.visible) continue;
        animateRunner(r.model, "cheer", this.clock + r.model.seed, 1, dt);
        this.bobPet(r.model);
      }
      if (Math.random() < dt * 6) {
        const c = [0xff4d6d, 0xffd23f, 0x3b82f6, 0x22c55e][Math.floor(Math.random() * 4)];
        this.emitFx(this.tmp.copy(this.podiumAt).add(new THREE.Vector3((Math.random() - 0.5) * 8, 5, 0)), c, 8, 2, 0.3, 1.6, 3);
      }
      this.fx.update(dt);
      return;
    }
    if (this.shiftAt >= 0 && this.clock - this.shiftAt > 0.4) { this.shiftAt = -1; this.useItem(); }
    this.ranking().forEach((r, i) => { r.rank = i + 1; });
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.time += h;
      for (const r of this.racers) this.updateRacer(r, h);
    }
    this.interact();
    this.updateItems(dt);
    this.updateChaser(dt);
    this.updateFinal(dt);
    this.updatePlane(dt);
    const pl = this.player;
    this.sound.setWind(this.phase !== "racing" ? 0 : pl.dropping ? (pl.diving ? 1 : 0.45) : pl.flight ? 0.6 : 0);
    const racingNow = this.phase === "racing" && !pl.out && pl.finishTime === null && !pl.dropping;
    const boost = pl.boostT > 0 || pl.furyT > 0 || pl.st.shoes > 0;
    this.sound.setRush(!racingNow ? 0 : boost ? 1 : pl.dashing ? 0.55 : 0);
    // a chime cues the landing dash timing
    if (racingNow && !pl.onGround && pl.st.lock <= 0 && pl.hitT <= 0) {
      const g = this.track.groundAt(pl.pos.x, pl.pos.z);
      const cue = pl.flight ? pl.flight.t > 0.82 : g !== null && pl.vel.y < 0 && (pl.knock > 0 || pl.peakY - g >= LAND_DASH_H) && (pl.pos.y - g) / -pl.vel.y < 0.35;
      if (cue && !this.cued) { this.cued = true; this.sound.play("cue"); }
    } else if (this.phase === "racing" && pl.dropping && !pl.out) {
      const g = this.track.groundAt(pl.pos.x, pl.pos.z);
      if (!this.cued && g !== null && pl.vel.y < 0 && (pl.pos.y - g) / -pl.vel.y < 0.35) { this.cued = true; this.sound.play("cue"); }
    } else if (pl.onGround) this.cued = false;
    this.kick = Math.max(0, this.kick - dt * 2.2);
    this.burstT = Math.max(0, this.burstT - dt);
    for (const r of this.racers) this.updateVisual(r, dt);
    this.fx.update(dt);
    this.bursts.update(dt);

    if (this.phase === "racing" && this.replyT > 0 && (this.replyT -= dt) <= 0) {
      const ai = this.racers.filter((r) => !r.isPlayer && !r.out);
      const near = ai.filter((r) => r.pos.distanceTo(pl.pos) < 30);
      const pool = near.length ? near : ai;
      if (pool.length) {
        const t = pool[Math.floor(Math.random() * pool.length)];
        this.chat(t, Math.random() < 0.5 ? friendLine(t.def) : anyOf(REPLIES));
      }
    }
    if (this.phase === "racing" && this.outcome === null) {
      if (!this.halfSaid && pl.pos.z < this.track.finishZ / 2) { this.halfSaid = true; this.say("절반 통과!", 1); }
      if ((this.talkT -= dt) <= 0) {
        this.talkT = 6 + Math.random() * 6;
        const ai = this.racers.filter((r) => !r.isPlayer && !r.out && r.finishTime === null);
        const near = ai.filter((r) => r.pos.distanceTo(pl.pos) < 35);
        const pool = near.length ? near : ai;
        if (pool.length) {
          const t = pool[Math.floor(Math.random() * pool.length)];
          const roll = Math.random();
          this.chat(t, roll < 0.15 ? `${pl.def.name} 화이팅!` : roll < 0.7 ? friendLine(t.def) : anyOf(CHEERS));
        }
      }
    }
    if (this.watch && (this.watch.out || this.watch.finishTime !== null)) {
      const next = this.ranking().find((r) => !r.out && r.finishTime === null);
      if (next) this.follow(next);
      else { this.watch = null; this.finishDelay = 99; }
    }
    if (this.phase === "racing" && this.outcome !== null) {
      this.finishDelay += dt;
      // eliminated survival players may keep watching the others
      const limit = this.outcome === "gameover" && this.racers.some((r) => !r.out && r.finishTime === null) ? 20 : 2;
      if (this.finishDelay > limit) this.toFinished();
    }
  }

  private toFinished() {
    this.phase = "finished";
    this.watch = null;
    this.sound.stopMusic();
    this.sound.setWind(0);
    this.sound.setRush(0);
    this.bursts.clear();
    this.controls.clear();
    const top = this.ranking().filter((r) => !r.out).slice(0, 3);
    if (this.mode !== "solo" && top.length) {
      const t = this.track;
      const z = t.finishZ - 22;
      const s = t.nextSegment(z);
      this.podiumAt.set(s.x, t.heightOn(s, z), z);
      this.podium = this.items.podium();
      this.podiumT = 0;
      t.path.place(this.podium, s.x, this.podiumAt.y, z);
      this.scene.add(this.podium);
      for (const o of [...this.capsules, ...this.shots, ...this.traps, ...this.bolts]) o.mesh.visible = false;
      if (this.chaser) this.chaser.visible = false;
      this.plane.group.visible = false;
      const slots = [[0, 1.6], [-2.6, 1.1], [2.6, 0.7]];
      for (const r of this.racers) {
        const i = top.indexOf(r);
        r.fxRoot.visible = false;
        r.bubble.style.display = "none";
        r.trail.reset();
        r.model.root.visible = i >= 0;
        r.model.aura.visible = false;
        r.model.body.visible = true;
        if (i < 0) continue;
        const [x, h] = slots[i];
        t.path.toWorld(s.x + x, this.podiumAt.y + h + 0.06, z, r.model.root.position);
        r.model.root.rotation.y = t.path.angle(z) + Math.PI;
        r.model.shadow.visible = false;
      }
      this.camPos.set(s.x, this.podiumAt.y + 3, z + 9);
      this.camLook.set(s.x, this.podiumAt.y + 2, z);
    }
    this.emit();
  }

  private updatePlane(dt: number) {
    const p = this.plane.group;
    if (!p.visible) return;
    for (const pr of this.plane.props) pr.rotation.z += dt * 30;
    const e = this.doorOpen * this.doorOpen * (3 - 2 * this.doorOpen);
    for (const d of this.plane.doors) d.rotation.z = (d.userData.side as number) * e * 1.65;
    if (this.phase === "countdown") {
      p.position.y = DROP_H + Math.sin(this.clock * 2) * 0.12;
      return;
    }
    this.doorOpen = Math.min(1, this.doorOpen + dt * 3);
    this.planeT += dt;
    const a = p.rotation.y, v = dt * (6 + this.planeT * 14);
    p.position.x -= Math.sin(a) * v;
    p.position.z -= Math.cos(a) * v;
    p.position.y += dt * 5;
    p.rotation.z = Math.sin(this.planeT) * 0.08;
    if (this.planeT > 8) p.visible = false;
  }

  private updateDrop(r: Racer, dt: number) {
    const t = this.track;
    r.landDash = Math.max(0, r.landDash - dt);
    let fwd: number, side: number;
    if (r.isPlayer) {
      this.diveCharge = Math.max(0, this.diveCharge - dt * 0.9);
      r.diving = this.diveCharge > (r.diving ? 0.1 : 0.25);
      // arrow keys nudge the falling runner a little in any direction
      [side, fwd] = this.inputDir();
      const len = Math.hypot(side, fwd);
      if (len > 1) { side /= len; fwd /= len; }
    } else {
      r.diving = r.aiDive && this.time > 0.6 + Math.abs(r.lane) * 2;
      fwd = 0.3;
      side = THREE.MathUtils.clamp((r.lane * 5 - r.pos.x) * 0.5, -1, 1);
    }
    if (this.time < 0.15) return;
    const fall = r.isPlayer ? 11 + 23 * this.diveCharge : r.diving ? 34 : 11;
    if (r.vel.y > -fall) r.vel.y = Math.max(-fall, r.vel.y - (r.diving ? 60 : 22) * dt);
    else r.vel.y = damp(r.vel.y, -fall, 2.5, dt);
    const clear = this.time > 0.35 ? 1 : 0;
    r.speed = damp(r.speed, fwd * 6 * clear, 5, dt);
    r.vel.x = damp(r.vel.x, side * 6 * clear, 5, dt);
    r.pos.y += r.vel.y * dt;
    r.pos.z = THREE.MathUtils.clamp(r.pos.z - r.speed * dt, -40, 12);
    const s = t.segmentAt(r.pos.z)!;
    const lim = s.w / 2 - 0.8;
    r.pos.x = THREE.MathUtils.clamp(r.pos.x + r.vel.x * dt, s.x - lim, s.x + lim);
    const ground = t.heightOn(s, r.pos.z);
    if (r.pos.y <= ground) {
      r.dropping = false;
      r.diving = false;
      r.buffer = 0;
      this.land(r, ground);
      r.lastGroundY = ground;
      this.emitFx(r.pos, 0xffffff, 14, 4, 0.6, 0.6, 1);
      if (r.isPlayer) { this.shake = 0.2; this.emit(); }
    }
  }

  private updateRacer(r: Racer, dt: number) {
    if (r.out) return;
    for (const k of STATUSES) if (k !== "cloud" && r.st[k] > 0) r.st[k] = Math.max(0, r.st[k] - dt);
    if (r.roll > 0) r.roll = Math.max(0, r.roll - dt);
    if (r.dropping) { this.updateDrop(r, dt); return; }
    if (r.flight) { r.furyAnim = 0; this.updateFlight(r, dt); return; }
    if (r.isPlayer) {
      this.diveCharge = r.onGround ? 0 : Math.max(0, this.diveCharge - dt * 1.2);
      r.diving = this.diveCharge > (r.diving ? 0.1 : 0.25);
    }
    const t = this.track;
    if (r.landGrace > 0 && r.landGrace - dt <= 0) this.stumble(r);
    r.landDash = Math.max(0, r.landDash - dt);
    r.landGrace = Math.max(0, r.landGrace - dt);
    if (r.st.mole > 0 && r.onGround && (r.moleT -= dt) <= 0) {
      r.moleT = 1;
      this.knockBack(r, 9, -3);
    }
    r.tired = Math.max(0, r.tired - dt);
    r.stun = Math.max(0, r.stun - dt);
    r.spin = Math.max(0, r.spin - dt);
    r.stumble = Math.max(0, r.stumble - dt);
    r.pushCd = Math.max(0, r.pushCd - dt);
    if (r.furyAnim > 0) this.updateFuryAnim(r, dt);
    if (r.hitT > 0) {
      const before = 1 - r.hitT / r.hitMax;
      // hold the airborne part of a knockdown until the runner reaches the ground
      if (r.hitKind !== "knock" && !r.onGround && before >= 0.24) r.invuln += dt;
      else r.hitT = Math.max(0, r.hitT - dt);
    }
    r.invuln = Math.max(0, r.invuln - dt);
    r.boostT = Math.max(0, r.boostT - dt);
    if (r.furyT > 0) { if (r.furyAnim <= 0) r.furyT = Math.max(0, r.furyT - dt); }
    else if (r.finishTime === null) this.gainFury(r, dt * 0.006);

    let fwd = 0, side = 0, dash = false;
    const done = r.finishTime !== null;
    if (done) {
      fwd = r.pos.z > t.finishZ - 12 ? 0.5 : 0;
    } else if (r === this.player && this.outcome === "alive") {
      fwd = 0;
    } else if (r.isPlayer) {
      [side, fwd] = this.inputDir();
      const len = Math.hypot(side, fwd);
      if (len > 1) { side /= len; fwd /= len; }
      if (r.st.ghost > 0) side = -side;
      dash = this.controls.has("dash");
    } else {
      [fwd, side, dash] = this.ai(r, dt);
      if (r.st.ghost > 0) side = Math.sin(this.time * 3 + r.model.seed);
    }
    const st = r.st;
    const auto = !done && !(r === this.player && this.outcome !== null) && (r.furyT > 0 || st.shoes > 0 || st.potion > 0);
    if (auto) fwd = 1;
    if (st.shoes > 0 && r.rank <= Math.ceil(this.racers.length / 2) && st.shoes < 4.5) st.shoes = 0;

    r.coyote = Math.max(0, r.coyote - dt);
    r.buffer = Math.max(0, r.buffer - dt);

    const frozen = r.hitT > 0 || r.tired > 0 || r.stun > 0 || r.stumble > 0;
    // a full fury gauge locks dashing until fury is used
    const furyLock = r === this.player && r.fury >= 1;
    const canDash = !frozen && st.lock <= 0 && st.frog <= 0 && r.spin <= 0 && !furyLock;
    const wasDash = r.dashing;
    const moving = r.isPlayer ? Math.hypot(side, fwd) > 0.1 : fwd > 0;
    const wantDash = dash && moving && canDash && !auto;
    r.dashing = (wantDash && (r.stamina > 0 || r.boostT > 0)) || (auto && !frozen);
    if (r.dashing && !wasDash) {
      if (r.boostT <= 0 && r.furyT <= 0) {
        if (r.isPlayer) this.sound.play("dash");
        this.burst(r, "dash");
      }
    } else if (!r.dashing && wasDash && r.isPlayer && !frozen && r.boostT <= 0) this.sound.play("dashEnd");
    r.landT = Math.max(0, r.landT - dt);
    if (wantDash && r.boostT <= 0) {
      // airborne dashing costs less, which makes dash-jumping worthwhile
      r.stamina = Math.max(0, r.stamina - 0.26 * dt * (r.onGround ? 1 : 0.6));
      if (r.stamina <= 0) {
        r.overDash += dt;
        if (r.overDash > 0.6) {
          r.tired = TIRED;
          r.overDash = 0;
          r.exhausted = true;
          r.boostT = 0;
          if (r.isPlayer) { this.sound.play("tired"); this.say("탈진!", 1.2); }
        }
      }
    } else {
      r.overDash = 0;
      if (st.lock <= 0) {
        const behind = this.racers.length > 1 ? (r.rank - 1) / (this.racers.length - 1) : 0.5;
        r.stamina = Math.min(r.maxStamina, r.stamina + dt * 0.11 * (0.8 + behind * 0.7) * (1 + (r.maxStamina - 1) * 0.5));
      }
    }
    if (r.tired <= 0) r.exhausted = false;

    const dashMul = 1.45 * (1 + r.perks.dashSpeed / 100);
    let target = r.maxSpeed * fwd;
    if (r.dashing) target *= dashMul;
    else if (wantDash) target *= 0.85;
    const free = r.isPlayer && !done && !auto && r.boostT <= 0;
    const mul = r.dashing ? dashMul : wantDash ? 0.85 : 1;
    if (r.furyT > 0) target = Math.max(target, r.maxSpeed * 1.85);
    if (st.potion > 0) target = Math.max(target, r.maxSpeed * dashMul * 1.1);
    if (st.curse > 0) target *= 0.55;
    if (st.frog > 0) target *= 0.5;
    if (r.onGround && r.furyT <= 0 && t.obstacles.some((o) => o.kind === "mud" && Math.abs(o.z - r.pos.z) < 4 && Math.abs(o.x - r.pos.x) < o.w / 2)) target *= 0.6;
    if (r.boostT > 0) target = Math.max(target, r.maxSpeed * 1.9);
    if (st.shoes > 0) target = r.maxSpeed * 2.6;
    if (r.spin > 0) target *= 0.5;
    if (frozen) target = r.knock > 0 && !r.onGround ? r.speed : 0;
    if (r.furyAnim > 0) target = 0;
    const diff = target - r.speed;
    const thrust = 1 + r.perks.thrust / 50;
    const speeding = free ? Math.abs(target) > Math.abs(r.speed) && target * r.speed >= 0 : diff > 0;
    let rate = r.furyAnim > 0 ? 60 : r.boostT > 0 || st.shoes > 0 ? 50 : speeding ? r.accel * (r.dashing ? 1.6 * thrust : 1) : frozen || r.furyAnim > 0 ? 30 : free ? 40 : 12;
    // keep momentum through the air (dash jump)
    if (!r.onGround && diff < 0 && !frozen && fwd > 0 && r.furyAnim <= 0) rate = 2.5;
    // ease into the target speed
    const stepV = Math.min(rate, Math.abs(diff) * 3 + 2) * dt;
    r.speed += Math.sign(diff) * Math.min(Math.abs(diff), stepV);

    const ctl = r.def.stats.control - 3;
    let sideSpeed = 8.5 * (1 + ctl * 0.025);
    if (free) {
      // the player can run in any direction
      sideSpeed = r.maxSpeed * mul * (1 + ctl * 0.025);
      if (st.curse > 0) sideSpeed *= 0.55;
      if (st.frog > 0) sideSpeed *= 0.5;
      if (r.onGround && t.obstacles.some((o) => o.kind === "mud" && Math.abs(o.z - r.pos.z) < 4 && Math.abs(o.x - r.pos.x) < o.w / 2)) sideSpeed *= 0.6;
    }
    let grip = 11 * (this.map.friction ?? 1) * (1 + ctl * 0.05);
    if (r.onGround && t.obstacles.some((o) => o.kind === "ice" && Math.abs(o.z - r.pos.z) < 4)) grip = 1.5;
    if (!r.onGround) grip *= 0.8;
    const drift = this.drift(r);
    if (r.spin > 0) r.vel.x = damp(r.vel.x, 0, 2.5, dt);
    else r.vel.x = damp(r.vel.x, frozen || r.furyAnim > 0 ? 0 : side * sideSpeed + drift, grip, dt);

    const prevY = r.pos.y, prevX = r.pos.x, prevZ = r.pos.z;
    r.pos.z -= r.speed * dt;
    r.pos.x += r.vel.x * dt;
    if (r.pos.z > 15) r.pos.z = 15;
    const seg = t.segmentAt(r.pos.z);
    if (seg && !seg.bridge && r.pos.y > t.heightOn(seg, r.pos.z) - 0.5) {
      const lim = t.widthOn(seg, r.pos.z) / 2 - 0.4;
      const cx = THREE.MathUtils.clamp(r.pos.x, seg.x - lim, seg.x + lim);
      if (cx !== r.pos.x) { r.pos.x = cx; r.vel.x = 0; }
    }

    const ground = t.groundAt(r.pos.x, r.pos.z);
    if (r.onGround) {
      if (ground !== null && Math.abs(ground - r.pos.y) < 0.8) r.pos.y = ground;
      else { r.onGround = false; r.vel.y = 0; r.jumps = 1; r.coyote = 0.12; }
    }
    if (!r.onGround) {
      r.vel.y -= 28 * (this.map.gravity ?? 1) * dt;
      r.pos.y += r.vel.y * dt;
      r.peakY = Math.max(r.peakY, r.pos.y);
      if (ground !== null && r.vel.y <= 0 && r.pos.y <= ground && prevY >= ground - 0.8) {
        this.land(r, ground);
      } else if (ground !== null && r.pos.y < ground && r.pos.y > ground - 3.5) {
        if (ground - r.pos.y < 1.2 && r.vel.y <= 0) {
          this.land(r, ground);
        } else {
          r.pos.z = prevZ;
          r.pos.x = prevX;
          r.speed *= 0.5;
          r.vel.x = 0;
        }
      }
    }
    if (r.onGround) r.lastGroundY = r.peakY = r.pos.y;

    if (r.pos.y < r.lastGroundY - 8) {
      const cz = t.checkpointBefore(r.pos.z);
      const s = t.segmentAt(cz)!;
      r.pos.set(s.x + (Math.random() - 0.5) * 3, t.heightOn(s, cz) + 2, cz);
      r.vel.set(0, 0, 0);
      r.speed = 0;
      r.onGround = false;
      r.jumps = 2;
      r.hitT = 0;
      r.invuln = 1;
      r.lastGroundY = r.peakY = t.heightOn(s, cz);
      this.gainFury(r, 0.3);
      r.flip = 0;
      r.knock = r.stun = r.spin = r.stumble = 0;
      r.st.shoes = r.st.potion = 0;
      r.boostT = 0;
      this.emitFx(r.pos, 0x60a5fa, 24, 5, 0.5, 0.7, -2);
      r.trail.reset();
      // give a respawned racer a moment before the chaser arrives
      if (this.chaser && r === this.player && this.chaserZ - cz < 30) this.chaserZ = cz + 30;
      if (r.isPlayer) {
        this.sound.play("fall");
        this.say("앗! 떨어졌어요");
        this.camX = r.pos.x;
        this.camY = r.lastGroundY;
      }
    }

    if (!done) this.collide(r);
    if (r.isPlayer && !done) this.collectCoins(r);

    if (!done && r.pos.z <= t.finishZ) {
      r.finishTime = this.time;
      r.boostT = 0;
      r.furyT = r.furyAnim = 0;
      r.power = null;
      for (const k of STATUSES) r.st[k] = 0;
      if (r === this.player) {
        this.sound.play("finish");
        const rank = this.ranking().indexOf(r) + 1;
        this.say(this.mode === "solo" ? "GOAL!" : `GOAL! ${rank}등`, 2);
        this.announce("Goal!");
        this.endRace("goal");
        for (const c of [0xff4d6d, 0xffd23f, 0x3b82f6, 0x22c55e]) this.emitFx(r.pos.clone().setY(r.pos.y + 2), c, 30, 8, 0.35, 1.4, 5);
      } else if (this.finalT === null && this.outcome === null && this.mode !== "survival") {
        this.finalT = 12;
        this.lastFinal = 11;
        this.chat(r, "내가 1등!");
        this.announce("Hurry up!");
      }
      if (r !== this.player) {
        this.note("알림", `${r.def.name}님이 골인했습니다.`, true);
        if (Math.random() < 0.5) this.chat(r, anyOf(["골인~!", "수고했어요!", "재밌었다!", "한 판 더!"]));
      }
    }
  }

  private endRace(outcome: Outcome) {
    if (this.outcome !== null) return;
    this.outcome = outcome;
    this.endTime = this.time;
    this.finalT = null;
    const order = this.ranking();
    const rank = order.indexOf(this.player) + 1;
    let teamWon: boolean | null = null;
    if (this.team) {
      const score = [0, 0];
      order.forEach((r, i) => { if (!r.out) score[r.team] += order.length - i; });
      teamWon = score[this.player.team] >= score[1 - this.player.team];
    }
    this.onFinish({ mapId: this.map.id, rank, time: this.time, coins: this.coins, jumps: this.jumpsDone, furies: this.furies, mode: this.mode, outcome, teamWon, level: this.setup.level });
  }

  private updateFinal(dt: number) {
    if (this.finalT === null || this.outcome !== null) return;
    this.finalT -= dt;
    const n = Math.ceil(this.finalT);
    if (n <= 10 && n > 0 && n !== this.lastFinal) { this.lastFinal = n; this.sound.play("count"); }
    if (this.finalT <= 0) {
      for (const r of this.racers) if (r.finishTime === null) this.retire(r);
      this.sound.play("over");
      this.say("TIME OVER", 2);
      this.announce("Time over");
      this.endRace("timeover");
    }
  }

  private retire(r: Racer) {
    r.out = true;
    r.speed = 0;
    r.vel.set(0, 0, 0);
    r.dashing = false;
    r.boostT = r.furyT = r.furyAnim = 0;
    r.flight = null;
    r.dropping = r.diving = false;
    r.power = null;
    for (const k of STATUSES) r.st[k] = 0;
    r.onGround = true;
    r.pos.y = this.track.groundAt(r.pos.x, r.pos.z) ?? r.lastGroundY;
  }

  private updateChaser(dt: number) {
    const c = this.chaser;
    if (!c || this.phase !== "racing") return;
    if (this.time < 4) return;
    c.visible = true;
    const alive = this.racers.filter((r) => !r.out && r.finishTime === null);
    const last = alive.reduce((m, r) => Math.max(m, r.pos.z), -Infinity);
    const lead = alive.reduce((m, r) => Math.min(m, r.pos.z), Infinity);
    // steady pursuit that closes in on stragglers
    const pace = baseSpeed(this.charDef);
    let v = pace * (0.95 + this.map.difficulty * 0.025) + Math.min(3, this.time * 0.04);
    if (this.chaserZ - last > 45) v += 10;
    if (this.chaserZ - lead < 40) v *= 0.7;
    this.chaserZ = Math.max(this.track.finishZ + 10, this.chaserZ - v * dt);
    const s = this.track.nextSegment(this.chaserZ);
    this.track.path.place(c, s.x, this.track.heightOn(s, this.chaserZ), this.chaserZ);
    const b = c.children[0];
    b.position.y = Math.abs(Math.sin(this.clock * 6)) * 1.2;
    b.rotation.z = Math.sin(this.clock * 6) * 0.06;
    for (const r of alive) {
      if (r.dropping || r.pos.z < this.chaserZ - 4) continue;
      this.emitFx(this.tmp.copy(r.pos).setY(r.pos.y + 1), 0xa855f7, 30, 7, 0.6, 0.8, 2);
      this.retire(r);
      if (r === this.player) {
        this.sound.play("over");
        this.say("GAME OVER", 2);
        this.announce("Game over");
        this.endRace("gameover");
      } else this.chat(r, "으악!");
      this.note("알림", `${r.def.name}님이 탈락했습니다.`, true);
    }
    const left = this.racers.filter((r) => !r.out);
    if (left.length === 1 && left[0] === this.player && this.outcome === null) {
      this.sound.play("finish");
      this.say("ALIVE!", 2);
      this.announce("Alive!");
      this.endRace("alive");
    }
  }

  /** Racer-to-racer contact: stomping, fury knockback and strength-based pushing. */
  private interact() {
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      if (a.out || b.out || a.dropping || b.dropping || a.flight || b.flight || a.finishTime !== null || b.finishTime !== null) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      if (Math.abs(dx) > 0.8 || Math.abs(dz) > 0.8) continue;
      const dy = a.pos.y - b.pos.y;
      if (Math.abs(dy) > 2.4 || this.ally(a, b)) continue;
      if (Math.abs(dy) > 1.2) {
        const top = dy > 0 ? a : b, low = dy > 0 ? b : a;
        if (this.stompOn && !top.onGround && top.vel.y < 0 && low.invuln <= 0 && !this.blocked(low) && !this.dodge(low, low.perks.stompResist)) {
          this.stunRacer(low, 2);
          low.model.squash = 0.4;
          top.vel.y = 9;
          top.jumps = 1;
          top.flip = 0;
          this.emitFx(this.tmp.copy(low.pos).setY(low.pos.y + 2), 0xffe14d, 12, 4, 0.35, 0.5, 2);
          if (top.isPlayer) { this.sound.play("stomp"); this.say("밟았다!", 0.8); }
          if (low.isPlayer) this.say("밟혔어요!", 0.8);
        }
        continue;
      }
      const fa = a.furyT > 0 || a.st.shoes > 0, fb = b.furyT > 0 || b.st.shoes > 0;
      if (fa !== fb) {
        const v = fa ? b : a;
        if (v.invuln <= 0 && !this.blocked(v) && !this.dodge(v, v.perks.furyDodge)) {
          this.knockBack(v, 14, -6);
          v.vel.x = (v === a ? -1 : 1) * (dx >= 0 ? 6 : -6);
        }
        continue;
      }
      if (a.pushCd > 0 || b.pushCd > 0 || a.hitT > 0 || b.hitT > 0 || a.stun > 0 || b.stun > 0) continue;
      a.pushCd = b.pushCd = 1.2;
      const pa = a.def.stats.power + (a.dashing ? 1 : 0), pb = b.def.stats.power + (b.dashing ? 1 : 0);
      if (pa === pb) {
        const s = dx >= 0 ? 1 : -1;
        a.vel.x -= s * 3; b.vel.x += s * 3;
        continue;
      }
      const win = pa > pb ? a : b, lose = win === a ? b : a;
      const diff = Math.min(6, Math.abs(pa - pb));
      const dir = (lose.pos.x - win.pos.x) >= 0 ? 1 : -1;
      lose.spin = 0.5;
      lose.vel.x = dir * (5 + diff * 1.5);
      lose.speed *= 0.6;
      win.stamina = Math.min(win.maxStamina, win.stamina + 0.12);
      this.emitFx(this.tmp.copy(lose.pos).setY(lose.pos.y + 1), 0xffffff, 8, 3, 0.3, 0.4, 0);
      if (win.isPlayer || lose.isPlayer) this.sound.play("push");
    }
  }

  private stumble(r: Racer) {
    if (r.furyT > 0 || r.st.shoes > 0 || r.finishTime !== null) return;
    r.stumble = 0.45;
    r.speed *= 0.3;
    r.boostT = 0;
    if (r.isPlayer) this.sound.play("stumble");
  }

  /** Outward pull while running through a bend. */
  private drift(r: Racer) {
    const sp = Math.max(0, r.speed);
    const resist = Math.max(0.3, 1 - (r.def.stats.control - 3) * 0.05);
    return THREE.MathUtils.clamp(this.track.path.curvature(r.pos.z) * sp * sp * 0.3, -3, 3) * resist;
  }

  private collectCoins(r: Racer) {
    for (const c of this.track.coins) {
      if (c.taken || Math.abs(c.pos.z - r.pos.z) > 1.2) continue;
      if (Math.abs(c.pos.x - r.pos.x) < 1.1 && Math.abs(c.pos.y - (r.pos.y + 1)) < 1.4) {
        c.taken = true;
        c.mesh.visible = false;
        this.coins++;
        this.sound.play("coin");
        this.puff(c.pos, 0xffd23f, 6, 3);
      }
    }
  }

  private land(r: Racer, ground: number) {
    const downed = r.hitT > 0 && r.hitKind !== "knock";
    r.model.squash = downed ? 0 : Math.min(0.22, 0.08 + -r.vel.y * 0.008);
    if (r.vel.y < -8) r.landT = 0.18;
    const knocked = r.knock > 0;
    r.knock = 0;
    const high = (r.peakY - ground >= LAND_DASH_H || knocked) && r.hitT <= 0 && r.st.lock <= 0 && r.tired <= 0 && r.stun <= 0;
    r.peakY = ground;
    r.pos.y = ground;
    r.vel.y = 0;
    r.onGround = true;
    r.jumps = 0;
    r.flip = 0;
    r.coyote = 0;
    const dashNow = high && (r.isPlayer ? r.landDash > 0 : Math.random() < (knocked ? 0.15 : 0.4));
    if (r.isPlayer && !dashNow) this.sound.play(high || downed ? "heavyLand" : "land");
    if (downed) {
      // sync the body slam with touching the ground
      const slam = r.hitMax * (1 - 0.27);
      if (r.hitT > slam) r.hitT = slam;
      r.landT = 0;
      this.emitFx(this.tmp.copy(r.pos).setY(ground + 0.1), 0xfff4e0, 12, 3.5, 0.5, 0.5, 1);
      if (r.isPlayer) this.shake = Math.max(this.shake, 0.2);
    } else this.emitFx(this.tmp.copy(r.pos).setY(ground + 0.1), 0xffffff, 5, 2.5, 0.4, 0.4, 1);
    if (high) {
      if (dashNow) this.doLandDash(r);
      else if (r.isPlayer) r.landGrace = 0.12 * (1 + r.perks.landWindow / 100);
      else this.stumble(r);
    }
    r.landDash = 0;
    if (r.buffer > 0) {
      r.buffer = 0;
      this.doJump(r);
    }
  }

  private updateVisual(r: Racer, dt: number) {
    const m = r.model;
    const done = r.finishTime !== null;
    const path = this.track.path;
    path.world(r.pos, m.root.position);
    const move = Math.hypot(r.vel.x, r.speed);
    let yaw = r.yaw;
    if (done && r.speed < 1) yaw = Math.PI;
    else if (r.dropping || r.flight) yaw = -r.vel.x * 0.06;
    else if (r.isPlayer && !done && r.hitT <= 0) {
      // face wherever the player is steering
      const [sx, iz] = this.inputDir();
      const ix = r.st.ghost > 0 ? -sx : sx;
      if (r.furyT > 0 || r.boostT > 0 || r.st.shoes > 0 || r.st.potion > 0) yaw = -r.vel.x * 0.03;
      else if (Math.hypot(ix, iz) > 0.1 && r.tired <= 0 && r.stun <= 0) yaw = Math.atan2(-ix, iz);
    }
    else if (r.hitT <= 0 && move > 0.8) {
      // AI stays mostly aligned with the track
      yaw = THREE.MathUtils.clamp(Math.atan2(-r.vel.x, r.speed), -0.6, 0.6);
    }
    const dy = Math.atan2(Math.sin(yaw - r.yaw), Math.cos(yaw - r.yaw));
    r.yaw += dy * (1 - Math.exp(-dt * (r.isPlayer ? 14 : 10)));
    r.yaw = Math.atan2(Math.sin(r.yaw), Math.cos(r.yaw));
    m.turn = THREE.MathUtils.clamp(dy, -1, 1);
    m.root.rotation.y = path.angle(r.pos.z) + r.yaw;
    m.aura.visible = r.furyT > 0;
    if (m.aura.visible) {
      let k = 1;
      if (r.furyAnim > 0) {
        const u = 1 - r.furyAnim / FURY_ANIM;
        if (u < FURY_BURST) k = 0.3 + 0.6 * (u / FURY_BURST) + Math.sin(this.clock * 30) * 0.04;
        else k = 1 + 0.8 * Math.exp(-(u - FURY_BURST) * 10) + 0.25 * (1 - THREE.MathUtils.smoothstep(u, 0.7, 0.95));
      }
      const s = (0.8 + Math.sin(this.clock * 12) * 0.05) * k;
      m.aura.scale.set(s, 1.3 * k, s);
      m.aura.position.y = 1.1 + (r.furyAnim > 0 ? Math.max(0, m.body.position.y) : 0);
    }
    m.root.visible = !(r.invuln > 0 && r.hitT <= 0 && r.stun <= 0 && Math.floor(this.clock * 12) % 2 === 0);
    this.bobPet(m);
    this.updateStatusFx(r, dt);
    if (r.bubbleT > 0 && (r.bubbleT -= dt) <= 0) r.bubble.style.display = "none";
    if (r.out) {
      m.root.visible = true;
      m.aura.visible = false;
      animateRunner(m, "sad", this.clock + m.seed, 1, dt);
      r.trail.update(m.root, false, 0, 0, false, dt);
      return;
    }

    const g = this.track.groundAt(r.pos.x, r.pos.z);
    m.shadow.visible = g !== null && g <= r.pos.y + 0.05;
    if (g !== null && m.shadow.visible) {
      const hgt = r.pos.y - g;
      m.shadow.position.y = -hgt + 0.03;
      m.shadow.scale.setScalar(Math.max(0.4, 1 - hgt * 0.12));
    }

    const fast = r.dashing || r.boostT > 0 || r.furyT > 0 || !!r.flight;
    const gait = Math.min(1.3, move / 13);
    r.runT += dt * (5.5 + gait * 7.5);
    const stepIdx = Math.floor(r.runT / Math.PI);
    if (stepIdx !== r.stepPhase) {
      r.stepPhase = stepIdx;
      if (r.isPlayer && r.onGround && move > 2) this.sound.play("step");
    }
    if (r.flip > 0) { r.flip += dt * 2.2; if (r.flip >= 1) r.flip = 0; }
    const lean = (r.isPlayer ? -m.turn * 0.25 : -r.vel.x * 0.025) + THREE.MathUtils.clamp(path.curvature(r.pos.z) * Math.max(0, r.speed) * 0.4, -0.2, 0.2);
    m.accel = damp(m.accel, THREE.MathUtils.clamp((move - r.lastMove) / Math.max(dt, 1e-3) / 15, -1, 1), 6, dt);
    r.lastMove = move;
    m.land = r.landT / 0.18;
    const clock = this.clock + m.seed;
    const twirling = r.diving && (r.dropping || !r.onGround) && !r.flight && r.hitT <= 0 && r.stun <= 0 && r.furyAnim <= 0 && (g === null || r.pos.y - g > 2.5);
    if (twirling) r.twirl = (r.twirl + dt * (r.isPlayer ? 10 + 14 * this.diveCharge : 18)) % (Math.PI * 2);
    else r.twirl = 0;
    if (twirling) animateRunner(m, "dive", r.twirl, 1, dt);
    else if (r.dropping) {
      const near = g !== null && r.pos.y - g < 4;
      animateRunner(m, this.time < 0.55 ? "exit" : near ? "fall" : "glide", clock, 1, dt, -r.vel.x * 0.04);
    }
    else if (r.flight) animateRunner(m, r.flight.t < 0.6 ? "super" : "fall", clock, 1, dt, -r.vel.x * 0.05);
    else if (r.furyAnim > 0) animateRunner(m, "fury", 1 - r.furyAnim / FURY_ANIM, 1, dt);
    else if (r.hitT > 0) animateRunner(m, r.hitKind, r.hitKind === "knock" ? clock : 1 - r.hitT / r.hitMax, 1, dt);
    else if (r.knock > 0 && !r.onGround) animateRunner(m, "knock", clock, 1, dt);
    else if (r.stun > 0) animateRunner(m, "stun", clock, 1, dt);
    else if (r.spin > 0) animateRunner(m, "spin", 1 - r.spin / 0.5, 1, dt);
    else if (r.tired > 0 && r.onGround) animateRunner(m, "tired", clock, 1, dt);
    else if (r.stumble > 0 && r.onGround) animateRunner(m, "land", clock, 1, dt);
    else if (!r.onGround) {
      if (r.flip > 0) animateRunner(m, "flip", r.flip, 1, dt);
      else animateRunner(m, "jump", clock, THREE.MathUtils.clamp(r.vel.y / 11, -1, 1), dt, lean);
    } else if (move > 0.5) animateRunner(m, fast ? "dash" : "run", r.runT, gait, dt, lean);
    else if (r.landT > 0) animateRunner(m, "land", clock, 1, dt);
    else if (done || (r === this.player && this.outcome === "alive")) animateRunner(m, this.ranking().indexOf(r) < 3 ? "cheer" : "sad", clock, 1, dt);
    else animateRunner(m, "idle", clock, 1, dt);

    const color = this.speedColor(r);
    const strong = r.boostT > 0 || r.furyT > 0 || r.st.shoes > 0 || !!r.flight;
    r.trail.update(m.root, fast && move > 4 && !r.dropping, color, strong ? 1 : 0.8, r.onGround, dt);
    if (twirling && (r.isPlayer || r.pos.distanceToSquared(this.player.pos) < 900) && Math.random() < dt * (r.isPlayer ? 60 : 15)) {
      const a = r.twirl * 1.3;
      this.tmpW.copy(m.root.position);
      this.tmpW.x += Math.cos(a) * 0.7;
      this.tmpW.z += Math.sin(a) * 0.7;
      this.tmpW.y += 0.3 + Math.random() * 1.4;
      this.bursts.spark(this.tmpW, 0xbfe9ff, 1, 0.6, 0.22, 0.3);
    }
    if (r.dropping && r.isPlayer && Math.random() < dt * 30) {
      this.emitFx(this.tmp.set(r.pos.x + (Math.random() - 0.5) * 8, r.pos.y - 4, r.pos.z + (Math.random() - 0.5) * 8), 0xffffff, 1, 0.5, 0.25, 0.5, -20);
    }
    if (r.pos.distanceToSquared((this.watch ?? this.player).pos) > 900) return;
    if (r.hitT > 0 && r.hitKind !== "knock") {
      const u = 1 - r.hitT / r.hitMax;
      if (u > 0.3 && u < 0.62 && Math.random() < dt * 14) {
        m.head.getWorldPosition(this.tmpW);
        const a = this.clock * 9;
        this.tmpW.x += Math.cos(a) * 0.35; this.tmpW.z += Math.sin(a) * 0.35; this.tmpW.y += 0.45;
        this.bursts.spark(this.tmpW, 0xffe14d, 1, 0.3, 0.2, 0.35);
      }
    }
    if (r.stun > 0 && Math.random() < dt * 8) this.emitFx(this.tmp.set(r.pos.x, r.pos.y + 2.3, r.pos.z), 0xffe14d, 1, 1.2, 0.3, 0.5, 0);
    if (fast && move > 4 && !r.dropping) {
      const yaw = m.root.rotation.y;
      if (Math.random() < dt * (r.isPlayer ? 45 : 10)) {
        this.tmpW.copy(m.root.position);
        this.tmpW.x += (Math.random() - 0.5) * 0.8;
        this.tmpW.y += 0.15 + Math.random() * 1.3;
        this.tmpW.z += (Math.random() - 0.5) * 0.8;
        this.bursts.spark(this.tmpW, color, 1, 1.2, 0.2, 0.4, this.tmpD.set(Math.sin(yaw) * 3, r.furyT > 0 ? 3 : 0, Math.cos(yaw) * 3));
      }
      if (r.isPlayer && strong && r.onGround && (r.ringT -= dt) <= 0) {
        r.ringT = 0.18;
        this.tmpW.copy(m.root.position).y += 0.08;
        this.bursts.shock(this.tmpW, color, 1.1, 0.25);
      }
    }
    if (r.onGround && Math.abs(r.speed) > 6 && Math.random() < dt * (r.isPlayer ? 10 : 3)) {
      this.emitFx(this.tmp.set(r.pos.x, r.pos.y + 0.08, r.pos.z + 0.2), 0xfff4e0, 1, 0.8, 0.35, 0.4, -0.5);
    }
  }

  private collide(r: Racer) {
    for (const o of this.track.obstacles) {
      const dz = r.pos.z - o.cz;
      if (Math.abs(dz) > 6) continue;
      const dy = r.pos.y - o.y;
      switch (o.kind) {
        case "hurdle":
          if (Math.abs(dz) < 0.45 && Math.abs(r.pos.x - o.x) < o.w / 2 && dy < o.h) this.hit(r, true);
          break;
        case "block":
          if (Math.abs(dz) < 1.1 && Math.abs(r.pos.x - o.cx) < o.w / 2 + 0.3 && dy < o.h) {
            if (r.furyT <= 0 && r.st.shoes <= 0 && (r.invuln <= 0 || r.hitT > 0)) {
              this.hit(r);
              r.pos.z = o.z + 1.15;
            }
          }
          break;
        case "spinner": {
          if (dy > o.h + 0.1) break;
          const dx = r.pos.x - o.x;
          // bar lies along local x rotated by angle around y
          const bx = Math.cos(o.angle), bz = -Math.sin(o.angle);
          const along = dx * bx + dz * bz;
          const perp = Math.abs(-dx * bz + dz * bx);
          if (Math.abs(along) < o.w / 2 && perp < 0.5) this.hit(r);
          break;
        }
        case "boulder":
          if (o.active && Math.hypot(dz, r.pos.x - o.x) < 1.3 && dy < 1.8) this.hit(r);
          break;
        case "flame":
          if (o.active && Math.hypot(dz, r.pos.x - o.x) < o.w / 2 + 0.2 && dy < o.h) this.hit(r);
          break;
        case "dash":
          if (Math.abs(dz) < 2.5 && Math.abs(r.pos.x - o.x) < o.w / 2 && dy < 0.5) {
            const bt = this.boostTime(r, 1.5);
            if (r.boostT < bt - 0.3) {
              if (r.isPlayer) this.sound.play("boost");
              this.burst(r, "pad");
              r.boostKind = "pad";
            }
            r.boostT = bt;
          }
          break;
        case "super":
          if (Math.abs(dz) < 2.6 && Math.abs(r.pos.x - o.x) < o.w / 2 + 0.3 && dy < 2.5 && dy > -0.5) {
            this.startSuper(r, o);
            return;
          }
          break;
        case "wall":
          if (Math.abs(dz) < 0.9 && Math.abs(r.pos.x - o.x) < o.w / 2 + 0.3 && dy < o.h) {
            if (r.furyT <= 0 && r.st.shoes <= 0) {
              this.hit(r);
              r.pos.z = o.z + 0.95;
            }
          }
          break;
        case "xpad":
          if (Math.abs(dz) < o.w / 2 && Math.abs(r.pos.x - o.x) < o.w / 2 && dy < 0.4 && r.onGround && r.invuln <= 0 && !this.blocked(r)) this.knockBack(r);
          break;
        case "zap":
          if (Math.abs(dz) < 0.6 && Math.abs(r.pos.x - o.cx) < o.w / 2 && dy < o.h && r.invuln <= 0 && !this.blocked(r)) {
            this.stunRacer(r, 1.1);
            this.emitFx(this.tmp.copy(r.pos).setY(r.pos.y + 1), 0x7ef0ff, 20, 5, 0.4, 0.5, 0);
            if (r.isPlayer) this.sound.play("zap");
          }
          break;
        case "hammer": {
          const L = o.range * 1.6;
          const hy = L * (1 - Math.cos(o.angle));
          if (Math.abs(dz) < 1.3 && Math.abs(r.pos.x - o.cx) < 1.4 && dy < hy + 2.2 && dy > hy - 2.6) this.hit(r);
          break;
        }
      }
    }
  }

  private ai(r: Racer, dt: number): [number, number, boolean] {
    const t = this.track;
    r.aiT -= dt;
    if (r.aiT <= 0) {
      r.aiT = 1 + Math.random() * 2;
      r.lane = (Math.random() - 0.5) * 1.2;
      r.aiDash = r.stamina > 0.6 && Math.random() < 0.7;
    }
    if (r.stamina < 0.15) r.aiDash = false;
    if (r.fury >= 1) { r.aiDash = false; if (this.canFury(r)) this.doFury(r); }
    if (r.power && r.roll <= 0 && (r.aiItem -= dt) <= 0) this.activate(r);
    if (r.st.tray > 0 && Math.random() < dt * 3) this.doJump(r);

    const ahead = t.nextSegment(r.pos.z - 6);
    const cur = t.segmentAt(r.pos.z) ?? ahead;
    let tx = ahead.x + r.lane * (ahead.w / 2 - 1.5);
    if (cur !== ahead) tx = THREE.MathUtils.clamp(tx, Math.max(cur.x - cur.w / 2, ahead.x - ahead.w / 2) + 1, Math.min(cur.x + cur.w / 2, ahead.x + ahead.w / 2) - 1);

    // rubber band
    const gap = r.pos.z - this.player.pos.z;
    r.maxSpeed = baseSpeed(r.def) * r.skill * (gap > 40 ? 1.08 : gap < -60 ? 0.95 : 1);

    if (!r.power) {
      const cap = this.capsules.find((c) => c.cool <= 0 && r.pos.z - c.pos.z > 0 && r.pos.z - c.pos.z < 14 && Math.abs(c.pos.x - r.pos.x) < 3);
      if (cap) tx = cap.pos.x;
    }
    for (const tr of this.traps) {
      const d = r.pos.z - tr.pos.z;
      if (d > 0 && d < 8 && tr.id !== "orb" && !this.ally(tr.owner, r) && Math.abs(tr.pos.x - r.pos.x) < 1.8) tx = tr.pos.x + (tr.pos.x > cur.x ? -2.2 : 2.2);
    }

    for (const o of t.obstacles) {
      const d = r.pos.z - o.cz;
      if (d < 0 || d > 12) continue;
      if (o.kind === "xpad" && d < 7 && Math.abs(o.x - r.pos.x) < 1.8) {
        tx = o.x + (o.x > cur.x ? -2 : 2);
        continue;
      }
      if (o.kind === "zap" && d < 8) {
        const left = o.cx - o.w / 2 - (cur.x - cur.w / 2);
        const right = cur.x + cur.w / 2 - (o.cx + o.w / 2);
        tx = left > right ? o.cx - o.w / 2 - 1 : o.cx + o.w / 2 + 1;
        continue;
      }
      if (o.kind === "mud" && d < 8) {
        tx = o.x > cur.x ? cur.x - cur.w / 2 + 1 : cur.x + cur.w / 2 - 1;
        continue;
      }
      if ((o.kind === "boulder" || o.kind === "flame") && Math.abs(o.x - r.pos.x) < 2) {
        const left = o.x - (cur.x - cur.w / 2), right = cur.x + cur.w / 2 - o.x;
        tx = left > right ? o.x - 2.2 : o.x + 2.2;
        continue;
      }
      if (o.kind === "hurdle" && d < 2.2 + r.speed * 0.12 && r.onGround) {
        if (!r.hitSet.has(o)) {
          r.hitSet.add(o);
          if (Math.random() < 0.82 + this.map.difficulty * 0.04) this.doJump(r);
        }
      } else if (o.kind === "block" && d < 8) {
        const left = o.cx - o.w / 2 - (cur.x - cur.w / 2);
        const right = cur.x + cur.w / 2 - (o.cx + o.w / 2);
        tx = left > right ? o.cx - o.w / 2 - 1.2 : o.cx + o.w / 2 + 1.2;
      } else if (o.kind === "spinner" && d < o.w / 2 + 1 && r.onGround) {
        this.doJump(r);
      } else if (o.kind === "dash" && Math.abs(o.x - r.pos.x) < 4) {
        tx = o.x;
      } else if (o.kind === "super") {
        tx = o.x + r.lane * 3;
      } else if (o.kind === "wall" && d < 10) {
        tx = o.x > cur.x ? cur.x - cur.w * 0.3 : cur.x + cur.w * 0.3;
        break;
      } else if (o.kind === "hammer" && d < 6) {
        tx = o.cx > cur.x ? cur.x - cur.w * 0.35 : cur.x + cur.w * 0.35;
      }
    }

    // gaps
    const look = t.groundAt(r.pos.x, r.pos.z - 1.5);
    if (r.onGround && look === null) this.doJump(r);
    if (!r.onGround && r.jumps === 1 && r.vel.y < 2 && t.groundAt(r.pos.x, r.pos.z - 2) === null) this.doJump(r);
    const ng = t.groundAt(r.pos.x, r.pos.z - 3);
    if (!r.onGround && r.jumps === 1 && r.vel.y < 0 && ng !== null && ng > r.pos.y - 0.5) this.doJump(r);

    if (this.stompOn && r.onGround && Math.random() < dt * 0.5) {
      const near = this.racers.find((o) => !this.ally(o, r) && !o.out && r.pos.z - o.pos.z > 1 && r.pos.z - o.pos.z < 4 && Math.abs(o.pos.x - r.pos.x) < 1);
      if (near) this.doJump(r);
    }
    const side = THREE.MathUtils.clamp((tx - r.pos.x) * 0.8 - this.drift(r) / 8.5, -1, 1);
    return [1, side, r.aiDash];
  }

  // ---------- items ----------

  private spawnCapsules() {
    const t = this.track;
    let last = 40;
    for (const s of t.segments) {
      if (["start", "end", "stone", "launch", "landing"].includes(s.tag) || s.bridge) continue;
      if (last - s.z0 < 90) continue;
      const z = s.z0 - 6;
      if (t.obstacles.some((o) => Math.abs(o.z - z) < 4)) continue;
      last = s.z0;
      const n = 4;
      for (let i = 0; i < n; i++) {
        const x = s.x + (i / (n - 1) - 0.5) * (s.w - 4);
        const pos = new THREE.Vector3(x, t.heightOn(s, z) + 1.1, z);
        const mesh = this.items.capsule(this.mode === "item2");
        t.path.world(pos, mesh.position);
        this.scene.add(mesh);
        this.capsules.push({ pos, mesh, cool: 0 });
      }
    }
  }

  private ahead(r: Racer, range = Infinity) {
    const order = this.ranking();
    for (let i = order.indexOf(r) - 1; i >= 0; i--) {
      const o = order[i];
      if (!this.ally(o, r) && !o.out && o.finishTime === null && !o.dropping) return r.pos.z - o.pos.z <= range ? o : null;
    }
    return null;
  }

  private leader(r: Racer) {
    return this.ranking().find((o) => !this.ally(o, r) && !o.out && o.finishTime === null) ?? null;
  }

  private groundPoint(x: number, z: number) {
    const t = this.track;
    const s = t.nextSegment(z);
    const cz = THREE.MathUtils.clamp(z, s.z1 + 1, s.z0 - 1);
    return new THREE.Vector3(THREE.MathUtils.clamp(x, s.x - s.w / 2 + 1, s.x + s.w / 2 - 1), t.heightOn(s, cz), cz);
  }

  private facing(r: Racer): [number, number] {
    return r.isPlayer ? [-Math.sin(r.yaw), Math.cos(r.yaw)] : [0, 1];
  }

  private trap(id: Trap["id"], owner: Racer, pos: THREE.Vector3, life = 20) {
    const k = this.items;
    const mesh = id === "hive" ? k.hive() : id === "bucket" ? k.bucket() : id === "jack" ? k.jack() : id === "mole" ? k.mole()
      : id === "mushroom" ? k.mushroom() : id === "orb" ? k.orb() : k.zone(0x7dffcf, 3.2);
    if (id === "bucket") mesh.children.forEach((c) => { c.position.y += 0.45; });
    this.track.path.place(mesh, pos.x, pos.y, pos.z);
    this.scene.add(mesh);
    this.traps.push({ id, owner, pos, mesh, life, age: 0 });
  }

  private throwBomb(owner: Racer, from: THREE.Vector3, to: THREE.Vector3) {
    const mesh = this.items.projectile("bomb");
    this.scene.add(mesh);
    this.shots.push({ id: "bomb", owner, target: null, pos: from.clone(), mesh, life: 2, from, to, t: 0 });
  }

  private activate(r: Racer) {
    const id = r.power;
    if (!id || r.roll > 0 || r.out || r.finishTime !== null || r.dropping || r.st.frog > 0) return;
    if (id === "cannon" && (!r.onGround || r.flight)) { if (!r.isPlayer) r.aiItem = 0.3; return; }
    const homing = id === "tray" || id === "chicken" || id === "lock" || id === "ghost" || id === "penguin";
    const target = homing ? this.ahead(r, RANGE[id]) : null;
    if (homing && !target) {
      if (r.isPlayer) this.say("사거리 안에 대상이 없어요", 0.8);
      else r.aiItem = 1;
      return;
    }
    r.power = null;
    if (r.isPlayer) this.sound.play("use");
    const st = r.st;
    switch (id) {
      case "potion":
        st.potion = 3;
        r.tired = 0;
        r.stamina = Math.min(r.maxStamina, r.stamina + 0.3);
        break;
      case "shoes":
      case "fairy":
        st.shoes = 6;
        r.hitT = r.stun = r.tired = r.spin = r.stumble = 0;
        st.curse = st.lock = st.ghost = st.tray = st.mole = 0;
        if (r.isPlayer) this.sound.play("boost");
        this.burst(r, "pad");
        break;
      case "shield":
      case "knight":
        st.shield = 8;
        if (r.isPlayer) this.sound.play("shield");
        break;
      case "hive":
      case "bucket":
      case "jack":
      case "mole":
        this.trap(id, r, this.groundPoint(r.pos.x, r.pos.z + 1.5));
        break;
      case "mushroom":
        for (const dx of [-2, 0, 2]) this.trap("mushroom", r, this.groundPoint(r.pos.x + dx, r.pos.z + 1.5));
        break;
      case "cloud": {
        const lead = this.leader(r);
        if (lead) {
          lead.st.cloud = 3;
          if (lead.isPlayer) this.say("먹구름이 다가와요!", 1.2);
        }
        break;
      }
      case "octopus":
      case "octo2": {
        const lead = this.leader(r);
        if (!lead) break;
        const mesh = this.items.projectile(id);
        this.scene.add(mesh);
        this.shots.push({ id, owner: r, target: lead, pos: r.pos.clone().setY(r.pos.y + 2), mesh, life: 10, hit: new Set(), orbit: 0 });
        if (lead.isPlayer) this.say(`${POWERS[id].name}가 날아와요!`, 1.2);
        break;
      }
      case "witch": {
        const mesh = this.items.projectile(id);
        this.scene.add(mesh);
        this.shots.push({ id, owner: r, target: null, pos: r.pos.clone().setY(r.pos.y + 6), mesh, life: 2.2, drops: 0 });
        break;
      }
      case "bomb": {
        const from = r.pos.clone().setY(r.pos.y + 1.5);
        const [fx, fz] = this.facing(r);
        this.throwBomb(r, from, this.groundPoint(r.pos.x + fx * 22, r.pos.z - fz * 22));
        break;
      }
      case "cannon": {
        const t = this.track;
        const [fx, fz] = this.facing(r);
        let z = THREE.MathUtils.clamp(r.pos.z - fz * 55, t.finishZ + 5, 10);
        const s = t.nextSegment(z);
        z = THREE.MathUtils.clamp(z, s.z1 + 4, s.z0 - 4);
        const seg = t.segmentAt(z) ?? s;
        const x = THREE.MathUtils.clamp(r.pos.x + fx * 55, seg.x - seg.w / 2 + 2, seg.x + seg.w / 2 - 2);
        r.furyAnim = 0;
        const gun = this.items.cannon();
        t.path.place(gun, r.pos.x, r.pos.y, r.pos.z);
        gun.rotation.y = r.model.root.rotation.y;
        this.scene.add(gun);
        this.bolts.push({ mesh: gun, t: 1.5 });
        this.launch(r, new THREE.Vector3(x, t.heightOn(seg, z), z), 9, 1.3);
        this.emitFx(r.pos, 0xffa040, 30, 7, 0.6, 0.7, 1);
        this.burst(r, "super");
        if (r.isPlayer) this.sound.play("spring");
        break;
      }
      case "curse":
      case "ghosts": {
        const vs = this.racers.filter((o) => !this.ally(o, r) && o.rank < r.rank && !o.out && o.finishTime === null && r.pos.z - o.pos.z <= RANGE[id]!);
        for (const o of vs) this.fire(r, o, id);
        if (!vs.length && r.isPlayer) this.say("사거리 안에 대상이 없어요", 0.8);
        break;
      }
      default:
        if (target) this.fire(r, target, id);
    }
  }

  private fire(owner: Racer, target: Racer, id: PowerId) {
    const mesh = this.items.projectile(id);
    this.scene.add(mesh);
    this.shots.push({ id, owner, target, pos: owner.pos.clone().setY(owner.pos.y + 1.5), mesh, life: 4 });
  }

  private shock(v: Racer, t: number) {
    this.stunRacer(v, t);
    this.emitFx(this.tmp.copy(v.pos).setY(v.pos.y + 1), 0xffe14d, 16, 5, 0.4, 0.5, 0);
    if (v.pos.distanceTo(this.player.pos) < 30) this.sound.play("zap");
  }

  private applyShot(id: PowerId, v: Racer) {
    if (this.blocked(v)) return;
    if (v.flight && (id === "chicken" || id === "penguin")) { v.st.curse = Math.max(v.st.curse, 2); return; }
    switch (id) {
      case "tray": v.st.tray = 7; v.trayHp = 6; break;
      case "chicken": this.knockBack(v, 10, -5); break;
      case "penguin": this.knockBack(v, 11, -7); v.stamina = Math.max(0, v.stamina - 0.5); break;
      case "lock": v.st.lock = 5; v.spin = 0.5; break;
      case "ghost": case "ghosts": v.st.ghost = 4; break;
      case "curse": v.st.curse = 4; break;
      case "octopus": case "octo2": this.shock(v, 1.4); break;
    }
    if (id !== "chicken" && id !== "penguin" && id !== "octopus" && id !== "octo2") this.gainFury(v, 0.12);
    if (v.isPlayer) {
      this.sound.play("hit");
      this.say(`${POWERS[id].name}!`, 1, POWERS[id].icon);
    } else this.ouch(v);
  }

  private updateItems(dt: number) {
    const path = this.track.path;
    const pz = (this.watch ?? this.player).pos.z;
    for (const c of this.capsules) {
      if (c.cool > 0) { c.cool -= dt; c.mesh.visible = false; continue; }
      c.mesh.visible = Math.abs(c.pos.z - pz) < 120;
      if (c.mesh.visible) {
        c.mesh.rotation.y = this.clock * 2 + c.pos.x;
        c.mesh.position.y = c.pos.y + Math.sin(this.clock * 3 + c.pos.x) * 0.15;
      }
      for (const r of this.racers) {
        if (r.power || r.out || r.st.frog > 0 || r.finishTime !== null) continue;
        if (Math.abs(r.pos.z - c.pos.z) < 1.2 && Math.abs(r.pos.x - c.pos.x) < 1.2 && Math.abs(r.pos.y + 1 - c.pos.y) < 1.6) {
          c.cool = 3;
          r.power = rollPower(this.racers.length > 1 ? (r.rank - 1) / (this.racers.length - 1) : 0.5, this.mode === "item2");
          r.roll = 0.8;
          r.aiItem = 0.5 + Math.random() * 2.5;
          this.emitFx(c.pos, this.mode === "item2" ? 0xc084fc : 0x60a5fa, 10, 3, 0.35, 0.4, 0);
          if (r.isPlayer) this.sound.play("item");
          break;
        }
      }
    }

    for (const r of this.racers) {
      if (r.st.cloud > 0 && (r.st.cloud -= dt) <= 0) {
        r.st.cloud = 0;
        const bolt = this.items.bolt();
        path.world(r.pos, bolt.position);
        this.scene.add(bolt);
        this.bolts.push({ mesh: bolt, t: 0.35 });
        if (r.pos.distanceTo(this.player.pos) < 40) this.sound.play("zap");
        for (const o of this.racers) {
          if (o.pos.distanceTo(r.pos) < 4 && !this.blocked(o)) this.shock(o, 1.3);
        }
      }
    }
    this.bolts = this.bolts.filter((b) => {
      b.t -= dt;
      if (b.t <= 0) b.mesh.removeFromParent();
      return b.t > 0;
    });

    const current = this.shots;
    this.shots = [];
    const kept = current.filter((s) => {
      s.life -= dt;
      let keep = s.life > 0;
      if (s.from && s.to) {
        s.t = Math.min(1, s.t! + dt / 0.7);
        superArc(s.from, s.to, 5, s.t, s.pos);
        if (s.t >= 1) {
          this.trap("zone", s.owner, s.to.clone(), 2.5);
          this.emitFx(s.to, 0xff6ec7, 24, 6, 0.5, 0.6, 1);
          keep = false;
        }
      } else if (s.id === "witch") {
        s.pos.z -= 40 * dt;
        const seg = this.track.nextSegment(s.pos.z);
        s.pos.x = damp(s.pos.x, seg.x + Math.sin(this.clock * 4) * 3, 3, dt);
        s.pos.y = damp(s.pos.y, this.track.heightOn(seg, s.pos.z) + 7, 4, dt);
        const n = Math.floor((2.2 - s.life) / 0.4);
        if (n > s.drops! && n <= 4) {
          s.drops = n;
          this.throwBomb(s.owner, s.pos.clone(), this.groundPoint(s.pos.x + (Math.random() - 0.5) * 6, s.pos.z - 10));
        }
      } else if (s.target) {
        const v = s.target;
        const octo = s.id === "octopus" || s.id === "octo2";
        const goal = this.tmp.copy(v.pos).setY(v.pos.y + (octo ? 2 : 1.2));
        const dist = s.pos.distanceTo(goal);
        const step = (s.id === "octopus" ? 45 : octo ? 70 : 60) * dt;
        if (v.out || v.finishTime !== null) keep = false;
        else if (s.id === "octopus") {
          for (const o of this.racers) {
            if (o === v || this.ally(o, s.owner) || s.hit!.has(o) || o.out || o.dropping) continue;
            if (Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z) < 2.5) {
              s.hit!.add(o);
              this.applyShot("octopus", o);
              this.trap("orb", s.owner, this.groundPoint(o.pos.x, o.pos.z + 2), 10);
            }
          }
          if (dist <= Math.max(step, 1)) { this.applyShot(s.id, v); keep = false; }
          else s.pos.lerp(goal, step / dist);
        } else if (s.id === "octo2" && (s.orbit! > 0 || dist < 2)) {
          s.orbit! += dt;
          s.pos.set(v.pos.x + Math.cos(s.orbit! * 7) * 1.5, v.pos.y + 2.4, v.pos.z + Math.sin(s.orbit! * 7) * 1.5);
          if (s.orbit! >= 1) { this.applyShot(s.id, v); keep = false; }
        } else if (dist <= Math.max(step, 0.8)) { this.applyShot(s.id, v); keep = false; }
        else s.pos.lerp(goal, step / dist);
      }
      path.place(s.mesh, s.pos.x, s.pos.y, s.pos.z);
      if (s.id === "tray" || s.id === "bomb") s.mesh.rotation.y += this.clock * 8;
      else if (s.id === "lock" || s.id === "curse") s.mesh.rotation.y += Math.sin(this.clock * 6) * 0.6;
      if (!keep) s.mesh.removeFromParent();
      return keep;
    });
    this.shots = [...kept, ...this.shots];

    this.traps = this.traps.filter((tr) => {
      tr.life -= dt;
      tr.age += dt;
      let keep = tr.life > 0;
      if (tr.id === "mole") {
        const seg = this.track.segmentAt(tr.pos.z - 5 * dt);
        if (seg) {
          tr.pos.z -= 5 * dt;
          tr.pos.x = THREE.MathUtils.clamp(tr.pos.x + Math.sin(tr.age * 1.5) * 2 * dt, seg.x - seg.w / 2 + 1, seg.x + seg.w / 2 - 1);
          tr.pos.y = this.track.heightOn(seg, tr.pos.z);
        }
      }
      path.world(tr.pos, tr.mesh.position);
      if (tr.id === "mole") tr.mesh.rotation.y = path.angle(tr.pos.z);
      if (tr.id === "zone" || tr.id === "orb") tr.mesh.rotation.y += dt * 2;
      else if (tr.id === "hive" || tr.id === "bucket") tr.mesh.position.y += Math.abs(Math.sin(tr.age * 5)) * 0.4;
      for (const r of this.racers) {
        if (!keep || r.out || r.dropping || r.flight || r.finishTime !== null) continue;
        const rad = tr.id === "zone" ? 3.2 : 1.1;
        if (Math.hypot(r.pos.x - tr.pos.x, r.pos.z - tr.pos.z) > rad || Math.abs(r.pos.y - tr.pos.y) > 1.5) continue;
        if (tr.id === "orb") {
          r.stamina = Math.min(r.maxStamina, r.stamina + 0.4);
          if (r.isPlayer) this.sound.play("coin");
          keep = false;
          break;
        }
        if (tr.id === "bucket" ? tr.age < 0.8 : this.ally(r, tr.owner)) continue;
        if (tr.id === "zone") {
          if (r.st.frog > 0 || r.invuln > 0 || this.blocked(r)) continue;
          r.animal = Math.floor(Math.random() * ANIMALS.length);
          r.st.frog = 3.5;
          r.power = null;
          r.boostT = 0;
          r.st.potion = 0;
          this.gainFury(r, 0.15);
          this.emitFx(this.tmp.copy(r.pos).setY(r.pos.y + 1), 0x7dffcf, 20, 5, 0.5, 0.6, 0);
          if (r.isPlayer) { this.sound.play("boing"); this.say(`${ANIMALS[r.animal]}(으)로 변신!`, 1, ANIMAL_ICONS[r.animal]); }
          else this.ouch(r);
          continue;
        }
        keep = false;
        if (this.blocked(r)) break;
        if (tr.id === "hive") this.stunRacer(r, 1.4);
        else if (tr.id === "mushroom") this.stunRacer(r, 1);
        else if (tr.id === "jack") this.knockBack(r, 13, -10);
        else if (tr.id === "mole") { r.st.mole = 3.5; r.moleT = 0; }
        else { r.st.bucket = 5; this.gainFury(r, 0.1); if (r.isPlayer) this.sound.play("push"); }
        if (r.isPlayer) this.say(`${POWERS[tr.id].name}!`, 1, POWERS[tr.id].icon);
        else this.ouch(r);
      }
      if (!keep) tr.mesh.removeFromParent();
      return keep;
    });
  }

  private updateStatusFx(r: Racer, dt: number) {
    const root = r.fxRoot;
    root.position.copy(r.model.root.position);
    root.rotation.y = r.model.root.rotation.y;
    const set2 = this.mode === "item2";
    const want: [Status, () => THREE.Object3D, number][] = [
      ["shield", () => (set2 ? this.items.knight() : this.items.shield()), 0],
      ["tray", () => this.items.tray(), 2.5],
      ["bucket", () => this.items.bucket(true), 1.95],
      ["potion", () => this.items.potion(), 1.8],
      ["cloud", () => this.items.cloud(), 4],
      ["frog", () => { const a = this.items.animal(r.animal); a.userData.kind = r.animal; return a; }, 0],
      ["lock", () => this.items.projectile("lock"), 2.7],
      ["ghost", () => this.items.projectile("ghost"), 2.7],
      ["curse", () => this.items.projectile("curse"), 2.7],
      ["mole", () => this.items.mole(), 2.3],
      ["shoes", () => (set2 ? this.items.fairy() : this.items.shoes()), set2 ? 2.0 : 2.7],
    ];
    for (const [k, make, y] of want) {
      let o = r.fxShown.get(k);
      const on = r.st[k] > 0 && !r.out;
      if (on && o && k === "frog" && o.userData.kind !== r.animal) { o.removeFromParent(); o = undefined; }
      if (on && !o) { o = make(); o.position.y = y; root.add(o); r.fxShown.set(k, o); }
      if (!o) continue;
      o.visible = on;
      if (!on) continue;
      if (k === "frog") { o.position.y = r.onGround ? Math.abs(Math.sin(this.clock * 10)) * 0.3 : 0; continue; }
      o.position.y = r.st.frog > 0 ? y * 0.5 : y;
      if (k === "shield") o.scale.setScalar(1 + Math.sin(this.clock * 6) * 0.03);
      else if (k === "ghost" || k === "mole" || k === "cloud" || k === "curse" || k === "lock") o.rotation.y = Math.PI + Math.sin(this.clock * 2.5) * 0.5;
      else if (k !== "bucket") o.rotation.y += dt * 3;
    }
    const frog = r.st.frog > 0 && !r.out;
    r.model.body.visible = !frog;
  }

  private ranking() {
    return [...this.racers].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      if (a.out !== b.out) return a.out ? 1 : -1;
      return (a.pos.z + (a.dropping ? a.pos.y : 0)) - (b.pos.z + (b.dropping ? b.pos.y : 0));
    });
  }

  private updateCamera(dt: number) {
    let pos: THREE.Vector3, look: THREE.Vector3, fov = 60, offsetY = 0;
    if (this.phase === "menu") {
      const wide = this.host.clientWidth >= 768;
      const dist = this.closeUp ? 4.6 : 5.4;
      const off = -dist * 0.3 * this.camera.aspect;
      if (wide) {
        pos = new THREE.Vector3(off, 1.8, 2 + dist);
        look = new THREE.Vector3(off, 1.15, 2);
      } else {
        pos = new THREE.Vector3(0, 1.8, 2 + 11);
        look = new THREE.Vector3(0, 1.1, 2);
        offsetY = 0.31;
      }
      fov = 50;
    } else if (this.podium) {
      const a = this.podiumAt;
      const sw = Math.sin(this.podiumT * 0.4) * 2;
      const d = this.camera.aspect < 1 ? 14 : 9;
      pos = new THREE.Vector3(a.x + sw, a.y + 3, a.z + d);
      look = new THREE.Vector3(a.x, a.y + 2.2, a.z);
      fov = 55;
    } else {
      const pl = this.watch ?? this.player;
      const p = pl.pos;
      const t = this.track;
      const portrait = this.camera.aspect < 1;
      const fast = pl.dashing || pl.boostT > 0 || pl.furyT > 0 || !!pl.flight;
      const chased = this.chaser?.visible && this.chaserZ - p.z < 30 ? 1 : 0;
      const back = (portrait ? 9 : 6.2) + (fast ? 0.7 : 0) + chased * 1.5;
      this.dropCam = damp(this.dropCam, pl.dropping ? 1 : 0, 3, dt);
      const dc = this.dropCam;
      // follow the ground line, only partially tracking jumps
      const base = Math.max(p.y, pl.lastGroundY - 3);
      const air = pl.dropping || !!pl.flight || (!pl.onGround && p.y < pl.lastGroundY - 1.5);
      const ty = air || pl.onGround ? p.y : THREE.MathUtils.lerp(pl.lastGroundY, base, 0.45);
      this.camY = pl.dropping ? ty : damp(this.camY, ty, air ? 12 : 5, dt);
      this.camX = damp(this.camX, p.x, 6, dt);
      const x = this.camX, y = this.camY;
      const mid = t.nextSegment(p.z).x;
      const exitK = pl.dropping ? THREE.MathUtils.smoothstep(this.time, 0.2, 1.4) : 1;
      pos = new THREE.Vector3(mid + (x - mid) * 0.9, y + (portrait ? 4.2 : 2.9) + chased * 1.2 + dc * 0.6 * exitK, p.z + back + dc * 0.4);
      look = new THREE.Vector3(x, y + 1.5 - dc * 1.6 * exitK, p.z - 8 + dc * 5);
      if (pl.dropping && this.time < 0.9 && this.phase === "racing") {
        // stay inside the cabin opening until the racers clear the hatch
        const k = THREE.MathUtils.smoothstep(this.time, 0, 0.9);
        pos = new THREE.Vector3(p.x * 0.6, p.y + 3 - k * 0.5, PLANE_Z + 5.5 - k * 1);
        look = new THREE.Vector3(p.x, p.y + 0.8, p.z - 1.5);
      } else if (this.phase === "countdown" || (this.phase === "paused" && this.prevPhase === "countdown")) {
        const k = 1 - Math.max(0, this.countdown) / 3;
        pos = new THREE.Vector3(p.x * 0.6 + Math.sin(k * 2) * 0.6, DROP_H + 3.6 - k * 0.6, PLANE_Z + 7.2 - k * 1.2);
        look = new THREE.Vector3(p.x * 0.6, DROP_H + 1.1, PLANE_Z - 3);
      } else if (!this.watch && (pl.finishTime !== null || this.outcome !== null)) {
        pos = new THREE.Vector3(x + 3, y + 3, p.z + 6);
        look = new THREE.Vector3(x, y + 1, p.z);
      }
      fov = (portrait ? 72 : 62) + ((fast && pl.furyAnim <= 0) || pl.diving ? 9 : 0) + (pl.boostT > 0 ? 4 : 0) + this.kick * 10;
    }
    if (this.phase !== "menu" && this.phase !== "countdown" && this.player.finishTime === null) {
      this.camPos.x = damp(this.camPos.x, pos.x, 10, dt);
      const ky = (this.player.dropping && this.time > 0.6) || this.player.flight ? 30 : 8;
      this.camPos.y = damp(this.camPos.y, pos.y, ky, dt);
      this.camPos.z = damp(this.camPos.z, pos.z, 14, dt);
      this.camLook.x = damp(this.camLook.x, look.x, 10, dt);
      this.camLook.y = damp(this.camLook.y, look.y, ky, dt);
      this.camLook.z = damp(this.camLook.z, look.z, 16, dt);
    } else {
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 5));
      this.camLook.lerp(look, 1 - Math.exp(-dt * 7));
    }
    const path = this.track.path;
    path.world(this.camPos, this.camera.position);
    path.world(this.camLook, this.lookW);
    if (this.phase === "racing" && this.player.finishTime === null) {
      if (this.camKeys.has("KeyQ")) this.orbitT += dt * 2.4;
      if (this.camKeys.has("KeyE")) this.orbitT -= dt * 2.4;
      this.orbit = damp(this.orbit, this.orbitT, 12, dt);
      this.pitch = damp(this.pitch, this.pitchT, 12, dt);
      const piv = this.player.model.root.position;
      const fu = this.player.furyAnim > 0 && !this.watch ? 1 - this.player.furyAnim / FURY_ANIM : -1;
      const fk = fu < 0 ? 0 : THREE.MathUtils.smoothstep(fu, 0, 0.18) * (1 - THREE.MathUtils.smoothstep(fu, 0.82, 1));
      const fa = fk * (2.5 - fu * 0.9);
      if (fk > 0) {
        const cp = this.camera.position;
        const close = 0.62 + (fu > FURY_BURST ? 0.18 * Math.exp(-(fu - FURY_BURST) * 8) : 0);
        cp.x = THREE.MathUtils.lerp(cp.x, piv.x + (cp.x - piv.x) * close, fk);
        cp.z = THREE.MathUtils.lerp(cp.z, piv.z + (cp.z - piv.z) * close, fk);
        cp.y = THREE.MathUtils.lerp(cp.y, piv.y + 1.9, fk);
        this.lookW.x = THREE.MathUtils.lerp(this.lookW.x, piv.x, fk);
        this.lookW.z = THREE.MathUtils.lerp(this.lookW.z, piv.z, fk);
        this.lookW.y = THREE.MathUtils.lerp(this.lookW.y, piv.y + 1.25 + Math.max(0, this.player.model.body.position.y) * 0.6, fk);
      }
      const ang = Math.atan2(Math.sin(this.orbit + fa), Math.cos(this.orbit + fa));
      if (Math.abs(ang) > 0.001 || Math.abs(this.pitch) > 0.001) {
        const c = Math.cos(ang), n = Math.sin(ang);
        const rot = (v: THREE.Vector3) => {
          const ox = v.x - piv.x, oz = v.z - piv.z;
          v.x = piv.x + ox * c + oz * n;
          v.z = piv.z - ox * n + oz * c;
        };
        rot(this.camera.position);
        rot(this.lookW);
        const cp = this.camera.position;
        const dist = Math.hypot(cp.x - piv.x, cp.z - piv.z);
        cp.y = Math.max(piv.y + 0.4, cp.y + this.pitch * dist);
        this.lookW.y -= this.pitch * 1.5;
      }
    }
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      this.camera.position.x += Math.sin(this.clock * 55) * this.shake * 0.4;
      this.camera.position.y += Math.sin(this.clock * 47 + 1) * this.shake * 0.4;
    }
    this.camera.lookAt(this.lookW);
    if (this.chaser?.visible) {
      const body = this.chaser.children[0];
      const cp = this.camera.position, ch = this.chaser.position;
      body.visible = Math.hypot(cp.x - ch.x, cp.z - ch.z) > 6.5 || cp.y > ch.y + 10;
    }
    this.camRoll = damp(this.camRoll, this.phase === "racing" ? -this.player.vel.x * 0.003 : 0, 5, dt);
    this.camera.rotateZ(this.camRoll);
    const W = this.host.clientWidth, H = this.host.clientHeight;
    if (offsetY) this.camera.setViewOffset(W, H, 0, H * offsetY, W, H);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = damp(this.camera.fov, fov, this.kick > 0.2 ? 9 : 3.5, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateLabels() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    for (const r of this.racers) {
      const wp = r.model.root.position;
      const v = this.tmp.copy(wp).setY(wp.y + r.model.avatar.eyeY + 0.4).project(this.camera);
      const near = wp.distanceTo(this.camera.position) < 45;
      const show = v.z < 1 && near && (this.phase !== "finished" || (!!this.podium && r.model.root.visible));
      r.label.style.display = show ? "block" : "none";
      if (show) r.label.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px,${(-v.y * 0.5 + 0.5) * h}px) translate(-50%,-100%)`;
    }
  }

  private emit() {
    const order = this.ranking();
    const racers: RacerHud[] = order.map((r, i) => ({
      name: r.isPlayer ? `${r.def.name} (나)` : r.def.name,
      color: this.team ? (r.team === 0 ? "#ef4444" : "#3b82f6") : hex(r.def.look.outfit),
      team: r.team,
      avatar: AVATARS[r.def.look.style].file,
      progress: THREE.MathUtils.clamp(r.pos.z / this.track.finishZ, 0, 1),
      isPlayer: r.isPlayer,
      rank: i + 1,
      finishTime: r.finishTime,
      out: r.out,
    }));
    const p = this.player;
    const live = this.racers.length > 0;
    this.onHud({
      phase: this.phase,
      countdown: Math.ceil(this.countdown),
      time: live && p.finishTime !== null ? p.finishTime : this.outcome !== null ? this.endTime : this.time,
      rank: live ? order.indexOf(p) + 1 : 0,
      stamina: live ? p.stamina : 1,
      fury: live ? (p.furyT > 0 ? p.furyT / p.furyMax : p.fury) : 0,
      furyActive: live && p.furyT > 0,
      dashing: live && (p.dashing || p.boostT > 0 || !!p.flight),
      burst: live && this.burstT > 0 ? { id: this.burstId, kind: this.burstKind } : null,
      canLandDash: live && !p.out && !p.dropping && !p.onGround && p.st.lock <= 0 && (p.knock > 0 || (p.hitT <= 0 && (!!p.flight || p.peakY - (this.track.groundAt(p.pos.x, p.pos.z) ?? p.lastGroundY) >= LAND_DASH_H))),
      coins: this.coins,
      racers,
      message: this.message,
      muted: this.sound.muted,
      dropping: live && p.dropping,
      diving: live && p.diving,
      portrait: this.portrait,
      mapName: this.map.name,
      mode: this.mode,
      outcome: this.outcome,
      furyReady: live && this.canFury(p),
      power: live ? p.power : null,
      rolling: live && p.roll > 0,
      lowDash: live && p.overDash > 0,
      exhausted: live && p.tired > 0,
      status: live ? STATUSES.filter((k) => p.st[k] > 0).map((k) => this.mode === "item2" && k === "shoes" ? { icon: "fairy", text: "팅커벨" } : this.mode === "item2" && k === "shield" ? { icon: "knight", text: "유령기사" } : k === "frog" ? { icon: ANIMAL_ICONS[p.animal], text: `${ANIMALS[p.animal]} 변신` } : { icon: POWERS[k].icon, text: STATUS_LABEL[k] }) : [],
      blinded: live && p.st.bucket > 0,
      finalCount: this.finalT !== null && this.finalT <= 10 ? Math.ceil(this.finalT) : null,
      chaser: this.chaser && live && !p.out ? Math.max(0, this.chaserZ - 4 - p.pos.z) : null,
      team: this.team,
      chat: this.log,
      spectating: this.watch?.def.name ?? null,
      podium: !!this.podium,
      taunt: this.finalT !== null && this.finalT > 10,
      minimap: this.mini,
      dots: racers.map((h, i) => ({ ...this.miniMap(order[i].model.root.position), me: h.isPlayer, color: h.color })).filter((_, i) => !order[i].out),
    });
  }
}
