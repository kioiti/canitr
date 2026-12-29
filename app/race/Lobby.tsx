"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AVATARS, CHANNELS, friendLine, COLOR_LABELS, GAUGE_COLORS, GRADES, ITEMS, ITEM_SETS, MACROS, MAPS, MEDALS, MODES, PALETTES, PERK_DESC, PERK_LABELS, POWERS, QUESTS, RIVALS, SLOT_LABELS, STAT_LABELS, hex, medalTime, tierOf, type CharacterDef, type ColorKey, type HairStyle, type Item, type Look, type MapDef, type Perks, type RaceMode, type RaceSetup, type Slot, type Stats, type ThemeId } from "./engine/data";
import { NICK_MAX, setNickname, STAT_CAP, addStat, buyItem, canCraft, claimQuest, craft, equip, expToNext, isUnlocked, itemLabel, resetStats, totalPerks, totalStats, wear, type Profile } from "./engine/profile";
import s from "./race.module.css";
import l from "./lobby.module.css";

type Tab = "lobby" | "room" | "solo" | "shop" | "myroom" | "alchemy" | "ranking" | "quests" | "stats" | "help";

export function fmt(t: number) {
  const m = Math.floor(t / 60);
  const sec = (t % 60).toFixed(2).padStart(5, "0");
  return `${m}:${sec}`;
}

export function Face({ file, size = 32, className = "" }: { file: string; size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/models/${file}.webp`} alt="" width={size} height={size} className={`rounded-full object-cover shrink-0 ${className}`} style={{ width: size, height: size }} />;
}

export function Icon({ name, size, className = "" }: { name: string; size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/icons/${name}.webp`} alt="" draggable={false} className={`${s.icon} ${className}`} style={size ? { width: size, height: size } : undefined} />;
}

export function Rank({ n }: { n: number }) {
  return n <= 3 ? <Icon name={`m${n}`} size={24} /> : <>{n}</>;
}

export function Tier({ level, label = false }: { level: number; label?: boolean }) {
  const t = tierOf(level);
  return (
    <span className={l.tier} style={{ background: t.color }} title={`Lv.${level} ${t.name}`}>
      <Icon name={t.icon} />{label ? ` ${t.name}` : ` ${level}`}
    </span>
  );
}

const bonusLines = (i: Item, grade = 0) => {
  const mul = i.recipe ? GRADES[grade].mul : 1;
  const extra = i.recipe ? Math.floor(grade / 2) : 0;
  return [
    ...(Object.entries(i.bonus ?? {}) as [keyof Stats, number][]).map(([k, v]) => `${STAT_LABELS[k]} +${v + extra}`),
    ...(Object.entries(i.perks ?? {}) as [keyof Perks, number][]).map(([k, v]) => `${PERK_LABELS[k]} +${Math.round(v * mul)}%`),
  ];
};

function MapThumb({ m, className = "", locked = false }: { m: MapDef; className?: string; locked?: boolean }) {
  return (
    <div className={`${l.thumb} ${className}`} style={{ background: `linear-gradient(180deg, ${hex(m.skyTop)} 0%, ${hex(m.skyBottom)} 58%, ${hex(m.ground)} 58%, ${hex(m.floor ?? m.side)} 100%)` }}>
      <span className={l.thumbRoad} style={{ background: hex(m.edge) }} />
      <Icon name={locked ? "lock" : m.emoji} className={l.thumbIcon} />
    </div>
  );
}

interface Room {
  id: number;
  title: string;
  map: ThemeId;
  mode: RaceMode;
  team: boolean;
  stomp: boolean;
  rivals: string[];
  host: boolean;
}

const TITLES = ["같이 달려요~", "친구들 모여라", "고고씽", "한 판 더!", "아이템 재밌다", "즐겜방", "다 같이 놀자", "밟기 조심", "어서 와요", "기록 갱신 도전", "친목 방", "달려라 달려"];
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const shuffle = <T,>(a: readonly T[]) => [...a].sort(() => Math.random() - 0.5);
const rival = (id: string) => RIVALS.find((r) => r.id === id)!;
const rivalLevel = (r: CharacterDef, p: Profile) => Math.max(1, p.level + ((RIVALS.indexOf(r) * 7) % 9) - 4);
const modeOf = (m: RaceMode) => MODES.find((x) => x.id === m)!;

function makeRooms(maps: MapDef[], kind: "run" | "survival"): Room[] {
  return Array.from({ length: 12 }, (_, i) => {
    const mode: RaceMode = kind === "survival" ? "survival" : pick(["item", "item", "item2", "item2", "race"] as const);
    const rivals = shuffle(RIVALS).slice(0, 3 + Math.floor(Math.random() * 5));
    return {
      id: 100 + i * 7 + Math.floor(Math.random() * 7),
      title: i % 3 === 0 ? `${rivals[0].name}의 방` : pick(TITLES),
      map: pick(maps).id,
      mode,
      team: kind === "run" && Math.random() < 0.35,
      stomp: Math.random() < 0.75,
      rivals: rivals.map((r) => r.id),
      host: false,
    };
  });
}

interface Props {
  active: boolean;
  profile: Profile;
  update: (p: Profile) => void;
  mapId: ThemeId;
  selectMap: (id: ThemeId) => void;
  start: (map: ThemeId, setup: RaceSetup) => void;
  preview: (look: Look | null) => void;
  rotate: (d: number) => void;
  closeUp: (on: boolean) => void;
  reset: () => void;
}

export default function Lobby({ active, profile: p, update, mapId, selectMap, start, preview, rotate, closeUp, reset }: Props) {
  const [tab, setTab] = useState<Tab>("lobby");
  const [channel, setChannel] = useState(1);
  const [kind, setKind] = useState<"run" | "survival">("run");
  const open = useMemo(() => MAPS.filter((m) => isUnlocked(p, m.id)), [p]);
  const [rooms, setRooms] = useState<Room[]>(() => makeRooms(open, "run"));
  const [room, setRoom] = useState<Room | null>(null);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [filter, setFilter] = useState<{ team: "all" | "team" | "solo"; item: "all" | RaceMode; stomp: "all" | "on" | "off" }>({ team: "all", item: "all", stomp: "all" });
  const [toast, setToast] = useState<string | null>(null);
  const ready = QUESTS.filter((q) => !p.claimed.includes(q.id) && p.counters[q.key] >= q.goal).length;
  const craftable = ITEMS.filter((i) => canCraft(p, i)).length;
  const side = tab === "shop" || tab === "myroom";

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const go = (t: Tab) => {
    preview(null);
    closeUp(t === "shop" || t === "myroom");
    setTab(t);
  };
  const refresh = (k = kind) => setRooms(makeRooms(open, k));
  const enter = (r: Room) => { setRoom(r); selectMap(r.map); go("room"); };
  const shown = rooms.filter((r) =>
    (filter.team === "all" || r.team === (filter.team === "team")) &&
    (filter.item === "all" || r.mode === filter.item) &&
    (filter.stomp === "all" || r.stomp === (filter.stomp === "on")));

  const launch = (r: Room) => {
    const rivals = r.rivals.length ? r.rivals : shuffle(RIVALS).slice(0, 7).map((x) => x.id);
    start(r.map, { mode: r.mode, stomp: r.stomp, team: r.team, level: CHANNELS[channel].level, rivals });
  };

  if (!active) return null;

  return (
    <div className={`${l.lobby} ${side ? l.side : ""}`}>
      <header className={l.top}>
        <h1 className={`${s.title} text-lg md:text-2xl leading-none whitespace-nowrap`}>카니의 테일즈런너 모험</h1>
        <div className="ml-auto flex items-center gap-2">
          <span className={l.money}><Icon name="card" /> {Object.values(p.cards).reduce((a, b) => a + (b ?? 0), 0)}</span>
          <span className={l.money}><Icon name="money" /> {p.gold.toLocaleString()} TR</span>
          {tab !== "lobby" && tab !== "room" && <button className={l.back} onClick={() => go(room ? "room" : "lobby")}>← 돌아가기</button>}
        </div>
      </header>

      <main className={l.main}>
        {tab === "lobby" && (
          <div className={`${l.panel} flex h-full flex-col gap-2 p-2 md:p-3`}>
            <div className="flex flex-wrap items-center gap-1.5">
              {CHANNELS.map((c, i) => (
                <button key={c.id} className={`${l.chan} ${channel === i ? l.on : ""}`} onClick={() => { setChannel(i); refresh(); }}><Icon name={c.icon} /> {c.name} 채널</button>
              ))}
              <span className="mx-1 hidden h-6 w-px bg-sky-200 md:block" />
              <button className={`${l.chan} ${kind === "run" ? l.on : ""}`} onClick={() => { setKind("run"); refresh("run"); }}><Icon name="run" /> 달리기</button>
              <button className={`${l.chan} ${kind === "survival" ? l.on : ""}`} onClick={() => { setKind("survival"); setFilter((f) => ({ ...f, item: "all", team: "all" })); refresh("survival"); }}><Icon name="monster" /> 서바이벌</button>
              <button className={`${l.chan} ${l.soloBtn} ml-auto`} onClick={() => go("solo")}><Icon name="timer" /> 혼자달리기</button>
            </div>
            <div className={l.friends}>
              <span className="flex shrink-0 items-center gap-1 text-xs font-black text-pink-600"><Icon name="heart" /> 친구 {RIVALS.length}</span>
              {RIVALS.map((f) => (
                <button key={f.id} className={l.friend} title={`${f.name} 만나러 가기`} onClick={() => {
                  const r = rooms.find((x) => x.rivals.includes(f.id));
                  if (r) enter(r);
                  else enter({ ...makeRooms(open, kind)[0], id: Date.now() % 1000, title: `${f.name}의 방`, rivals: [f.id, ...shuffle(RIVALS.filter((x) => x !== f)).slice(0, 3).map((x) => x.id)] });
                }}>
                  <span className="relative"><Face file={AVATARS[f.look.style].file} size={22} /><i className={l.online} /></span>
                  {f.name}
                </button>
              ))}
            </div>
            <div className={l.rooms}>
              {shown.map((r) => {
                const m = MAPS.find((x) => x.id === r.map)!;
                return (
                  <button key={r.id} className={l.room} onClick={() => enter(r)}>
                    <MapThumb m={m} className="h-16 w-20 md:h-full md:w-28 shrink-0" />
                    <div className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-1 text-[10px] font-black text-slate-400">
                        No.{r.id}
                        <span className={r.team ? l.tagTeam : l.tagSolo}>{r.mode === "survival" ? "서바이벌" : r.team ? "팀전" : "개인전"}</span>
                      </div>
                      <div className="truncate text-sm font-black">{r.title}</div>
                      <div className="flex items-center gap-1 text-xs text-slate-500"><Face file={AVATARS[rival(r.rivals[0]).look.style].file} size={16} /><span className="truncate"><b className="text-sky-700">{rival(r.rivals[0]).name}</b> 외 {r.rivals.length - 1}명 · {m.name}</span></div>
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] font-bold">
                        {r.mode !== "survival" && <span className={l.tag}><Icon name={modeOf(r.mode).icon} /> {modeOf(r.mode).name}</span>}
                        <span className={l.tag}><Icon name="foot" /> {r.stomp ? "ON" : "OFF"}</span>
                        <span className="ml-auto text-sky-700">{r.rivals.length}/8</span>
                      </div>
                    </div>
                  </button>
                );
              })}
              {!shown.length && <p className="col-span-full py-10 text-center text-sm font-bold text-slate-400">조건에 맞는 방이 없어요. 방을 만들어 보세요!</p>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button className={l.small} onClick={() => refresh()}><Icon name="refresh" /> 새로고침</button>
              {kind === "run" && (
                <>
                  <select aria-label="경기 방식" className={l.select} value={filter.team} onChange={(e) => setFilter({ ...filter, team: e.target.value as typeof filter.team })}>
                    <option value="all">전체</option><option value="solo">개인전</option><option value="team">팀전</option>
                  </select>
                  <select aria-label="아이템" className={l.select} value={filter.item} onChange={(e) => setFilter({ ...filter, item: e.target.value as typeof filter.item })}>
                    <option value="all">아이템 전체</option><option value="item">아이템1</option><option value="item2">아이템2</option><option value="race">노아이템</option>
                  </select>
                </>
              )}
              <select aria-label="밟기" className={l.select} value={filter.stomp} onChange={(e) => setFilter({ ...filter, stomp: e.target.value as typeof filter.stomp })}>
                <option value="all">밟기 전체</option><option value="on">밟기 ON</option><option value="off">밟기 OFF</option>
              </select>
              <div className="ml-auto flex gap-2">
                <button className={l.btnBlue} onClick={() => setCreating(true)}>방 만들기</button>
                <button className={l.btnOrange} onClick={() => {
                  if (shown.length) enter(pick(shown));
                  else setToast("조건에 맞는 방이 없어요");
                }}>빠른 시작</button>
              </div>
            </div>
          </div>
        )}

        {tab === "room" && room && (
          <GameRoom key={room.id} p={p} room={room} maps={open} setRoom={(r) => { setRoom(r); if (r.map !== mapId) selectMap(r.map); }}
            leave={() => { setRoom(null); refresh(); go("lobby"); }} start={launch} />
        )}

        {tab === "solo" && (
          <Solo p={p} mapId={mapId} selectMap={selectMap} start={(id) => start(id, { mode: "solo", stomp: false, team: false, level: 1, rivals: [] })} />
        )}
        {(tab === "shop" || tab === "myroom") && <Wardrobe key={tab} shop={tab === "shop"} p={p} update={update} preview={preview} />}
        {tab === "alchemy" && <Alchemy p={p} update={update} />}
        {tab === "ranking" && <Ranking p={p} />}
        {tab === "stats" && <StatsPanel p={p} update={update} reset={reset} />}
        {tab === "quests" && (
          <Panel title={<><Icon name="quest" /> 미션</>}>
            <div className="grid gap-2 md:grid-cols-2">
              {QUESTS.map((q) => {
                const v = Math.min(q.goal, p.counters[q.key]);
                const claimed = p.claimed.includes(q.id);
                return (
                  <div key={q.id} className={`flex items-center gap-3 rounded-xl p-3 ${claimed ? "bg-slate-50 opacity-50" : "bg-sky-50"}`}>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black">{q.name}</div>
                      <div className="text-xs text-slate-500">{q.desc} · {q.gold} TR · EXP {q.exp}</div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full bg-sky-500" style={{ width: `${(v / q.goal) * 100}%` }} />
                      </div>
                    </div>
                    <button disabled={claimed || v < q.goal} onClick={() => update(claimQuest(p, q.id))} className={`${l.btnOrange} w-20 !px-2 !py-1.5 text-xs`}>
                      {claimed ? "완료" : v >= q.goal ? "받기" : `${v}/${q.goal}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </Panel>
        )}
        {tab === "help" && <Help />}
      </main>

      {side && (
        <div className="pointer-events-auto absolute right-3 top-[26%] flex gap-2 md:right-[14%] md:top-auto md:bottom-24">
          <button aria-label="왼쪽으로 회전" className={`${s.btn2} !px-3 !py-1.5`} onClick={() => rotate(-0.8)}>↺</button>
          <button aria-label="오른쪽으로 회전" className={`${s.btn2} !px-3 !py-1.5`} onClick={() => rotate(0.8)}>↻</button>
        </div>
      )}

      <footer className={l.bottom}>
        <div className={l.profile}>
          <Face file={AVATARS[p.look.style].file} size={44} className="border-2 border-white" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-sm font-black text-white">
              <Tier level={p.level} />
              <button type="button" className={l.nick} title="닉네임 변경" aria-label={`닉네임 변경: ${p.name}`} onClick={() => setRenaming(true)}>
                <span className="truncate">{p.name}</span><span aria-hidden className="text-[10px] opacity-80">✎</span>
              </button>
              <span className="hidden text-[10px] text-sky-100 lg:inline">{tierOf(p.level).name}</span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-indigo-950/50">
              <div className="h-full bg-gradient-to-r from-lime-300 to-yellow-300" style={{ width: `${(p.exp / expToNext(p.level)) * 100}%` }} />
            </div>
            <div className="text-[10px] font-bold text-sky-100">EXP {p.exp}/{expToNext(p.level)}</div>
          </div>
        </div>
        <nav className={l.menu}>
          {([
            ["quests", "quest", "미션", ready],
            ["stats", "stats", "능력치", p.points],
            ["shop", "shop", "상점", 0],
            ["myroom", "home", "마이룸", 0],
            ["alchemy", "alchemy", "연금술사", craftable],
            ["ranking", "trophy", "랭킹", 0],
            ["help", "help", "도움말", 0],
          ] as [Tab, string, string, number][]).map(([id, icon, name, badge]) => (
            <button key={id} className={`${l.menuBtn} ${tab === id ? l.menuOn : ""}`} onClick={() => go(tab === id ? (room ? "room" : "lobby") : id)}>
              <Icon name={icon} className={l.menuIcon} />
              <span>{name}</span>
              {badge > 0 && <i className={l.badge}>{badge}</i>}
            </button>
          ))}
        </nav>
      </footer>

      {creating && (
        <CreateRoom p={p} kind={kind} mapId={isUnlocked(p, mapId) ? mapId : "meadow"} close={() => setCreating(false)}
          create={(r) => { setCreating(false); enter(r); }} />
      )}
      {(!p.named || renaming) && (
        <Nickname p={p} close={p.named ? () => setRenaming(false) : undefined}
          save={(n) => {
            const next = setNickname(p, n);
            if (room?.host && room.title === `${p.name}의 방`) setRoom({ ...room, title: `${next.name}의 방` });
            update(next);
            setRenaming(false);
            setToast(`${next.name} 님, 반가워요!`);
          }} />
      )}
      {toast && <div className={l.toast}>{toast}</div>}
    </div>
  );
}

function Panel({ title, children, extra }: { title: ReactNode; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className={`${l.panel} ${s.rise} flex h-full flex-col overflow-hidden`}>
      <div className={l.panelHead}><h2>{title}</h2>{extra}</div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-4">{children}</div>
    </section>
  );
}

function Nickname({ p, close, save }: { p: Profile; close?: () => void; save: (name: string) => void }) {
  const [name, setName] = useState(p.named ? p.name : "");
  const ok = name.trim().length > 0;
  return (
    <div className={l.modal} onClick={close} onKeyDown={(e) => { if (e.key === "Escape") close?.(); }}>
      <form role="dialog" aria-modal="true" aria-labelledby="nick-title" className={`${l.panel} ${s.rise} w-full max-w-sm space-y-3 p-5 text-center`} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (ok) save(name); }}>
        <Face file={AVATARS[p.look.style].file} size={72} className="mx-auto border-4 border-sky-200" />
        <h2 id="nick-title" className="text-lg font-black text-sky-800">{close ? "닉네임 변경" : "닉네임을 정해 주세요"}</h2>
        <p className="text-xs font-bold text-slate-500">로비와 레이스에서 이 닉네임으로 보여요.</p>
        <input autoFocus aria-label="닉네임" placeholder="닉네임 입력" className={`${l.input} text-center`} maxLength={NICK_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="text-right text-[10px] font-bold text-slate-400">{name.length}/{NICK_MAX}</div>
        <div className="flex justify-center gap-2">
          {close && <button type="button" className={l.small} onClick={close}>취소</button>}
          <button className={l.btnOrange} disabled={!ok}>확인</button>
        </div>
      </form>
    </div>
  );
}

function CreateRoom({ p, kind, mapId, close, create }: { p: Profile; kind: "run" | "survival"; mapId: ThemeId; close: () => void; create: (r: Room) => void }) {
  const [title, setTitle] = useState(`${p.name}의 방`);
  const [team, setTeam] = useState(false);
  const [mode, setMode] = useState<RaceMode>(kind === "survival" ? "survival" : "item");
  const [stomp, setStomp] = useState(true);
  return (
    <div className={l.modal} onClick={close}>
      <form className={`${l.panel} ${s.rise} w-full max-w-sm space-y-3 p-5`} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); create({ id: Date.now() % 1000, title: title.trim() || `${p.name}의 방`, map: mapId, mode, team, stomp, rivals: [], host: true }); }}>
        <h2 className="text-lg font-black text-sky-800">방 만들기</h2>
        <input aria-label="방 제목" className={l.input} maxLength={16} value={title} onChange={(e) => setTitle(e.target.value)} />
        {kind === "run" && (
          <>
            <Seg value={team ? "t" : "s"} set={(v) => setTeam(v === "t")} opts={[["s", "개인전"], ["t", "팀전"]]} />
            <Seg value={mode} set={setMode} opts={[["item", "아이템1"], ["item2", "아이템2"], ["race", "노아이템"]]} />
          </>
        )}
        <Seg value={stomp ? "on" : "off"} set={(v) => setStomp(v === "on")} opts={[["on", "밟기 ON"], ["off", "밟기 OFF"]]} />
        <div className="flex justify-end gap-2">
          <button type="button" className={l.small} onClick={close}>취소</button>
          <button className={l.btnOrange}>만들기</button>
        </div>
      </form>
    </div>
  );
}

function Seg<T extends string>({ value, set, opts }: { value: T; set: (v: T) => void; opts: [T, ReactNode][] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {opts.map(([v, name]) => <button type="button" key={v} aria-pressed={value === v} className={`${l.seg} ${value === v ? l.segOn : ""}`} onClick={() => set(v)}>{name}</button>)}
    </div>
  );
}

function GameRoom({ p, room, maps, setRoom, leave, start }: { p: Profile; room: Room; maps: MapDef[]; setRoom: (r: Room) => void; leave: () => void; start: (r: Room) => void }) {
  const cb = useRef({ setRoom, leave, start });
  useEffect(() => { cb.current = { setRoom, leave, start }; });
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [chat, setChat] = useState<{ who: string; text: string }[]>([{ who: "알림", text: "방에 입장했습니다." }, ...room.rivals.slice(0, 2).map((id) => ({ who: rival(id).name, text: pick([`${p.name} 어서 와!`, "왔구나~ 반가워!", "같이 달리자!"]) }))]);
  const [text, setText] = useState("");
  const [mapPick, setMapPick] = useState(false);
  const m = MAPS.find((x) => x.id === room.map)!;
  const say = (who: string, t: string) => setChat((c) => [...c.slice(-30), { who, text: t }]);

  // other runners trickle in until the room is full
  useEffect(() => {
    if (room.rivals.length >= 7 || count !== null) return;
    const t = setTimeout(() => {
      const next = pick(RIVALS.filter((r) => !room.rivals.includes(r.id)));
      cb.current.setRoom({ ...room, rivals: [...room.rivals, next.id] });
      setChat((c) => [...c.slice(-30), { who: next.name, text: friendLine(next) }]);
    }, 700 + Math.random() * 900);
    return () => clearTimeout(t);
  }, [room, count]);

  // friends in the room keep chatting while waiting
  useEffect(() => {
    if (!room.rivals.length || count !== null) return;
    const t = setInterval(() => {
      const f = rival(pick(room.rivals));
      setChat((c) => [...c.slice(-30), { who: f.name, text: Math.random() < 0.7 ? friendLine(f) : pick(["빨리 시작하자!", "이번 판 기대된다", "다 같이 놀자~"]) }]);
    }, 5000 + Math.random() * 3000);
    return () => clearInterval(t);
  }, [room.rivals, count]);

  useEffect(() => {
    if (count === null) return;
    const t = setTimeout(() => {
      if (count <= 1) { setCount(null); setReady(false); cb.current.start(room); }
      else setCount(count - 1);
    }, 700);
    return () => clearTimeout(t);
  }, [count, room]);

  useEffect(() => {
    if (!ready || count !== null || room.rivals.length < 7) return;
    const t = setTimeout(() => setCount(3), 600);
    return () => clearTimeout(t);
  }, [ready, count, room.rivals.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "F10" && room.host) { e.preventDefault(); if (count === null) setCount(3); }
      if (e.code === "F9" && !room.host) { e.preventDefault(); if (count === null) setReady((r) => !r); }
      if (e.code === "Escape" && count === null) cb.current.leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [room.host, count]);

  const step = (d: number) => {
    const i = maps.findIndex((x) => x.id === room.map);
    setRoom({ ...room, map: maps[(i + d + maps.length) % maps.length].id });
  };
  const slots: (CharacterDef | "me" | null)[] = room.host ? ["me", ...room.rivals.map(rival)] : [...room.rivals.slice(0, 1).map(rival), "me", ...room.rivals.slice(1).map(rival)];
  while (slots.length < 8) slots.push(null);
  // mirrors the in-race team split: alternate rivals relative to the player
  const teamOf = (id: string) => (room.rivals.indexOf(id) % 2 === 1 ? 0 : 1);

  return (
    <div className={`${s.rise} flex h-full flex-col gap-2 overflow-y-auto md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:overflow-hidden`}>
      <div className={`${l.panel} flex shrink-0 flex-col gap-2 p-3 md:min-h-0 md:overflow-y-auto`}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-black text-slate-400">No.{room.id}</span>
          <h2 className="truncate font-black">{room.title}</h2>
          <button className={`${l.small} ml-auto`} onClick={leave} disabled={count !== null}>나가기</button>
        </div>
        <div className="flex items-center gap-1.5">
          <button aria-label="이전 맵" className={l.arrow} onClick={() => step(-1)} disabled={count !== null}>◀</button>
          <button className="relative flex-1 cursor-pointer overflow-hidden rounded-xl" onClick={() => setMapPick(!mapPick)} disabled={count !== null}>
            <MapThumb m={m} className="h-24 md:h-32" />
            <div className="absolute inset-x-0 bottom-0 bg-black/45 px-2 py-1 text-left text-xs font-black text-white">
              {m.name} <span className="text-yellow-300">{"★".repeat(m.difficulty)}</span>
            </div>
          </button>
          <button aria-label="다음 맵" className={l.arrow} onClick={() => step(1)} disabled={count !== null}>▶</button>
        </div>
        {mapPick ? (
          <div className="grid grid-cols-4 gap-1">
            {MAPS.map((x) => {
              const ok = maps.includes(x);
              return (
                <button key={x.id} disabled={!ok} title={x.name} className={`cursor-pointer rounded-lg text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-40 ${x.id === room.map ? "ring-2 ring-orange-400" : ""}`}
                  onClick={() => { setRoom({ ...room, map: x.id }); setMapPick(false); }}>
                  <MapThumb m={x} locked={!ok} className="h-10" />{x.name}
                </button>
              );
            })}
          </div>
        ) : <p className="text-xs text-slate-500">{m.desc}{p.best[m.id] !== undefined && ` · 최고 기록 ${fmt(p.best[m.id]!)}`}</p>}
        <div className={`space-y-1 ${count !== null ? "pointer-events-none opacity-60" : ""}`}>
          {room.mode !== "survival" && (
            <>
              <Seg value={room.team ? "t" : "s"} set={(v) => setRoom({ ...room, team: v === "t" })} opts={[["s", "개인전"], ["t", "팀전"]]} />
              <Seg value={room.mode} set={(v) => setRoom({ ...room, mode: v })} opts={[["item", <><Icon name="pill" /> 아이템1</>], ["item2", <><Icon name="orb" /> 아이템2</>], ["race", <><Icon name="run" /> 노아이템</>]]} />
            </>
          )}
          <Seg value={room.stomp ? "on" : "off"} set={(v) => setRoom({ ...room, stomp: v === "on" })} opts={[["on", <><Icon name="foot" /> 밟기 ON</>], ["off", "밟기 OFF"]]} />
          <p className="text-[11px] text-slate-500">{modeOf(room.mode).desc}</p>
        </div>
        <div className={l.chat}>
          {[...chat].reverse().map((c, i) => <div key={chat.length - i}><b className={c.who === "알림" ? "text-orange-500" : "text-sky-700"}>{c.who}</b> {c.text}</div>)}
        </div>
        <form className="flex gap-1" onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          say(p.name, text.trim());
          setText("");
          if (room.rivals.length) setTimeout(() => { const f = rival(pick(room.rivals)); say(f.name, Math.random() < 0.6 ? friendLine(f) : pick(MACROS)); }, 900);
        }}>
          <input aria-label="채팅" className={`${l.input} !py-1 text-xs`} maxLength={40} placeholder="채팅을 입력하세요" value={text} onChange={(e) => setText(e.target.value)} />
          <button className={l.small}>전송</button>
        </form>
      </div>

      <div className={`${l.panel} flex shrink-0 flex-col gap-2 p-3 md:min-h-0`}>
        <div className="grid grid-cols-4 gap-1.5 md:min-h-0 md:flex-1 md:overflow-y-auto">
          {slots.map((c, i) => {
            if (!c) return <div key={i} className={`${l.slot} ${l.slotEmpty}`}><span className={l.slotNo}>{i + 1}</span>대기 중...</div>;
            const me = c === "me";
            const look = me ? p.look : c.look;
            const team = me ? 0 : teamOf(c.id);
            const isReady = me ? room.host || ready : true;
            return (
              <div key={i} className={`${l.slot} ${me ? l.slotMe : ""}`} style={room.team ? { background: team === 0 ? "#fee2e2" : "#dbeafe", borderColor: team === 0 ? "#f87171" : "#60a5fa" } : undefined}>
                <span className={l.slotNo}>{i + 1}</span>
                {i === 0 && <span className="absolute right-1 top-0.5" title="방장"><Icon name="crown" size={18} /></span>}
                <Face file={AVATARS[look.style].file} size={44} className="border-2 border-white shadow" />
                <Tier level={me ? p.level : rivalLevel(c, p)} />
                <div className="w-full truncate text-center text-xs font-black">{me ? p.name : c.name}</div>
                {room.team && <div className={`text-[10px] font-black ${team === 0 ? "text-red-600" : "text-blue-600"}`}>{team === 0 ? "레드팀" : "블루팀"}</div>}
                <div className={`text-[11px] font-black italic ${isReady ? "text-emerald-600" : "text-slate-400"}`}>{i === 0 ? "HOST" : isReady ? "READY" : "WAIT"}</div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto text-xs font-bold text-slate-500">{room.rivals.length + 1}/8명</span>
          {room.host
            ? <button className={`${l.btnOrange} !px-10 !py-3 text-lg italic`} disabled={count !== null} onClick={() => setCount(3)}>START <kbd className="text-xs not-italic">F10</kbd></button>
            : <button className={`${ready ? l.btnBlue : l.btnOrange} !px-10 !py-3 text-lg italic`} disabled={count !== null} onClick={() => setReady(!ready)}>{ready ? "CANCEL" : "READY"} <kbd className="text-xs not-italic">F9</kbd></button>}
        </div>
      </div>
      {count !== null && <div className="pointer-events-none fixed inset-0 z-20 grid place-items-center bg-indigo-950/30"><div key={count} className={`${s.big} ${s.pop} text-9xl`}>{count}</div></div>}
    </div>
  );
}

function Solo({ p, mapId, selectMap, start }: { p: Profile; mapId: ThemeId; selectMap: (id: ThemeId) => void; start: (id: ThemeId) => void }) {
  const m = MAPS.find((x) => x.id === mapId)!;
  return (
    <Panel title={<><Icon name="timer" /> 혼자달리기 · 챌린지</>}>
      <p className="mb-3 text-xs text-slate-500">기록에 따라 메달을 받아요. 메달이 있는 맵은 이후 레이스에서 보너스 EXP를 받습니다.</p>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {MAPS.map((x) => {
          const ok = isUnlocked(p, x.id);
          const md = p.medals[x.id];
          return (
            <button key={x.id} disabled={!ok} onClick={() => selectMap(x.id)} className={`${s.pick} ${x.id === mapId ? s.pickOn : ""} p-1.5 text-left disabled:cursor-not-allowed disabled:opacity-40`}>
              <MapThumb m={x} locked={!ok} className="h-16" />
              <div className="mt-1 flex justify-between text-xs font-black"><span>{x.name}</span><span>{md !== undefined ? <Icon name={MEDALS[md].icon} /> : ""}</span></div>
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        {MEDALS.map((md, i) => (
          <div key={md.name} className={`rounded-xl p-2 text-center text-xs font-bold ${(p.medals[m.id] ?? -1) >= i ? "bg-amber-100" : "bg-slate-100"}`}>
            <div><Icon name={md.icon} size={40} /></div>{md.name}<div className="tabular-nums text-slate-500">{fmt(medalTime(m, i))}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-sm font-bold text-slate-600">{m.name} 최고 기록: {p.best[m.id] !== undefined ? fmt(p.best[m.id]!) : "-"}</span>
        <button className={l.btnOrange} onClick={() => start(m.id)}>START</button>
      </div>
    </Panel>
  );
}

function Wardrobe({ shop, p, update, preview }: { shop: boolean; p: Profile; update: (p: Profile) => void; preview: (look: Look | null) => void }) {
  const [slot, setSlot] = useState<Slot>(shop ? "hat" : "style");
  const [sel, setSel] = useState<Item | null>(null);
  const list = ITEMS.filter((i) => i.slot === slot && (shop ? !i.recipe && i.price > 0 : p.owned.includes(i.id)));
  const choose = (i: Item) => {
    if (shop) { setSel(i); preview(wear(p.look, i)); }
    else { setSel(i); update(equip(p, i)); }
  };
  const dye = (k: ColorKey, c: number | null) => {
    const look = c === null ? { ...p.look, dyes: { ...p.look.dyes, [k]: false } } : { ...p.look, [k]: c, dyes: { ...p.look.dyes, [k]: true } };
    update({ ...p, look });
  };
  return (
    <Panel title={shop ? <><Icon name="shop" /> 상점</> : <><Icon name="home" /> 마이룸</>}>
      <div className="mb-2 flex flex-wrap gap-1">
        {(Object.keys(SLOT_LABELS) as Slot[]).map((k) => (
          <button key={k} className={`${l.seg} ${slot === k ? l.segOn : ""}`} onClick={() => { setSlot(k); setSel(null); preview(null); }}>{SLOT_LABELS[k]}</button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {list.map((i) => {
          const owned = p.owned.includes(i.id);
          const on = p.look[i.slot] === i.value;
          const g = i.recipe ? GRADES[p.grades[i.id] ?? 0] : null;
          return (
            <button key={i.id} onClick={() => choose(i)} className={`${s.pick} ${(shop ? sel?.id === i.id : on) ? s.pickOn : ""} p-1.5 text-center`}>
              {i.slot === "style" ? <Face file={AVATARS[i.value as HairStyle].file} size={44} className="mx-auto" /> : <div className={l.itemArt}><Icon name={i.icon} size={46} /></div>}
              <div className="text-[11px] font-black leading-tight" style={g ? { color: g.color } : undefined}>{itemLabel(p, i)}</div>
              <div className="my-0.5 min-h-3 text-[10px] font-bold leading-tight text-emerald-600">
                {bonusLines(i, p.grades[i.id] ?? 0).slice(0, 3).map((b) => <div key={b}>{b}</div>)}
              </div>
              <div className="mt-0.5 text-[10px] font-bold text-slate-500">
                {shop ? (owned ? "보유 중" : p.level < i.level ? <><Icon name="lock" /> Lv.{i.level}</> : <><Icon name="money" /> {i.price}</>) : on ? "착용 중" : "착용하기"}
              </div>
            </button>
          );
        })}
      </div>
      {sel && (
        <div className="sticky bottom-0 mt-2 flex items-center gap-2 rounded-xl border-2 border-amber-300 bg-amber-50 p-2.5 text-sm">
          {sel.slot !== "style" && <Icon name={sel.icon} size={40} />}
          <div className="min-w-0 flex-1">
            <div className="font-black">{itemLabel(p, sel)}</div>
            <div className="text-[11px] font-bold text-emerald-700">{bonusLines(sel, p.grades[sel.id] ?? 0).join(" · ") || "옵션 없음"}</div>
          </div>
          {shop && !p.owned.includes(sel.id) && (
            <button disabled={p.gold < sel.price || p.level < sel.level} className={`${l.btnOrange} !px-4 !py-1.5 text-sm`}
              onClick={() => { update(buyItem(p, sel)); setSel(null); preview(null); }}>
              {p.level < sel.level ? `Lv.${sel.level} 필요` : p.gold < sel.price ? "TR 부족" : `${sel.price} TR 구매`}
            </button>
          )}
        </div>
      )}
      {!shop && (
        <div className="mt-3 space-y-1.5 rounded-xl bg-sky-50 p-2.5">
          <h3 className="text-xs font-black text-sky-800"><Icon name="palette" /> 염색</h3>
          {(Object.keys(COLOR_LABELS) as ColorKey[]).map((k) => (
            <div key={k} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-xs font-bold text-slate-500">{COLOR_LABELS[k]}</span>
              <div className="flex flex-wrap gap-1">
                <button aria-label={`${COLOR_LABELS[k]} 원래 색`} title="원래 색" onClick={() => dye(k, null)}
                  className={`h-6 w-6 cursor-pointer rounded-full border-2 bg-white text-[11px] font-black text-slate-500 ${!p.look.dyes?.[k] ? "scale-110 border-orange-500" : "border-slate-200"}`}>↺</button>
                {PALETTES[k].map((c) => (
                  <button key={c} aria-label={`${COLOR_LABELS[k]} ${hex(c)}`} onClick={() => dye(k, c)}
                    className={`h-6 w-6 cursor-pointer rounded-full border-2 ${p.look.dyes?.[k] && p.look[k] === c ? "scale-110 border-orange-500" : "border-slate-200"}`}
                    style={{ background: hex(c) }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Alchemy({ p, update }: { p: Profile; update: (p: Profile) => void }) {
  const [done, setDone] = useState<{ item: Item; grade: number } | null>(null);
  return (
    <Panel title={<><Icon name="alchemy" /> 연금술사</>}>
      <p className="mb-2 text-xs text-slate-500">레이스를 완주하면 맵 카드를 얻어요. 카드를 모아 연금 아이템을 만들면 등급이 무작위로 정해지고, 다시 만들면 더 높은 등급이 유지됩니다.</p>
      <div className="mb-3 grid grid-cols-4 gap-1.5 md:grid-cols-8">
        {MAPS.map((m) => (
          <div key={m.id} className={`${l.card} ${p.cards[m.id] ? "" : "opacity-40"}`} style={{ background: `linear-gradient(160deg, ${hex(m.skyTop)}, ${hex(m.side)})` }}>
            <Icon name={m.emoji} size={36} />
            <span className="text-[10px] leading-tight">{m.name}</span>
            <b className="text-sm">×{p.cards[m.id] ?? 0}</b>
          </div>
        ))}
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {ITEMS.filter((i) => i.recipe).map((i) => {
          const g = p.grades[i.id];
          return (
            <div key={i.id} className="flex items-center gap-3 rounded-xl bg-violet-50 p-2.5">
              <span className={`${l.itemArt} shrink-0`}><Icon name={i.icon} size={46} /></span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-black" style={g !== undefined ? { color: GRADES[g].color } : undefined}>{itemLabel(p, i)}</div>
                <div className="text-[10px] font-bold text-emerald-700">{bonusLines(i, g ?? 0).join(" · ")}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(Object.entries(i.recipe!) as [ThemeId, number][]).map(([id, n]) => {
                    const have = p.cards[id] ?? 0;
                    const m = MAPS.find((x) => x.id === id)!;
                    return <span key={id} className={`rounded-full px-2 text-[10px] font-black ${have >= n ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"}`}><Icon name={m.emoji} /> {have}/{n}</span>;
                  })}
                </div>
              </div>
              <button disabled={!canCraft(p, i)} className={`${l.btnOrange} !px-3 !py-1.5 text-xs`} onClick={() => {
                const r = craft(p, i);
                if (r) { update(r.profile); setDone({ item: i, grade: r.grade }); }
              }}>조합</button>
            </div>
          );
        })}
      </div>
      {done && (
        <div className={l.modal} onClick={() => setDone(null)}>
          <div className={`${l.panel} ${s.pop} p-8 text-center`}>
            <Icon name={done.item.icon} size={96} />
            <div className="mt-2 text-xl font-black" style={{ color: GRADES[done.grade].color }}>{GRADES[done.grade].name} {done.item.name}</div>
            <div className="mt-1 text-xs font-bold text-emerald-700">{bonusLines(done.item, done.grade).join(" · ")}</div>
            <button className={`${l.btnBlue} mt-4`}>확인</button>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Ranking({ p }: { p: Profile }) {
  const [id, setId] = useState<ThemeId | "level">("level");
  const m = MAPS.find((x) => x.id === id);
  const rows = m
    ? [
      ...RIVALS.map((r, i) => ({ name: r.name, file: AVATARS[r.look.style].file, v: m.length / (15 + ((i * 37 + m.seed) % 60) / 10) + 4, me: false, lv: rivalLevel(r, p) })),
      ...(p.best[m.id] !== undefined ? [{ name: p.name, file: AVATARS[p.look.style].file, v: p.best[m.id]!, me: true, lv: p.level }] : []),
    ].sort((a, b) => a.v - b.v)
    : [
      ...RIVALS.map((r) => ({ name: r.name, file: AVATARS[r.look.style].file, v: rivalLevel(r, p), me: false, lv: rivalLevel(r, p) })),
      { name: p.name, file: AVATARS[p.look.style].file, v: p.level + 0.5, me: true, lv: p.level },
    ].sort((a, b) => b.v - a.v);
  return (
    <Panel title={<><Icon name="trophy" /> 랭킹</>}>
      <div className="mb-3 flex flex-wrap gap-1">
        <button className={`${l.seg} ${id === "level" ? l.segOn : ""}`} onClick={() => setId("level")}>레벨</button>
        {MAPS.map((x) => <button key={x.id} className={`${l.seg} ${id === x.id ? l.segOn : ""}`} onClick={() => setId(x.id)}><Icon name={x.emoji} /> {x.name}</button>)}
      </div>
      <div className="space-y-1">
        {rows.map((r, i) => (
          <div key={r.name + r.me} className={`flex items-center gap-2 rounded-lg px-3 py-1 text-sm ${r.me ? "bg-orange-100 font-black" : "bg-slate-50"}`}>
            <span className="w-6 font-black italic"><Rank n={i + 1} /></span>
            <Face file={r.file} size={26} />
            <Tier level={r.lv} />
            <span className="flex-1">{r.name}</span>
            <span className="tabular-nums text-slate-600">{m ? fmt(r.v) : `Lv.${r.lv}`}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function StatsPanel({ p, update, reset }: { p: Profile; update: (p: Profile) => void; reset: () => void }) {
  const total = totalStats(p);
  const perks = totalPerks(p);
  const gaugeMax = Math.min(3, 1 + perks.gauge / 100);
  return (
    <Panel title={<><Icon name="stats" /> 능력치</>} extra={<span className="text-sm font-black text-yellow-200">남은 포인트 {p.points}</span>}>
      <div className="space-y-2.5">
        {(Object.keys(STAT_LABELS) as (keyof Stats)[]).map((k) => {
          const bonus = total[k] - p.stats[k];
          return (
            <div key={k} className="flex items-center gap-3">
              <span className="w-16 shrink-0 text-sm font-bold text-slate-600">{STAT_LABELS[k]}</span>
              <div className="flex h-3 flex-1 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full bg-orange-400" style={{ width: `${(p.stats[k] / STAT_CAP) * 100}%` }} />
                <div className="h-full bg-emerald-400" style={{ width: `${(bonus / STAT_CAP) * 100}%` }} />
              </div>
              <span className="w-14 text-sm font-black tabular-nums">{total[k]}{bonus > 0 && <span className="text-xs text-emerald-600"> +{bonus}</span>}</span>
              <button aria-label={`${STAT_LABELS[k]} 올리기`} disabled={p.points <= 0 || p.stats[k] >= STAT_CAP} onClick={() => update(addStat(p, k))}
                className="h-8 w-8 cursor-pointer rounded-lg bg-orange-500 font-black text-white disabled:cursor-not-allowed disabled:bg-slate-300">+</button>
            </div>
          );
        })}
        <p className="text-xs text-slate-500">레벨이 오를 때마다 포인트 2를 받습니다. 초록색은 아이템 보너스이고 최대치는 15입니다.</p>
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-xs font-bold text-slate-600">대시 게이지 {Math.round(gaugeMax * 100)}%</span>
          <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-slate-700">
            {GAUGE_COLORS.map((c, i) => gaugeMax > i && <div key={c} className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(1, gaugeMax - i) * 100}%`, background: c }} />)}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(PERK_LABELS) as (keyof Perks)[]).map((k) => (
            <div key={k} className="rounded-xl bg-sky-50 px-2.5 py-1.5">
              <div className="flex justify-between text-xs font-black"><span>{PERK_LABELS[k]}</span><span className={perks[k] > 0 ? "text-emerald-600" : "text-slate-400"}>+{perks[k]}%</span></div>
              <div className="text-[10px] text-slate-500">{PERK_DESC[k]}</div>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button className={l.small} onClick={() => update(resetStats(p))}>포인트 초기화</button>
          <button className="ml-auto cursor-pointer text-xs text-slate-400 underline" onClick={reset}>저장 데이터 삭제</button>
        </div>
      </div>
    </Panel>
  );
}

function Help() {
  const keys = [["↑↓←→", "이동"], ["Ctrl / Space", "점프 · 2단 점프 · 연타로 빠른 낙하"], ["Z", "대시 · 착지대시"], ["Shift", "아이템 사용"], ["Shift + Z", "분노"], ["F1 ~ F8", "채팅 매크로"], ["드래그 / Q·E", "시점 회전"], ["C", "시점 초기화"], ["Tab", "탈락 후 관전"]];
  return (
    <Panel title={<><Icon name="help" /> 도움말</>}>
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {keys.map(([k, v]) => <div key={k} className="rounded-lg bg-sky-50 px-3 py-1.5 text-xs"><b className="text-sky-800">{k}</b> {v}</div>)}
      </div>
      <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-slate-600">
        <li>높은 곳에서 떨어질 때 착지 직전에 Z를 누르면 착지대시가 나가요. 실패하면 비틀거립니다.</li>
        <li>대시 게이지가 0일 때 계속 달리면 3초간 탈진해요.</li>
        <li>분노 게이지가 가득 차면 대시가 잠기고 Shift+Z로 분노를 발동해요.</li>
        <li>힘이 더 높으면 부딪힌 상대를 밀쳐내고 대시 게이지를 얻어요.</li>
        <li>1등이 골인하면 카운트다운이 시작되고, 시간 안에 못 들어오면 TIME OVER예요.</li>
      </ul>
      {(["item", "item2"] as const).map((set) => (
        <div key={set} className="mt-3">
          <h3 className="mb-1 text-sm font-black"><Icon name={modeOf(set).icon} /> {modeOf(set).name}</h3>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {ITEM_SETS[set].map((id) => <div key={id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px]"><Icon name={POWERS[id].icon} size={32} /><div><b>{POWERS[id].name}</b><div className="text-slate-500">{POWERS[id].desc}</div></div></div>)}
          </div>
        </div>
      ))}
    </Panel>
  );
}
