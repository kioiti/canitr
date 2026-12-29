import { DEFAULT_LOOK, GRADES, ITEMS, MAPS, MEDALS, medalTime, NO_PERKS, QUESTS, SLOT_LABELS, STAT_LABELS, type Item, type Look, type Perks, type QuestDef, type RaceResult, type Slot, type Stats, type ThemeId } from "./data";

export interface Profile {
  name: string;
  named: boolean;
  level: number;
  exp: number;
  gold: number;
  points: number;
  stats: Stats;
  look: Look;
  owned: string[];
  cleared: ThemeId[];
  best: Partial<Record<ThemeId, number>>;
  counters: Record<QuestDef["key"], number>;
  claimed: string[];
  cards: Partial<Record<ThemeId, number>>;
  grades: Record<string, number>;
  medals: Partial<Record<ThemeId, number>>;
}

export interface Reward {
  cards: number;
  bonus: number;
  medal: number | null;
  gold: number;
  exp: number;
  levels: number;
  unlocked: string | null;
  newRecord: boolean;
  cleared: boolean;
}

const KEY = "kani-adventure-save-v1";
export const STAT_CAP = 15;

export const expToNext = (level: number) => 100 + (level - 1) * 60;

export function newProfile(): Profile {
  return {
    name: "카니",
    named: false,
    level: 1,
    exp: 0,
    gold: 200,
    points: 3,
    stats: { speed: 3, accel: 3, control: 3, power: 3 },
    look: { ...DEFAULT_LOOK },
    owned: ITEMS.filter((i) => i.price === 0).map((i) => i.id),
    cleared: [],
    best: {},
    counters: { races: 0, wins: 0, coins: 0, jumps: 0, furies: 0, clears: 0 },
    claimed: [],
    cards: {},
    grades: {},
    medals: {},
  };
}

export function loadProfile(): Profile {
  const base = newProfile();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<Profile>;
    const old = (p.stats ?? {}) as Partial<Stats> & { stamina?: number; jump?: number };
    const stats = { ...base.stats };
    for (const k of Object.keys(STAT_LABELS) as (keyof Stats)[]) stats[k] = old[k] ?? stats[k];
    if (old.control === undefined && old.stamina !== undefined) stats.control = old.stamina;
    const refund = old.jump !== undefined ? Math.max(0, old.jump - 3) : 0;
    return {
      ...base, ...p,
      points: (p.points ?? base.points) + refund,
      stats,
      look: { ...base.look, ...p.look },
      counters: { ...base.counters, ...p.counters },
      owned: Array.from(new Set([...base.owned, ...(p.owned ?? [])])),
    };
  } catch {
    return base;
  }
}

export const NICK_MAX = 10;

export function setNickname(prev: Profile, raw: string): Profile {
  const name = raw.trim().replace(/\s+/g, " ").slice(0, NICK_MAX);
  return name ? { ...prev, name, named: true } : prev;
}

export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

const equipped = (p: Profile) =>
  (Object.keys(SLOT_LABELS) as Slot[]).map((slot) => ITEMS.find((i) => i.slot === slot && i.value === p.look[slot]));

export function totalStats(p: Profile): Stats {
  const s = { ...p.stats };
  for (const item of equipped(p)) {
    if (!item?.bonus) continue;
    const extra = item.recipe ? Math.floor((p.grades[item.id] ?? 0) / 2) : 0;
    for (const [k, v] of Object.entries(item.bonus) as [keyof Stats, number][]) s[k] = Math.min(STAT_CAP, s[k] + v + extra);
  }
  return s;
}

export function totalPerks(p: Profile): Perks {
  const s = { ...NO_PERKS };
  for (const item of equipped(p)) {
    if (!item?.perks) continue;
    const mul = item.recipe ? GRADES[p.grades[item.id] ?? 0].mul : 1;
    for (const [k, v] of Object.entries(item.perks) as [keyof Perks, number][]) s[k] += Math.round(v * mul);
  }
  s.dashSpeed = Math.min(10, s.dashSpeed);
  s.gauge = Math.min(200, s.gauge);
  s.dodge = Math.min(50, s.dodge);
  s.furyDodge = Math.min(50, s.furyDodge);
  s.stompResist = Math.min(80, s.stompResist);
  s.recover = Math.min(60, s.recover);
  return s;
}

export function itemLabel(p: Profile, item: Item) {
  return item.recipe && p.grades[item.id] !== undefined ? `${GRADES[p.grades[item.id]].name} ${item.name}` : item.name;
}

export function canCraft(p: Profile, item: Item) {
  return !!item.recipe && (Object.entries(item.recipe) as [ThemeId, number][]).every(([m, n]) => (p.cards[m] ?? 0) >= n);
}

/** Crafts an alchemy item. Re-crafting keeps the better grade. */
export function craft(prev: Profile, item: Item): { profile: Profile; grade: number } | null {
  if (!canCraft(prev, item)) return null;
  const p = clone(prev);
  for (const [m, n] of Object.entries(item.recipe!) as [ThemeId, number][]) p.cards[m] = (p.cards[m] ?? 0) - n;
  const roll = Math.random() + Math.min(0.3, totalPerks(prev).luck / 300);
  const grade = roll > 0.95 ? 4 : roll > 0.82 ? 3 : roll > 0.6 ? 2 : roll > 0.3 ? 1 : 0;
  p.grades[item.id] = Math.max(grade, p.grades[item.id] ?? 0);
  if (!p.owned.includes(item.id)) p.owned.push(item.id);
  p.look = wear(p.look, item);
  return { profile: p, grade };
}

export function isUnlocked(p: Profile, id: ThemeId) {
  const i = MAPS.findIndex((m) => m.id === id);
  return i <= 0 || p.cleared.includes(MAPS[i - 1].id);
}

function gainExp(p: Profile, exp: number) {
  p.exp += exp;
  let levels = 0;
  while (p.exp >= expToNext(p.level)) {
    p.exp -= expToNext(p.level);
    p.level++;
    p.points += 2;
    levels++;
  }
  return levels;
}

const clone = (p: Profile): Profile => JSON.parse(JSON.stringify(p));

export function applyResult(prev: Profile, r: RaceResult): { profile: Profile; reward: Reward } {
  const p = clone(prev);
  const map = MAPS.find((m) => m.id === r.mapId)!;
  const done = r.outcome === "goal" || r.outcome === "alive";
  const solo = r.mode === "solo";
  const mult = r.teamWon !== null ? (r.teamWon ? 1.3 : 0.4) : !done ? 0.25 : solo ? 0.4 : [1.5, 1.2, 1, 0.75, 0.6, 0.5, 0.45, 0.4][r.rank - 1] ?? 0.4;
  const chan = r.level > 1 ? 1.2 : r.level < 1 ? 0.9 : 1;
  const oldMedal = p.medals[r.mapId] ?? -1;
  const bonus = oldMedal >= 0 ? (oldMedal + 1) * 5 : 0;
  const gold = Math.round(map.reward * mult * chan) + r.coins * 2;
  const exp = Math.round(map.reward * 0.8 * mult * chan * (1 + bonus / 100));
  const luck = totalPerks(prev).luck;
  const cards = !done || solo ? 0 : 1 + ((r.teamWon ?? r.rank <= 3) ? 1 : 0) + (Math.random() * 100 < luck ? 1 : 0);
  if (cards) p.cards[r.mapId] = (p.cards[r.mapId] ?? 0) + cards;
  let medal: number | null = null;
  if (solo && done) {
    for (let i = 0; i < MEDALS.length; i++) if (r.time <= medalTime(map, i)) medal = i;
    if (medal !== null && medal > oldMedal) p.medals[r.mapId] = medal;
  }
  p.gold += gold;
  const levels = gainExp(p, exp);
  if (done) p.counters.races++;
  if (r.teamWon ?? (done && !solo && r.rank === 1)) p.counters.wins++;
  p.counters.coins += r.coins;
  p.counters.jumps += r.jumps;
  p.counters.furies += r.furies;
  const old = p.best[r.mapId];
  const newRecord = r.outcome === "goal" && (old === undefined || r.time < old);
  if (newRecord) p.best[r.mapId] = r.time;
  const cleared = r.teamWon ?? (done && !solo && r.rank <= 3);
  let unlocked: string | null = null;
  if (cleared && !p.cleared.includes(r.mapId)) {
    p.cleared.push(r.mapId);
    const next = MAPS[MAPS.indexOf(map) + 1];
    if (next) unlocked = next.name;
  }
  p.counters.clears = p.cleared.length;
  return { profile: p, reward: { gold, exp, levels, unlocked, newRecord, cleared, cards, bonus, medal } };
}

export function buyItem(prev: Profile, item: Item): Profile {
  if (item.recipe || prev.owned.includes(item.id) || prev.gold < item.price || prev.level < item.level) return prev;
  const p = clone(prev);
  p.gold -= item.price;
  p.owned.push(item.id);
  p.look = wear(p.look, item);
  return p;
}

/** Applies an item to a look; switching character or outfit restores the matching original colors. */
export function wear(look: Look, item: Item): Look {
  const next = { ...look, [item.slot]: item.value } as Look;
  if (item.slot === "style") next.dyes = {};
  if (item.slot === "wear") next.dyes = { ...look.dyes, outfit: false, accent: false };
  return next;
}

export function equip(prev: Profile, item: Item): Profile {
  if (!prev.owned.includes(item.id)) return prev;
  return { ...prev, look: wear(prev.look, item) };
}

export function addStat(prev: Profile, k: keyof Stats): Profile {
  if (prev.points <= 0 || prev.stats[k] >= STAT_CAP) return prev;
  return { ...prev, points: prev.points - 1, stats: { ...prev.stats, [k]: prev.stats[k] + 1 } };
}

export function resetStats(prev: Profile): Profile {
  const base = newProfile().stats;
  const spent = (Object.keys(base) as (keyof Stats)[]).reduce((a, k) => a + prev.stats[k] - base[k], 0);
  return { ...prev, stats: base, points: prev.points + spent };
}

export function claimQuest(prev: Profile, id: string): Profile {
  const q = QUESTS.find((x) => x.id === id);
  if (!q || prev.claimed.includes(id) || prev.counters[q.key] < q.goal) return prev;
  const p = clone(prev);
  p.claimed.push(id);
  p.gold += q.gold;
  gainExp(p, q.exp);
  return p;
}
