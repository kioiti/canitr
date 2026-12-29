import * as THREE from "three";
import type { MapDef } from "./data";

type R = () => number;

const css = (c: THREE.Color) => `#${c.getHexString()}`;
const tone = (c: number, l: number, s = 0, h = 0) => css(new THREE.Color(c).offsetHSL(h, s, l));

function canvas(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")!] as const;
}

function finish(c: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Draws a shape with wrapping so the texture tiles. */
function wrap(S: number, x: number, y: number, f: (x: number, y: number) => void) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    const px = x + ox, py = y + oy;
    if (px > -80 && px < S + 80 && py > -80 && py < S + 80) f(px, py);
  }
}

function blotches(g: CanvasRenderingContext2D, S: number, r: R, base: number, n: number, rad: number, amt: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * S, y = r() * S, s = rad * (0.4 + r());
    const col = new THREE.Color(base).offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * amt);
    const hx = col.getHex();
    const rgb = `${hx >> 16},${(hx >> 8) & 255},${hx & 255}`;
    wrap(S, x, y, (px, py) => {
      const gr = g.createRadialGradient(px, py, 0, px, py, s);
      gr.addColorStop(0, `rgba(${rgb},.5)`);
      gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr;
      g.fillRect(px - s, py - s, s * 2, s * 2);
    });
  }
}

function specks(g: CanvasRenderingContext2D, S: number, r: R, n: number, alpha = 0.08) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
    g.fillRect(r() * S, r() * S, 2, 2);
  }
}

function tiles(g: CanvasRenderingContext2D, S: number, r: R, base: number, n: number, mortar: string, offset = false) {
  g.fillStyle = mortar;
  g.fillRect(0, 0, S, S);
  const w = S / n;
  for (let j = 0; j < n; j++) for (let i = -1; i < n; i++) {
    const x = i * w + (offset && j % 2 ? w / 2 : 0), y = j * w;
    const l = (r() - 0.5) * 0.08;
    const gr = g.createLinearGradient(x, y, x + w, y + w);
    gr.addColorStop(0, tone(base, l + 0.05));
    gr.addColorStop(1, tone(base, l - 0.05));
    g.fillStyle = gr;
    g.beginPath();
    g.roundRect(x + 3, y + 3, w - 6, w - 6, w * 0.15);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,.25)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + 10, y + 8); g.lineTo(x + w - 14, y + 8);
    g.stroke();
  }
}

function grass(g: CanvasRenderingContext2D, S: number, r: R, base: number) {
  g.fillStyle = tone(base, 0);
  g.fillRect(0, 0, S, S);
  blotches(g, S, r, base, 40, 60, 0.14);
  g.lineCap = "round";
  for (let i = 0; i < 1400; i++) {
    const x = r() * S, y = r() * S, h = 4 + r() * 8;
    g.strokeStyle = tone(base, (r() - 0.5) * 0.18, 0.05);
    g.lineWidth = 1.5 + r();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - h); g.stroke();
  }
}

export function roadTexture(road: number, r: R) {
  const W = 512, H = 1024;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = tone(road, 0);
  g.fillRect(0, 0, W, H);
  const lanes = 6, lw = W / lanes;
  for (let i = 0; i < lanes; i++) {
    g.fillStyle = i % 2 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.05)";
    g.fillRect(i * lw, 0, lw, H);
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(0,0,0,.08)" : "rgba(255,255,255,.08)";
    g.fillRect(r() * W, r() * H, 2, 2);
  }
  g.fillStyle = "rgba(255,255,255,.92)";
  for (let i = 1; i < lanes; i++) g.fillRect(i * lw - 2.5, 0, 5, H);
  g.fillRect(6, 0, 6, H); g.fillRect(W - 12, 0, 6, H);
  g.strokeStyle = "rgba(255,255,255,.85)";
  g.lineWidth = 9;
  g.lineJoin = "miter";
  for (let i = 0; i < lanes; i++) {
    const cx = i * lw + lw / 2;
    const y0 = (i % 2) * 256 + 120;
    for (const y of [y0, y0 + 512]) for (let k = 0; k < 2; k++) {
      g.beginPath();
      g.moveTo(cx - 24, y + k * 26 + 18); g.lineTo(cx, y + k * 26); g.lineTo(cx + 24, y + k * 26 + 18);
      g.stroke();
    }
  }
  return finish(c);
}

export function curbTexture(curb: number) {
  const [c, g] = canvas(128);
  g.fillStyle = tone(curb, -0.15);
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = tone(curb, i % 2 ? 0.03 : -0.03);
    g.fillRect(0, i * 32 + 2, 128, 28);
  }
  return finish(c);
}

export function groundTexture(map: MapDef, r: R) {
  const S = 512;
  const [c, g] = canvas(S);
  const b = map.ground;
  switch (map.id) {
    case "meadow":
    case "forest": {
      grass(g, S, r, b);
      const dirt = map.id === "meadow" ? 0xe9cf9a : 0xb89a72;
      g.save();
      g.beginPath();
      for (let y = 0; y <= S; y += 16) g.lineTo(S * 0.24 + Math.sin((y / S) * Math.PI * 4) * 10, y);
      for (let y = S; y >= 0; y -= 16) g.lineTo(S * 0.76 + Math.sin((y / S) * Math.PI * 4 + 1) * 10, y);
      g.closePath();
      g.shadowColor = "rgba(60,40,10,.35)";
      g.shadowBlur = 12;
      g.fillStyle = tone(dirt, 0);
      g.fill();
      g.shadowBlur = 0;
      g.clip();
      blotches(g, S, r, dirt, 30, 50, 0.12);
      for (let i = 0; i < 160; i++) {
        const x = S * 0.25 + r() * S * 0.5, y = r() * S, s = 1.5 + r() * 3.5;
        g.fillStyle = tone(dirt, -0.08);
        g.beginPath(); g.ellipse(x, y + 2, s, s * 0.7, 0, 0, 7); g.fill();
        g.fillStyle = tone(dirt, 0.02 + r() * 0.04);
        g.beginPath(); g.ellipse(x, y, s, s * 0.7, 0, 0, 7); g.fill();
      }
      g.restore();
      if (map.id === "meadow") for (let i = 0; i < 26; i++) {
        const x = r() < 0.5 ? r() * S * 0.2 : S * 0.8 + r() * S * 0.2, y = r() * S;
        g.fillStyle = ["#fff", "#ffe066", "#ff8fab"][i % 3];
        g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill();
      }
      break;
    }
    case "candy": {
      tiles(g, S, r, b, 4, "#e89bbb");
      const cols = ["#fff", "#7bdff2", "#ffe066", "#ff4d6d", "#9b8cff"];
      g.lineCap = "round";
      g.lineWidth = 5;
      for (let i = 0; i < 90; i++) {
        const x = r() * S, y = r() * S, a = r() * 3;
        g.strokeStyle = cols[i % 5];
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10); g.stroke();
      }
      g.fillStyle = "rgba(255,255,255,.55)";
      for (let y = 0; y < S; y += 64) { g.beginPath(); g.arc(S / 2, y + 32, 14, 0, 7); g.fill(); }
      break;
    }
    case "snow": {
      g.fillStyle = tone(b, -0.03);
      g.fillRect(0, 0, S, S);
      blotches(g, S, r, 0xdbe9f8, 40, 70, 0.1);
      g.strokeStyle = "rgba(120,160,210,.25)";
      g.lineWidth = 4;
      for (let y = 32; y < S; y += 64) {
        g.beginPath();
        for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin((x / S) * Math.PI * 6) * 8);
        g.stroke();
      }
      g.fillStyle = "rgba(140,170,210,.18)";
      g.fillRect(S * 0.35, 0, 18, S); g.fillRect(S * 0.62, 0, 18, S);
      specks(g, S, r, 600, 0.06);
      break;
    }
    case "desert":
      tiles(g, S, r, b, 4, tone(b, -0.22), true);
      specks(g, S, r, 2500, 0.1);
      g.strokeStyle = "rgba(120,70,30,.35)";
      g.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const x = r() * S, y = r() * S;
        g.strokeRect(x, y, 24, 24);
        g.beginPath(); g.arc(x + 12, y + 12, 6, 0, 7); g.stroke();
      }
      break;
    case "sky":
      tiles(g, S, r, b, 4, "#b9acdf");
      g.strokeStyle = "rgba(255,200,80,.6)";
      g.lineWidth = 6;
      g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.stroke();
      g.fillStyle = "rgba(255,210,90,.7)";
      for (let y = 64; y < S; y += 128) {
        g.beginPath(); g.moveTo(S / 2, y - 20); g.lineTo(S / 2 + 20, y); g.lineTo(S / 2, y + 20); g.lineTo(S / 2 - 20, y); g.fill();
      }
      break;
    case "volcano": {
      tiles(g, S, r, b, 5, "#1a100e", true);
      specks(g, S, r, 2000, 0.12);
      g.shadowColor = "#ff6a00";
      g.shadowBlur = 10;
      g.strokeStyle = "#ff8a2a";
      g.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        let x = r() * S, y = r() * S;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); }
        g.stroke();
      }
      g.shadowBlur = 0;
      break;
    }
    case "night": {
      const gr = g.createLinearGradient(0, 0, S, 0);
      gr.addColorStop(0, tone(b, -0.1)); gr.addColorStop(0.5, tone(b, 0.05)); gr.addColorStop(1, tone(b, -0.1));
      g.fillStyle = gr;
      g.fillRect(0, 0, S, S);
      g.strokeStyle = "rgba(126,240,255,.3)";
      g.lineWidth = 2;
      for (let i = 0; i <= S; i += 64) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
      }
      g.strokeStyle = "rgba(255,140,200,.6)";
      g.lineWidth = 8;
      for (let y = 0; y < S; y += 256) {
        g.beginPath(); g.moveTo(S / 2 - 60, y + 160); g.lineTo(S / 2, y + 100); g.lineTo(S / 2 + 60, y + 160); g.stroke();
      }
      g.fillStyle = "#fff";
      for (let i = 0; i < 80; i++) g.fillRect(r() * S, r() * S, 2, 2);
      break;
    }
  }
  return finish(c);
}

export function sideTexture(map: MapDef, r: R) {
  const S = 256;
  const [c, g] = canvas(S);
  const b = map.side;
  g.fillStyle = tone(b, 0);
  g.fillRect(0, 0, S, S);
  if (map.id === "desert" || map.id === "sky" || map.id === "night") {
    tiles(g, S, r, b, 4, tone(b, -0.15), true);
  } else {
    blotches(g, S, r, b, 30, 40, 0.15);
    for (let y = 40; y < S; y += 50) {
      g.fillStyle = tone(b, -0.08);
      g.beginPath();
      for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin((x / S) * Math.PI * 4) * 6);
      g.lineTo(S, y + 14); g.lineTo(0, y + 14); g.fill();
    }
    for (let i = 0; i < 40; i++) {
      g.fillStyle = tone(b, r() < 0.5 ? 0.1 : -0.12);
      g.beginPath(); g.ellipse(r() * S, r() * S, 3 + r() * 6, 2 + r() * 4, 0, 0, 7); g.fill();
    }
  }
  // top lip
  const lip = map.id === "candy" ? 0xffffff : map.id === "snow" ? 0xffffff : map.ground;
  g.fillStyle = tone(lip, -0.04);
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(S, 0);
  for (let x = S; x >= 0; x -= 8) g.lineTo(x, 28 + Math.abs(Math.sin((x / S) * Math.PI * 8)) * 18);
  g.fill();
  const sh = g.createLinearGradient(0, 0, 0, S);
  sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.35)");
  g.fillStyle = sh;
  g.fillRect(0, 0, S, S);
  return finish(c);
}

export function floorTexture(map: MapDef, r: R) {
  const S = 512;
  const [c, g] = canvas(S);
  const b = map.floor ?? 0xffffff;
  if (map.id === "meadow" || map.id === "forest") grass(g, S, r, b);
  else if (map.id === "volcano") {
    g.fillStyle = "#ff5a1f";
    g.fillRect(0, 0, S, S);
    blotches(g, S, r, 0xffb020, 40, 60, 0.2);
    for (let i = 0; i < 40; i++) {
      const x = r() * S, y = r() * S, s = 15 + r() * 35;
      wrap(S, x, y, (px, py) => {
        g.fillStyle = "rgba(60,20,10,.85)";
        g.beginPath();
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2, rr = s * (0.7 + ((k * 37) % 10) / 20);
          g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr);
        }
        g.fill();
      });
    }
  } else {
    g.fillStyle = tone(b, 0);
    g.fillRect(0, 0, S, S);
    blotches(g, S, r, b, 50, 70, 0.12);
    specks(g, S, r, 1500, 0.05);
  }
  return finish(c);
}

export function plankTexture(map: MapDef, r: R) {
  const S = 256;
  const [c, g] = canvas(S);
  const base = map.id === "night" ? 0x6d5bd0 : map.id === "volcano" ? 0x7a5a50 : map.id === "candy" ? 0xe0a060 : 0xc68b59;
  for (let i = 0; i < 4; i++) {
    const y = i * 64;
    g.fillStyle = tone(base, (r() - 0.5) * 0.1);
    g.fillRect(0, y, S, 64);
    g.strokeStyle = "rgba(60,30,10,.18)";
    g.lineWidth = 2;
    for (let k = 0; k < 5; k++) {
      const yy = y + 8 + r() * 48;
      g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(80, yy + 6, 160, yy - 6, S, yy); g.stroke();
    }
    g.fillStyle = "rgba(40,20,5,.45)";
    g.fillRect(0, y, S, 4);
    g.fillStyle = "#4a3a30";
    for (const x of [20, S - 20]) { g.beginPath(); g.arc(x, y + 32, 4, 0, 7); g.fill(); }
  }
  return finish(c);
}

export function softDot() {
  const [c, g] = canvas(64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.5, "rgba(255,255,255,.6)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
