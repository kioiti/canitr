export type HairStyle = "short" | "long" | "twin" | "spiky" | "bob" | "pony" | "vivi" | "dark" | "hoodie";

/** CC0 VRoid Studio sample models, stored in public/models. */
export const AVATARS: Record<HairStyle, { file: string }> = {
  bob: { file: "shibu" },
  short: { file: "sakura" },
  spiky: { file: "vita" },
  long: { file: "shino" },
  twin: { file: "twin" },
  pony: { file: "victoria" },
  vivi: { file: "vivi" },
  dark: { file: "dark" },
  hoodie: { file: "hoodie" },
};
export type OutfitStyle = "casual" | "dress" | "armor" | "robe" | "hoodie";
export type HatId = "none" | "cap" | "crown" | "witch" | "bunny" | "cat" | "halo" | "helmet" | "flower";
export type BackId = "none" | "cape" | "angel" | "fairy" | "devil" | "pack";
export type FaceId = "none" | "glasses" | "shades" | "mask" | "star";

export interface Look {
  hair: number;
  skin: number;
  outfit: number;
  accent: number;
  shoes: number;
  style: HairStyle;
  wear: OutfitStyle;
  hat: HatId;
  back: BackId;
  face: FaceId;
  charm: string;
  pet: string;
  /** Which color slots override the model's original colors. */
  dyes?: Partial<Record<"hair" | "skin" | "outfit" | "accent" | "shoes", boolean>>;
}

export interface Stats {
  speed: number;
  accel: number;
  control: number;
  power: number;
}

export const STAT_LABELS: Record<keyof Stats, string> = {
  speed: "최고속도",
  accel: "가속도",
  control: "컨트롤",
  power: "힘",
};

/** Item-only options, expressed in percent. */
export interface Perks {
  furyDur: number;
  furyGain: number;
  gauge: number;
  thrust: number;
  dashSpeed: number;
  landWindow: number;
  landDur: number;
  stompResist: number;
  dodge: number;
  recover: number;
  furyDodge: number;
  luck: number;
}

export const PERK_LABELS: Record<keyof Perks, string> = {
  furyDur: "분노 지속",
  furyGain: "분노 누적",
  gauge: "최대 게이지",
  thrust: "추진력",
  dashSpeed: "대시 최고속도",
  landWindow: "착지대시 판정",
  landDur: "착지대시 지속",
  stompResist: "밟기 저항",
  dodge: "장애물 회피",
  recover: "기상 시간 감소",
  furyDodge: "분노 공격 회피",
  luck: "행운",
};

export const PERK_DESC: Record<keyof Perks, string> = {
  furyDur: "분노가 더 오래 지속됩니다",
  furyGain: "분노 게이지가 더 빨리 찹니다",
  gauge: "대시 게이지 최대치가 늘어납니다",
  thrust: "대시할 때 최고속도에 더 빨리 도달합니다",
  dashSpeed: "대시 중 최고속도가 올라갑니다",
  landWindow: "착지대시 성공 판정 시간이 늘어납니다",
  landDur: "착지대시가 더 오래 지속됩니다",
  stompResist: "일정 확률로 밟기를 무시합니다",
  dodge: "일정 확률로 장애물 충돌을 피합니다",
  recover: "넘어진 뒤 더 빨리 일어납니다",
  furyDodge: "일정 확률로 분노 공격을 피합니다",
  luck: "좋은 카드와 연금 등급이 잘 나옵니다",
};

export const NO_PERKS: Perks = { furyDur: 0, furyGain: 0, gauge: 0, thrust: 0, dashSpeed: 0, landWindow: 0, landDur: 0, stompResist: 0, dodge: 0, recover: 0, furyDodge: 0, luck: 0 };

export const GAUGE_COLORS = ["#3b8cff", "#ffe23a", "#3ddc6a"];

export interface CharacterDef {
  id: string;
  name: string;
  look: Look;
  stats: Stats;
  perks?: Partial<Perks>;
  /** Friendly lines this runner says in the room and during a race. */
  lines?: string[];
}

const L = (o: Partial<Look>): Look => ({
  hair: 0x3b2a20, skin: 0xffdcc0, outfit: 0x2f7cf6, accent: 0xffd23f, shoes: 0xffffff,
  style: "short", wear: "casual", hat: "none", back: "none", face: "none", charm: "none", pet: "none", ...o,
});

export const DEFAULT_LOOK: Look = L({ hair: 0x5a3a2a, outfit: 0xff7a59, accent: 0xfff1a8, style: "bob" });

const S = (speed: number, accel: number, control: number, power: number): Stats => ({ speed, accel, control, power });

export const RIVALS: CharacterDef[] = [
  { id: "haru", name: "지성콩", look: L({ style: "short", face: "glasses", pet: "slime" }), stats: S(4, 3, 3, 3), lines: ["오늘은 내가 1등!", "같이 달려요~", "착지대시 연습 중"] },
  { id: "mina", name: "쮼콩", look: L({ hair: 0xff8fb8, skin: 0xffe0cc, outfit: 0xff5c8a, accent: 0xffffff, style: "twin", pet: "chick" }), stats: S(3, 5, 3, 2), lines: ["콩콩콩!", "나 왔다~", "재밌다 ㅋㅋ"] },
  { id: "leo", name: "밈콩", look: L({ hair: 0x6b3e1e, skin: 0xf2c6a0, outfit: 0x2fae66, accent: 0xc98b4a, style: "hoodie", hat: "cap" }), stats: S(3, 3, 5, 2), lines: ["이거 완전 밈각", "ㅋㅋㅋㅋ", "한 판 더 가자"] },
  { id: "yuna", name: "에빙", look: L({ hair: 0x8f7cff, skin: 0xffe2d0, outfit: 0x6d4cff, accent: 0x7ef0ff, style: "long", pet: "ghost" }), stats: S(5, 2, 3, 3), lines: ["에빙~", "다들 파이팅!", "나 기다려줘"] },
  { id: "kong", name: "계삭", look: L({ hair: 0xf5f5f5, skin: 0xffe6d6, outfit: 0xff9f1c, accent: 0xff6b6b, style: "vivi", pet: "slime" }), stats: S(2, 5, 4, 2), lines: ["이번엔 진짜 이긴다", "아이템 뭐 나오지?", "고고고"] },
  { id: "kai", name: "잉엥응", look: L({ hair: 0xd9342b, skin: 0xe8b48c, outfit: 0x2b2d42, accent: 0xff7b00, style: "spiky", back: "cape" }), stats: S(4, 3, 2, 4), lines: ["잉엥응~", "응응 좋아", "같이 가요"] },
  { id: "sera", name: "미니와훈이", look: L({ hair: 0xffe08a, skin: 0xffe6d6, outfit: 0xf8fafc, accent: 0xfbbf24, style: "pony", hat: "halo", back: "angel" }), stats: S(4, 4, 3, 2), lines: ["둘이서 더 신난다!", "우리 팀 화이팅", "반가워요!"] },
  { id: "nox", name: "장더지", look: L({ hair: 0x1f1b2e, skin: 0xf0d0c0, outfit: 0x7f1d1d, accent: 0xa855f7, style: "dark", back: "devil", pet: "dragon" }), stats: S(5, 3, 3, 4), lines: ["달려달려!", "분노 모으는 중", "나이스~"] },
  { id: "bomi", name: "채영1", look: L({ outfit: 0x22c55e, style: "bob", hat: "flower" }), stats: S(3, 4, 4, 2), lines: ["채영1 등장!", "오늘도 즐겁게~", "와 빠르다"] },
  { id: "jun", name: "미희여사", look: L({ outfit: 0x8b5cf6, style: "long", wear: "dress", hat: "crown", back: "cape" }), stats: S(4, 4, 2, 3), lines: ["다들 잘 지냈니?", "천천히 가도 돼~", "우리 같이 놀자"] },
  { id: "lala", name: "머래", look: L({ outfit: 0xff5c8a, style: "vivi", wear: "dress", back: "fairy" }), stats: S(3, 3, 5, 2), lines: ["머래 ㅋㅋ", "오 대박", "나도 갈래!"] },
  { id: "theo", name: "김저목", look: L({ outfit: 0x64748b, style: "short", wear: "armor", hat: "helmet" }), stats: S(3, 2, 3, 5), lines: ["든든하게 간다", "좋아 좋아", "끝까지 달려!"] },
  { id: "momo", name: "스트로베리몽", look: L({ outfit: 0xf43f5e, style: "twin", wear: "dress", hat: "bunny", pet: "chick" }), stats: S(4, 3, 4, 2), lines: ["딸기처럼 달콤하게~", "몽몽!", "같이 해서 좋다"] },
  { id: "iris", name: "수리의숲", look: L({ outfit: 0x14b8a6, style: "pony", wear: "robe", hat: "flower", back: "fairy", pet: "slime" }), stats: S(4, 4, 3, 2), lines: ["숲에서 왔어요", "상쾌하다~", "다 같이 골인!"] },
  { id: "dan", name: "마라콩", look: L({ outfit: 0xef4444, style: "hoodie", face: "shades", back: "pack", pet: "dragon" }), stats: S(5, 2, 3, 3), lines: ["맵게 달려볼까?", "마라맛 질주!", "신난다!"] },
];

export const friendLine = (r: CharacterDef) => {
  const ls = r.lines?.length ? r.lines : MACROS;
  return ls[Math.floor(Math.random() * ls.length)];
};

export type Slot = "style" | "wear" | "hat" | "back" | "face" | "charm" | "pet";

export interface Item {
  id: string;
  slot: Slot;
  value: string;
  name: string;
  price: number;
  level: number;
  bonus?: Partial<Stats>;
  perks?: Partial<Perks>;
  icon: string;
  /** Alchemy-only items are crafted from map cards. */
  recipe?: Partial<Record<ThemeId, number>>;
}

/** Icons are keys of images in public/icons. */
const ICON_ALIAS: Record<string, string> = { "hat:witch": "witchhat", "back:fairy": "fairywing", "charm:rocket": "cannon" };
const it = (slot: Slot, value: string, name: string, price = 0, level = 1, bonus?: Partial<Stats>, perks?: Partial<Perks>): Item =>
  ({ id: `${slot}:${value}`, slot, value, name, icon: slot === "style" ? "friends" : ICON_ALIAS[`${slot}:${value}`] ?? value, price, level, bonus, perks });

export const ITEMS: Item[] = [
  it("style", "bob", "단발 소녀"),
  it("style", "short", "갈색 머리 소년"),
  it("style", "spiky", "은발 사이보그"),
  it("style", "vivi", "꼬마 소녀"),
  it("style", "hoodie", "후드 소년"),
  it("style", "long", "긴 생머리", 80, 1, undefined, { gauge: 10 }),
  it("style", "twin", "고양이 귀 소녀", 80, 1, undefined, { furyGain: 5 }),
  it("style", "pony", "금발 소녀", 80, 1, { control: 1 }),
  it("style", "dark", "다크 소녀", 150, 2, { speed: 1 }),

  it("wear", "casual", "기본 의상"),
  it("wear", "hoodie", "블루 스포티", 120, 1, { control: 1 }, { gauge: 30 }),
  it("wear", "dress", "핑크 드레스", 150, 2, { accel: 1 }, { gauge: 20, furyGain: 10 }),
  it("wear", "robe", "마법사 의상", 300, 4, { accel: 1 }, { gauge: 50, furyDur: 15 }),
  it("wear", "armor", "기사 갑옷", 450, 6, { power: 2, speed: 1 }, { gauge: 40, furyDur: 20 }),

  it("hat", "none", "없음"),
  it("hat", "cap", "야구 모자", 60, 1, { speed: 1 }, { gauge: 10, stompResist: 10 }),
  it("hat", "flower", "꽃 화관", 100, 1, undefined, { gauge: 25, luck: 10 }),
  it("hat", "bunny", "토끼 귀", 150, 2, { control: 1 }, { thrust: 15, stompResist: 15 }),
  it("hat", "cat", "고양이 귀", 150, 2, { accel: 1 }, { dashSpeed: 3, dodge: 5 }),
  it("hat", "witch", "마녀 모자", 250, 4, { accel: 1 }, { gauge: 35, furyGain: 15 }),
  it("hat", "helmet", "기사 투구", 350, 5, { power: 2 }, { furyDur: 15, stompResist: 40 }),
  it("hat", "crown", "왕관", 800, 8, { speed: 1, accel: 1, power: 1 }, { gauge: 40, dashSpeed: 5 }),
  it("hat", "halo", "천사 링", 1000, 10, { speed: 2 }, { gauge: 50, thrust: 25 }),

  it("back", "none", "없음"),
  it("back", "pack", "모험가 배낭", 100, 1, undefined, { gauge: 30, recover: 10 }),
  it("back", "cape", "용사 망토", 200, 3, { speed: 1 }, { thrust: 20, landDur: 15 }),
  it("back", "fairy", "요정 날개", 400, 5, { control: 2 }, { gauge: 40, dashSpeed: 4, landWindow: 20 }),
  it("back", "devil", "악마 날개", 600, 7, { speed: 1, power: 1 }, { furyDur: 25, furyGain: 20, furyDodge: 10 }),
  it("back", "angel", "천사 날개", 900, 9, { speed: 1, control: 1 }, { gauge: 50, thrust: 25, dashSpeed: 5 }),

  it("face", "none", "없음"),
  it("face", "glasses", "동그란 안경", 50, 1, undefined, { gauge: 15, landWindow: 10 }),
  it("face", "shades", "선글라스", 120, 2, { accel: 1 }, { dashSpeed: 3 }),
  it("face", "mask", "닌자 마스크", 200, 3, { speed: 1 }, { furyGain: 15, dodge: 8 }),
  it("face", "star", "별 스티커", 100, 1, { control: 1 }, { gauge: 20, luck: 15 }),

  it("charm", "none", "없음"),
  it("charm", "battery", "대시 배터리", 100, 1, undefined, { gauge: 40 }),
  it("charm", "flame", "불꽃 부적", 150, 2, undefined, { furyGain: 20, furyDur: 10 }),
  it("charm", "rocket", "로켓 부적", 200, 3, undefined, { thrust: 30, dashSpeed: 4 }),
  it("charm", "clover", "행운 클로버", 300, 4, { control: 1 }, { gauge: 60, furyGain: 10, luck: 30 }),
  it("charm", "bolt", "번개 부적", 500, 6, { speed: 1 }, { gauge: 70, dashSpeed: 6 }),
  it("charm", "gem", "전설의 보석", 1200, 10, { speed: 1, accel: 1, control: 1, power: 1 }, { gauge: 100, furyDur: 20, furyGain: 20, thrust: 20, dashSpeed: 6 }),
  { ...it("charm", "feather", "바람의 깃털", 1, 1, { speed: 1 }, { landWindow: 25, landDur: 20, gauge: 30 }), recipe: { meadow: 3 } },
  { ...it("charm", "candy", "마법 사탕", 1, 1, { accel: 1 }, { dodge: 10, recover: 20, thrust: 20 }), recipe: { meadow: 2, candy: 3 } },
  { ...it("charm", "spore", "신비한 포자", 1, 1, { control: 1 }, { luck: 30, stompResist: 25, furyGain: 15 }), recipe: { candy: 2, forest: 3 } },
  { ...it("charm", "crystal", "얼음 결정", 1, 1, { power: 1 }, { furyDodge: 20, gauge: 50, dashSpeed: 4 }), recipe: { forest: 2, snow: 3 } },
  { ...it("charm", "relic", "고대 유물", 1, 1, { speed: 1, power: 1 }, { gauge: 60, thrust: 25, landDur: 25 }), recipe: { snow: 2, desert: 3 } },
  { ...it("charm", "starcore", "별의 핵", 1, 1, { speed: 2, accel: 1, power: 1 }, { gauge: 100, dashSpeed: 8, furyDodge: 25, dodge: 15 }), recipe: { sky: 2, volcano: 2, night: 2 } },

  it("pet", "none", "없음"),
  it("pet", "chick", "병아리", 80, 1, undefined, { gauge: 20 }),
  it("pet", "slime", "슬라임", 150, 2, { control: 1 }, { thrust: 15 }),
  it("pet", "ghost", "꼬마 유령", 300, 4, { speed: 1 }, { furyGain: 15 }),
  it("pet", "dragon", "아기 드래곤", 700, 7, { speed: 1, power: 1 }, { furyDur: 20, dashSpeed: 4 }),
];

export const SLOT_LABELS: Record<Slot, string> = { style: "캐릭터", wear: "의상", hat: "모자", back: "등", face: "얼굴", charm: "장신구", pet: "펫" };

export type RaceMode = "item" | "item2" | "race" | "survival" | "solo";
export const isItemMode = (m: RaceMode) => m === "item" || m === "item2";

export const MODES: { id: RaceMode; name: string; icon: string; desc: string }[] = [
  { id: "item", name: "아이템1", icon: "pill", desc: "파란 캡슐에서 클래식 아이템이 나와요" },
  { id: "item2", name: "아이템2", icon: "orb", desc: "보라 캡슐에서 강력한 아이템이 나와요" },
  { id: "race", name: "노아이템", icon: "run", desc: "아이템 없이 실력으로 승부합니다" },
  { id: "survival", name: "서바이벌", icon: "monster", desc: "뒤에서 쫓아오는 거대 몬스터에게 잡히면 탈락!" },
  { id: "solo", name: "혼자 달리기", icon: "timer", desc: "기록에 따라 챌린지 메달을 받아요" },
];

export interface RaceSetup {
  mode: RaceMode;
  stomp: boolean;
  team: boolean;
  /** AI difficulty multiplier. */
  level: number;
  rivals: string[];
}

export const CHANNELS = [
  { id: "rookie", name: "초보", icon: "chick", level: 0.95 },
  { id: "normal", name: "중수", icon: "shoe", level: 1 },
  { id: "pro", name: "고수", icon: "flame", level: 1.05 },
];

export type PowerId =
  | "potion" | "shoes" | "tray" | "octopus" | "octo2" | "curse" | "bomb" | "chicken" | "hive" | "bucket" | "jack" | "shield"
  | "cannon" | "fairy" | "lock" | "witch" | "ghost" | "ghosts" | "penguin" | "cloud" | "mole" | "mushroom" | "knight";

export const POWERS: Record<PowerId, { name: string; icon: string; desc: string }> = {
  potion: { name: "대시포션", icon: "potion", desc: "잠시 게이지 소모 없이 대시" },
  shoes: { name: "빨간구두", icon: "shoes", desc: "무적 상태로 초고속 질주" },
  tray: { name: "쟁반", icon: "tray", desc: "앞 러너의 점프를 7초간 막아요" },
  octopus: { name: "문어누나", icon: "octopus", desc: "1등까지 날아가며 모두를 감전" },
  octo2: { name: "전기구이문어", icon: "octo2", desc: "1등에게 곧장 날아가 감전" },
  curse: { name: "부두돌", icon: "curse", desc: "앞선 러너를 모두 느리게 해요" },
  bomb: { name: "변신폭탄", icon: "bomb", desc: "바라보는 방향으로 던져 동물로 변신" },
  chicken: { name: "치킨", icon: "chicken", desc: "앞 러너를 넘어뜨려요" },
  hive: { name: "벌통", icon: "hive", desc: "뒤에 함정을 놓아요" },
  bucket: { name: "양동이", icon: "bucket", desc: "밟은 러너의 시야를 5초간 가려요" },
  jack: { name: "깜짝상자", icon: "jack", desc: "밟으면 뒤로 튕겨 나가는 함정" },
  shield: { name: "에어백군", icon: "shield", desc: "공격이나 장애물을 1회 막아요" },
  cannon: { name: "대포", icon: "cannon", desc: "바라보는 방향으로 멀리 날아가요" },
  fairy: { name: "팅커벨", icon: "fairy", desc: "장애물을 무시하고 초고속 질주" },
  lock: { name: "자물쇠", icon: "lock", desc: "앞 러너의 대시를 잠가요" },
  witch: { name: "마녀", icon: "witch", desc: "전방에 변신폭탄을 여러 개 투하" },
  ghost: { name: "유령", icon: "ghost", desc: "앞 러너의 좌우를 바꿔요" },
  ghosts: { name: "화난 유령들", icon: "ghosts", desc: "앞선 모든 러너의 좌우를 바꿔요" },
  penguin: { name: "검은펭귄", icon: "penguin", desc: "앞 러너를 튕기고 대시를 깎아요" },
  cloud: { name: "먹구름", icon: "cloud", desc: "3초 뒤 1등에게 번개" },
  mole: { name: "두더지", icon: "mole", desc: "부딪힌 러너를 계속 튕겨내요" },
  mushroom: { name: "버섯", icon: "mushroom", desc: "버섯 세 개를 설치해요" },
  knight: { name: "유령기사", icon: "knight", desc: "공격이나 장애물을 1회 막아요" },
};

export const ITEM_SETS: Record<"item" | "item2", PowerId[]> = {
  item: ["potion", "shoes", "tray", "octopus", "octo2", "curse", "bomb", "chicken", "hive", "bucket", "jack", "shield"],
  item2: ["cannon", "fairy", "lock", "witch", "ghost", "ghosts", "penguin", "cloud", "mole", "mushroom", "knight"],
};

const TIERS = [["병아리", "chick"], ["발바닥", "paw"], ["양말", "socks"], ["슬리퍼", "sandal"], ["운동화", "shoe"], ["날개신발", "angel"]] as const;
const TIER_COLORS = [["빨간", "#ef4444"], ["주황", "#f97316"], ["노란", "#eab308"], ["초록", "#22c55e"], ["파란", "#3b82f6"], ["남색", "#4f46e5"], ["보라", "#a855f7"]] as const;
export function tierOf(level: number) {
  const i = Math.max(0, level - 1);
  const [name, icon] = TIERS[Math.min(TIERS.length - 1, Math.floor(i / 7))];
  const [cname, color] = TIER_COLORS[i % 7];
  return { name: `${cname} ${name}`, icon, color };
}

export const GRADES = [
  { name: "평범한", color: "#64748b", mul: 1 },
  { name: "특별한", color: "#16a34a", mul: 1.2 },
  { name: "화려한", color: "#2563eb", mul: 1.4 },
  { name: "고귀한", color: "#9333ea", mul: 1.7 },
  { name: "전설의", color: "#ea580c", mul: 2 },
];

export const MEDALS = [
  { name: "브론즈", icon: "m3", speed: 14 },
  { name: "실버", icon: "m2", speed: 16.5 },
  { name: "골드", icon: "m1", speed: 19 },
  { name: "플래티넘", icon: "plat", speed: 21.5 },
];
export const medalTime = (m: { length: number }, i: number) => m.length / MEDALS[i].speed + 4;

export const MACROS = ["안녕하세요!", "파이팅!", "같이 가요~", "앗, 미안해요!", "나이스!", "따라와 봐!", "으악!", "수고했어요!"];

export type ColorKey = "hair" | "skin" | "outfit" | "accent" | "shoes";
export const COLOR_LABELS: Record<ColorKey, string> = { hair: "머리색", skin: "피부", outfit: "상의", accent: "하의", shoes: "신발" };
export const PALETTES: Record<ColorKey, number[]> = {
  hair: [0x1f1b2e, 0x3b2a20, 0x5a3a2a, 0xa0612b, 0xffe08a, 0xf5f5f5, 0xd9342b, 0xff8fb8, 0x8f7cff, 0x3b82f6, 0x34d399],
  skin: [0xfff0e6, 0xffdcc0, 0xf2c6a0, 0xe0a97e, 0xb97a56, 0x8d5a3b],
  outfit: [0xff7a59, 0xef4444, 0xff5c8a, 0xff9f1c, 0xfacc15, 0x2fae66, 0x14b8a6, 0x2f7cf6, 0x6d4cff, 0xf8fafc, 0x2b2d42, 0x7f1d1d],
  accent: [0xfff1a8, 0xffd23f, 0xffffff, 0xff6b6b, 0x7ef0ff, 0xa855f7, 0x4ade80, 0x1f2937, 0xc98b4a],
  shoes: [0xffffff, 0x1f2937, 0xef4444, 0x3b82f6, 0xfacc15, 0xff8fb8, 0x22c55e, 0x8b5a2b],
};

export type ThemeId = "meadow" | "candy" | "snow" | "desert" | "sky" | "forest" | "volcano" | "night";

export interface MapDef {
  id: ThemeId;
  chapter: number;
  name: string;
  desc: string;
  difficulty: number;
  length: number;
  seed: number;
  skyTop: number;
  skyBottom: number;
  ground: number;
  side: number;
  edge: number;
  floor: number | null;
  deco: number[];
  emoji: string;
  gravity?: number;
  friction?: number;
  reward: number;
}

export const MAPS: MapDef[] = [
  { id: "meadow", chapter: 1, name: "동화 속 초원", desc: "꽃길과 허들이 이어지는 입문 코스", difficulty: 1, length: 1100, seed: 11, skyTop: 0x3d9bff, skyBottom: 0xd6f1ff, ground: 0x7ccf5a, side: 0x8a5a3b, edge: 0xfff4d6, floor: 0x5fb84a, deco: [0x3fa34d, 0xff8fab, 0xffd166], emoji: "meadow", reward: 100 },
  { id: "candy", chapter: 2, name: "과자 나라", desc: "움직이는 블록이 가득한 달콤한 코스", difficulty: 1, length: 1200, seed: 27, skyTop: 0xff8fc7, skyBottom: 0xfff0f6, ground: 0xffc2dd, side: 0x9c5b3c, edge: 0xffffff, floor: 0xf7a8c8, deco: [0xff4d6d, 0x7bdff2, 0xffe066], emoji: "candymap", reward: 130 },
  { id: "forest", chapter: 3, name: "버섯 숲", desc: "슈퍼점프와 회전 막대가 있는 신비한 숲", difficulty: 2, length: 1250, seed: 58, skyTop: 0x2a9d8f, skyBottom: 0xd8f3dc, ground: 0x95d5b2, side: 0x5c4033, edge: 0xffe8a3, floor: 0x40916c, deco: [0xe63946, 0xf4a261, 0x9b5de5], emoji: "mushroom", reward: 160 },
  { id: "snow", chapter: 4, name: "눈꽃 마을", desc: "미끄러운 얼음판을 조심하세요", difficulty: 2, length: 1300, seed: 71, skyTop: 0x7fb8e6, skyBottom: 0xf0f8ff, ground: 0xf4f9ff, side: 0x8fb3d9, edge: 0x5aa9e6, floor: 0xe3eefa, deco: [0x2d6a4f, 0xffffff, 0xe63946], emoji: "snow", friction: 0.45, reward: 190 },
  { id: "desert", chapter: 5, name: "사막 유적", desc: "굴러오는 바위가 있는 고대 유적", difficulty: 2, length: 1350, seed: 89, skyTop: 0xf4a259, skyBottom: 0xfff1d6, ground: 0xf2cc8f, side: 0xc08552, edge: 0xfff8e7, floor: 0xe9b872, deco: [0x6a994e, 0xd4a373, 0xbc6c25], emoji: "desert", reward: 220 },
  { id: "sky", chapter: 6, name: "하늘섬 레이스", desc: "구름 위 섬을 뛰어넘는 상급 코스", difficulty: 3, length: 1400, seed: 43, skyTop: 0x5b4bd6, skyBottom: 0xffc8a2, ground: 0xe8e2ff, side: 0x7a6bb0, edge: 0xffd166, floor: null, deco: [0xffffff, 0x9b8cff, 0x6ee7ff], emoji: "sky", reward: 260 },
  { id: "volcano", chapter: 7, name: "용암 화산", desc: "불기둥과 바위가 쏟아지는 화산 지대", difficulty: 3, length: 1450, seed: 104, skyTop: 0x3a0d0d, skyBottom: 0xff7b39, ground: 0x5c4a45, side: 0x2b1d1a, edge: 0xff8c1a, floor: 0xff5a1f, deco: [0x3b2f2f, 0xff6b00, 0xffc300], emoji: "volcano", reward: 320 },
  { id: "night", chapter: 8, name: "별빛 은하", desc: "중력이 약한 마지막 우주 코스", difficulty: 3, length: 1500, seed: 131, skyTop: 0x05051a, skyBottom: 0x3b2a7a, ground: 0x4c3f91, side: 0x221a4d, edge: 0x7ef0ff, floor: null, deco: [0xffd166, 0x7ef0ff, 0xff8fab], emoji: "night", gravity: 0.7, reward: 400 },
];

export interface QuestDef {
  id: string;
  name: string;
  desc: string;
  goal: number;
  key: "races" | "wins" | "coins" | "jumps" | "furies" | "clears";
  gold: number;
  exp: number;
}

export const QUESTS: QuestDef[] = [
  { id: "q1", name: "첫 모험", desc: "레이스 1회 완주", goal: 1, key: "races", gold: 100, exp: 50 },
  { id: "q2", name: "코인 수집가", desc: "코인 50개 모으기", goal: 50, key: "coins", gold: 150, exp: 80 },
  { id: "q3", name: "점프 달인", desc: "점프 100회", goal: 100, key: "jumps", gold: 150, exp: 80 },
  { id: "q4", name: "분노 폭발", desc: "분노 3회 발동", goal: 3, key: "furies", gold: 200, exp: 100 },
  { id: "q5", name: "첫 우승", desc: "1등 1회 달성", goal: 1, key: "wins", gold: 250, exp: 150 },
  { id: "q6", name: "모험의 중반", desc: "챕터 4개 클리어", goal: 4, key: "clears", gold: 400, exp: 250 },
  { id: "q7", name: "베테랑 러너", desc: "레이스 10회 완주", goal: 10, key: "races", gold: 500, exp: 300 },
  { id: "q8", name: "전설의 러너", desc: "모든 챕터 클리어", goal: 8, key: "clears", gold: 1500, exp: 800 },
];

export type Phase = "menu" | "countdown" | "racing" | "paused" | "finished";

export interface RacerHud {
  name: string;
  color: string;
  progress: number;
  isPlayer: boolean;
  rank: number;
  finishTime: number | null;
  out: boolean;
  team: 0 | 1;
  avatar: string;
}

export type Outcome = "goal" | "alive" | "timeover" | "gameover";

export interface RaceResult {
  mapId: ThemeId;
  rank: number;
  time: number;
  coins: number;
  jumps: number;
  furies: number;
  mode: RaceMode;
  outcome: Outcome;
  teamWon: boolean | null;
  level: number;
}

export interface HudState {
  phase: Phase;
  countdown: number;
  time: number;
  rank: number;
  stamina: number;
  fury: number;
  furyActive: boolean;
  dashing: boolean;
  burst: { id: number; kind: string } | null;
  coins: number;
  racers: RacerHud[];
  message: { text: string; id: number; icon?: string } | null;
  muted: boolean;
  dropping: boolean;
  canLandDash: boolean;
  diving: boolean;
  portrait: string;
  mapName: string;
  mode: RaceMode;
  outcome: Outcome | null;
  furyReady: boolean;
  power: PowerId | null;
  rolling: boolean;
  lowDash: boolean;
  exhausted: boolean;
  status: { icon: string; text: string }[];
  blinded: boolean;
  finalCount: number | null;
  chaser: number | null;
  team: boolean;
  chat: { id: number; who: string; text: string; sys: boolean }[];
  spectating: string | null;
  podium: boolean;
  taunt: boolean;
  minimap: { x: number; y: number }[];
  dots: { x: number; y: number; me: boolean; color: string }[];
}

export const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
