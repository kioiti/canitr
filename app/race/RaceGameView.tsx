"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Control, RaceGame } from "./engine/game";
import { GAUGE_COLORS, ITEM_SETS, MAPS, MEDALS, MODES, POWERS, hex, isItemMode, tierOf, type HudState, type Look, type RaceResult, type RaceSetup, type ThemeId } from "./engine/data";
import { applyResult, isUnlocked, loadProfile, newProfile, saveProfile, totalPerks, totalStats, type Profile, type Reward } from "./engine/profile";
import Lobby, { Face, Icon, Rank, Tier, fmt } from "./Lobby";
import s from "./race.module.css";

function Hold({ onChange, children, className = "" }: { onChange: (on: boolean) => void; children: ReactNode; className?: string }) {
  return (
    <button
      className={`${s.tbtn} ${className}`}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); onChange(true); }}
      onLostPointerCapture={() => onChange(false)}
    >
      {children}
    </button>
  );
}

function Tap({ onTap, children, className = "" }: { onTap: () => void; children: ReactNode; className?: string }) {
  return (
    <button className={`${s.tbtn} ${className}`} onPointerDown={(e) => { e.preventDefault(); onTap(); }}>
      {children}
    </button>
  );
}

const toDef = (p: Profile) => ({ id: "player", name: p.name, look: p.look, stats: totalStats(p), perks: totalPerks(p) });

export default function RaceGameView() {
  const host = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<RaceGame | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reward, setReward] = useState<Reward | null>(null);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [mapId, setMapId] = useState<ThemeId>(MAPS[0].id);
  const [setup, setSetup] = useState<RaceSetup>({ mode: "item", stomp: true, team: false, level: 1, rivals: [] });
  const [ceremony, setCeremony] = useState(true);
  const profileRef = useRef<Profile | null>(null);

  useEffect(() => {
    for (const p of Object.values(POWERS)) new Image().src = `/icons/${p.icon}.webp`;
    let cancelled = false;
    let g: RaceGame | null = null;
    Promise.all([import("./engine/game"), import("./engine/avatar").then((m) => m.loadAvatars()), import("./engine/items").then((m) => m.loadItems())])
      .then(([{ RaceGame }]) => {
        if (cancelled || !host.current) return;
        const p = loadProfile();
        profileRef.current = p;
        setProfile(p);
        g = new RaceGame(host.current, setHud, (r) => {
          const { profile: next, reward } = applyResult(profileRef.current!, r);
          profileRef.current = next;
          saveProfile(next);
          setProfile(next);
          setReward(reward);
          setResult(r);
          setCeremony(true);
        });
        const first = MAPS.filter((m) => isUnlocked(p, m.id)).at(-1) ?? MAPS[0];
        setMapId(first.id);
        g.selectMap(first.id);
        g.setPlayer(toDef(p));
        setGame(g);
      })
      .catch(() => {
        if (!cancelled) setError("3D 그래픽을 실행할 수 없습니다. WebGL을 지원하는 브라우저에서 다시 시도해 주세요.");
      });
    return () => {
      cancelled = true;
      g?.dispose();
      setGame(null);
    };
  }, []);

  const update = (p: Profile) => {
    profileRef.current = p;
    saveProfile(p);
    setProfile(p);
    game?.setPlayer(toDef(p));
  };

  const run = (fn: (g: RaceGame) => void) => () => {
    if (game) fn(game);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const hold = (c: Control) => (on: boolean) => game?.setControl(c, on);

  const startRace = (id: ThemeId = mapId, st: RaceSetup = setup) => {
    if (!game || !profileRef.current) return;
    setMapId(id);
    setSetup(st);
    setReward(null);
    game.selectMap(id);
    game.setPlayer(toDef(profileRef.current));
    game.setPreview(profileRef.current.look);
    game.setSetup(st);
    game.start();
    (document.activeElement as HTMLElement | null)?.blur();
  };

  const phase = hud?.phase;
  const inRace = phase === "countdown" || phase === "racing" || phase === "paused";

  useEffect(() => {
    if (!game || !inRace) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "F9") {
        e.preventDefault();
        if (!e.repeat && profileRef.current) { setReward(null); game.setPlayer(toDef(profileRef.current)); game.start(); }
      } else if (e.code === "F10") {
        e.preventDefault();
        game.toMenu();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [game, inRace]);
  const nextMap = MAPS[MAPS.findIndex((m) => m.id === mapId) + 1];
  const curMap = MAPS.find((m) => m.id === mapId)!;
  const showCeremony = phase === "finished" && !!hud?.podium && ceremony;
  useEffect(() => {
    if (!showCeremony) return;
    const t = setTimeout(() => setCeremony(false), 3200);
    return () => clearTimeout(t);
  }, [showCeremony]);
  const set = hud?.mode === "item2" ? ITEM_SETS.item2 : ITEM_SETS.item;

  return (
    <div className={s.root}>
      <div ref={host} className={s.stage} />

      {(!hud || !profile) && (
        <div className="absolute inset-0 grid place-items-center p-6 text-center font-bold text-indigo-900">
          {error ?? "모험을 준비하는 중..."}
        </div>
      )}

      {profile && game && (
        <Lobby
          active={phase === "menu"}
          profile={profile}
          update={update}
          mapId={mapId}
          selectMap={(id) => { setMapId(id); game.selectMap(id); }}
          start={(id, st) => startRace(id, st)}
          preview={(look: Look | null) => game.setPreview(look ?? profileRef.current!.look)}
          rotate={(d) => game.rotatePreview(d)}
          closeUp={(on) => game.setCloseUp(on)}
          reset={() => {
            if (!window.confirm("저장 데이터를 모두 지우고 처음부터 시작할까요?")) return;
            update(newProfile());
            setMapId(MAPS[0].id);
            game.selectMap(MAPS[0].id);
          }}
        />
      )}

      {hud && inRace && (
        <div className="absolute inset-0 pointer-events-none">
          <div className={`${s.fx} ${hud.dashing || hud.diving ? s.fxOn : ""}`}><div className={s.speed} /></div>
          {hud.burst && <div key={hud.burst.id} className={s.burst} data-kind={hud.burst.kind} />}
          <div className={`${s.fx} ${hud.furyActive ? s.fxOn : ""}`}><div className={s.furyGlow} /></div>
          {hud.lowDash && <div className={s.lowDash} />}
          {hud.blinded && <div className={s.bucket} />}
          {hud.chaser !== null && hud.chaser < 15 && !hud.dropping && hud.outcome === null && <div className={s.chaseGlow} />}

          <div className="absolute left-3 top-2 md:left-5 md:top-3">
            <div className={`${s.rank} ${hud.rank > 3 ? s.rankLow : ""}`} data-rank={hud.rank}>
              <span className={s.rankNum}>{hud.rank}</span>
              <span className={s.rankSuf}>{["st", "nd", "rd"][hud.rank - 1] ?? "th"}</span>
            </div>
            <div className={s.time}><small>TIME</small> {fmt(hud.time)}</div>
            <div className="mt-2 flex items-center gap-2">
              <div className={`${s.orb} ${hud.furyReady ? s.orbReady : ""}`}>
                {hud.portrait && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={hud.portrait} alt="" className={s.portrait} />
                )}
                <svg viewBox="0 0 100 100" className={s.orbSvg} aria-hidden>
                  <defs>
                    <linearGradient id="rainbow" x1="0" y1="0" x2="0" y2="1">
                      {["#ff4d4d", "#ff9f1c", "#ffe14d", "#3ddc6a", "#3b8cff", "#a855f7"].map((c, i) => <stop key={c} offset={i / 5} stopColor={c} />)}
                    </linearGradient>
                  </defs>
                  <path d="M 44 92 A 42.5 42.5 0 0 1 44 8" className={s.orbTrack} />
                  <path d="M 56 92 A 42.5 42.5 0 0 0 56 8" className={s.orbTrack} />
                  {hud.fury > 0.005 && <path d="M 44 92 A 42.5 42.5 0 0 1 44 8" pathLength={100} className={`${s.orbFill} ${s.orbFury}`} strokeDasharray={`${hud.fury * 100} 100`} />}
                  {GAUGE_COLORS.map((c, i) => {
                    const v = Math.min(1, hud.stamina - i);
                    return v > 0.005 && (
                      <path key={c} d="M 56 92 A 42.5 42.5 0 0 0 56 8" pathLength={100} className={s.orbFill} style={{ stroke: c, filter: `drop-shadow(0 0 1.5px ${c})` }} strokeDasharray={`${v * 100} 100`} />
                    );
                  })}
                  {hud.furyReady && (
                    <g className={s.rainbow}>
                      <path d="M 44 92 A 42.5 42.5 0 0 1 44 8" className={s.orbFill} stroke="url(#rainbow)" />
                      <path d="M 56 92 A 42.5 42.5 0 0 0 56 8" className={s.orbFill} stroke="url(#rainbow)" />
                    </g>
                  )}
                </svg>
              </div>
              <div className="flex flex-col gap-1">
                <div className={`${s.pill} flex items-center gap-1`}>{profile && <Tier level={profile.level} />}{profile?.name}</div>
                <div className={s.pill}><Icon name="coin" /> {hud.coins}</div>
                <div className={s.legend}><i className={s.legFury} />분노 <i className={s.legDash} />대시</div>
              </div>
            </div>
            {hud.furyReady && (
              <p className={`${s.big} ${s.pulse} mt-1 text-lg`}>분노! <span className={s.keys}>Shift + Z</span></p>
            )}
            {hud.exhausted && <div className={`${s.status} ${s.statusBad} mt-1`}><Icon name="tired" /> 탈진</div>}
            {hud.status.length > 0 && (
              <div className="mt-1 flex flex-col gap-1">
                {hud.status.map((t) => <div key={t.text} className={s.status}><Icon name={t.icon} /> {t.text}</div>)}
              </div>
            )}
            {isItemMode(hud.mode) && (
              <div className={s.itemSlot}>
                <div className={`${s.itemBox} ${hud.mode === "item2" ? s.item2 : ""} ${hud.power && !hud.rolling ? s.itemFull : ""}`}>
                  {hud.power ? (
                    <span key={hud.rolling ? Math.floor(hud.time * 12) : hud.power} className={s.itemIcon}>
                      <Icon name={POWERS[hud.rolling ? set[Math.floor(hud.time * 12) % set.length] : hud.power].icon} className={s.itemImg} />
                    </span>
                  ) : <span className="text-white/40 text-2xl font-black">?</span>}
                </div>
                {hud.power && !hud.rolling && (
                  <div className={s.itemName}>
                    <b>{POWERS[hud.power].name}</b> <kbd className={s.keys}>Shift</kbd>
                    <div className="text-[10px] opacity-80">{POWERS[hud.power].desc}</div>
                  </div>
                )}
              </div>
            )}
          </div>

          {hud.chaser !== null && phase === "racing" && !hud.dropping && hud.outcome === null && (
            <div className={`${s.chase} ${hud.chaser < 15 ? s.chaseNear : ""}`}>
              <Icon name="monster" /> 몬스터까지 {Math.round(hud.chaser)}m
            </div>
          )}

          {hud.taunt && phase === "racing" && (
            <div className="absolute inset-x-0 top-[14%] text-center">
              <div className={`${s.big} ${s.pop} text-3xl md:text-5xl`}>서두르세요!</div>
              <div className={`${s.pill} mx-auto mt-1`}>{hud.racers[0]?.name}님이 1등으로 골인!</div>
            </div>
          )}
          {hud.finalCount !== null && phase === "racing" && (
            <div className="absolute inset-x-0 top-[12%] flex flex-col items-center">
              <div className={s.pill}><Icon name="clock" /> 곧 종료돼요!</div>
              <div className="relative mt-1">
                <Icon name="devilface" size={48 + (10 - hud.finalCount) * 10} className="transition-all" />
                <div key={hud.finalCount} className={`${s.big} ${s.pop} absolute -bottom-4 -right-8 text-6xl`}>{hud.finalCount}</div>
              </div>
            </div>
          )}
          {hud.outcome === "gameover" && phase === "racing" && (
            <div className="pointer-events-auto absolute inset-x-0 bottom-16 flex flex-col items-center gap-2">
              <div className={s.pill}>{hud.spectating ? <><Icon name="eyes" /> {hud.spectating} 관전 중</> : "다른 러너를 관전할 수 있어요"}</div>
              <div className="flex gap-2">
                <button className={`${s.topBtn} ${s.topBlue}`} onClick={run((g) => g.spectate())}>관전 <kbd>Tab</kbd></button>
                <button className={`${s.topBtn} ${s.topPink}`} onClick={run((g) => g.finishNow())}>결과 보기</button>
              </div>
            </div>
          )}

          <div className={`${s.corner} absolute right-2 top-2 md:right-4 md:top-3 flex gap-1.5 pointer-events-auto`}>
            <button aria-label="소리" className={`${s.topBtn} ${s.topGray}`} onClick={run((g) => g.toggleMute())}><Icon name={hud.muted ? "mute" : "sound"} size={20} /></button>
            <button aria-label="일시정지" className={`${s.topBtn} ${s.topGray}`} onClick={run((g) => g.togglePause())}><Icon name="pause" size={20} /></button>
            <button className={`${s.topBtn} ${s.topBlue}`} onClick={() => startRace()}>다시하기 <kbd>F9</kbd></button>
            <button className={`${s.topBtn} ${s.topPink}`} onClick={run((g) => g.toMenu())}>그만하기 <kbd>F10</kbd></button>
          </div>

          <div className="absolute right-4 top-14 hidden flex-col items-end gap-2 md:flex">
          <svg viewBox="0 0 100 100" className={s.minimap} aria-hidden>
            <polyline points={hud.minimap.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
            {hud.minimap.length > 0 && <circle cx={hud.minimap[hud.minimap.length - 1].x} cy={hud.minimap[hud.minimap.length - 1].y} r="4" fill="#e0458a" stroke="#fff" strokeWidth="1.5" />}
            {[...hud.dots].sort((a, b) => Number(a.me) - Number(b.me)).map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={d.me ? 4.5 : 3} fill={d.me ? "#ffb000" : d.color} stroke="#fff" strokeWidth="1.2" />
            ))}
          </svg>
          <div className={s.board}>
            <div className={s.boardTitle}>{hud.mapName} · {hud.team ? "팀전" : MODES.find((m) => m.id === hud.mode)?.name}</div>
            {hud.racers.map((r) => (
              <div key={r.name} className={`${s.boardRow} ${r.isPlayer ? s.boardMe : ""} ${r.out ? "opacity-40 line-through" : ""}`}>
                <span className={s.boardRank}>{r.rank}</span>
                <span className="rounded-full" style={{ boxShadow: `0 0 0 2px ${r.color}` }}><Face file={r.avatar} size={16} /></span>
                <span className="flex-1">{r.name}</span>
                {r.finishTime !== null && <Icon name="flag" />}
                {r.out && <span>OUT</span>}
              </div>
            ))}
          </div>
          </div>

          <div className={`${s.chatLog} ${s.keys}`}>
            {hud.chat.map((c) => (
              <div key={c.id} className={c.sys ? "text-yellow-200" : ""}><b>{c.who}</b> {c.text}</div>
            ))}
          </div>

          {phase === "countdown" && hud.countdown > 0 && (
            <div className="absolute inset-0 grid place-items-center">
              <div key={hud.countdown} className={`${s.big} ${s.pop} text-9xl`}>{hud.countdown}</div>
            </div>
          )}
          {hud.message && (
            <div className="absolute inset-x-0 top-[26%] text-center px-4">
              <div key={hud.message.id} className={`${s.big} ${s.pop} inline-block text-4xl md:text-7xl`}>{hud.message.icon && <Icon name={hud.message.icon} className="mr-2 !h-[1.2em] !w-[1.2em]" />}{hud.message.text}</div>
            </div>
          )}

          {hud.dropping && phase === "racing" && (
            <div className={`${s.hint} absolute left-1/2 -translate-x-1/2 top-[20%] md:top-14`}>
              <kbd>Ctrl</kbd> 연타하면 빠르게 낙하! <span className="mx-1 opacity-50">|</span> 착지 직전 <kbd>Z</kbd> 착지 대시
            </div>
          )}

          {hud.canLandDash && phase === "racing" && (
            <div className={`${s.hint} absolute left-1/2 -translate-x-1/2 top-[20%] md:top-14`}>
              착지 직전 <kbd>Z</kbd> 착지 대시!
            </div>
          )}

          <div className={s.progressWrap}>
            <div className={s.lap}><small>LAP</small><b>1</b><span>/1</span></div>
            <div className={s.progress}>
              <span className={s.pStart}>START</span>
              <div className={s.pTrack}>
                {hud.racers.filter((r) => !r.out).map((r) => (
                  <span key={r.name} className={`${s.pDot} ${r.isPlayer ? s.pMe : ""}`} style={{ left: `${r.progress * 100}%`, background: r.color, borderColor: r.color }}>
                    <Face file={r.avatar} size={r.isPlayer ? 22 : 14} />
                  </span>
                ))}
              </div>
              <span className={s.pGoal}>GOAL</span>
            </div>
          </div>

          {phase !== "paused" && (
            <div className={`${s.touch} pointer-events-auto`}>
              <div className="absolute left-4 bottom-14 grid grid-cols-3 gap-1">
                <span /><Hold onChange={hold("up")}>▲</Hold><span />
                <Hold onChange={hold("left")}>◀</Hold><Hold onChange={hold("down")}>▼</Hold><Hold onChange={hold("right")}>▶</Hold>
              </div>
              <div className="absolute right-4 bottom-14 grid grid-cols-2 gap-2">
                <Tap onTap={() => game?.fury()} className="text-xs">분노</Tap>
                <Hold onChange={hold("dash")} className="text-xs">대시</Hold>
                {isItemMode(hud.mode) ? <Tap onTap={() => game?.useItem()} className="text-[11px]">아이템</Tap> : <span />}
                <Tap onTap={() => game?.jump()} className="text-sm">점프</Tap>
              </div>
            </div>
          )}
        </div>
      )}

      {phase === "paused" && (
        <div className="absolute inset-0 grid place-items-center bg-indigo-950/40">
          <div className={`${s.card} ${s.rise} p-7 w-72 flex flex-col gap-3 text-center`}>
            <h2 className="text-2xl font-black mb-2">일시정지</h2>
            <button className={s.btn} onClick={run((g) => g.togglePause())}>계속하기</button>
            <button className={s.btn2} onClick={() => startRace()}>다시 시작</button>
            <button className={s.btn2} onClick={run((g) => g.toMenu())}>대기실로</button>
          </div>
        </div>
      )}

      {showCeremony && hud && (
        <button className="absolute inset-0 flex cursor-pointer flex-col items-center justify-between py-8" onClick={() => setCeremony(false)}>
          <div className={`${s.big} ${s.pop} text-5xl md:text-7xl`}>WINNER!</div>
          <div className={s.pill}>클릭하면 결과표로 넘어가요</div>
        </button>
      )}

      {phase === "finished" && !showCeremony && hud && reward && profile && result && (
        <div className="absolute inset-0 grid place-items-center overflow-y-auto bg-indigo-950/45 p-3">
          <div className={`${s.card} ${s.rise} w-full max-w-2xl overflow-hidden`}>
            <div className={s.resultHead}>
              <span className="text-xs font-black opacity-80">{hud.mapName} · {hud.team ? "팀전" : MODES.find((m) => m.id === hud.mode)?.name}</span>
              <h2 className="text-2xl font-black italic md:text-3xl">
                {result.teamWon !== null ? (result.teamWon ? "레드팀 WIN!" : "레드팀 LOSE") : hud.outcome === "timeover" ? "TIME OVER" : hud.outcome === "gameover" ? "GAME OVER" : hud.outcome === "alive" ? "ALIVE! 최후의 1인" : hud.mode === "solo" ? "GOAL!" : `${hud.rank}등 도착!`}
              </h2>
            </div>
            <div className="p-3 md:p-4">
              <div className="mb-1 grid grid-cols-[2rem_1fr_5.5rem_3.5rem] gap-2 px-2 text-[10px] font-black text-slate-400 md:grid-cols-[2.5rem_1fr_6rem_5rem]">
                <span>RANK</span><span>RUNNER</span><span>TIME</span><span className="text-right">BONUS</span>
              </div>
              <div className="space-y-1 text-xs md:text-sm">
                {hud.racers.map((r) => (
                  <div key={r.name} className={`grid grid-cols-[2rem_1fr_5.5rem_3.5rem] items-center gap-2 rounded-lg px-2 py-0.5 md:grid-cols-[2.5rem_1fr_6rem_5rem] ${r.isPlayer ? "bg-orange-100 font-black" : "bg-sky-50"}`}>
                    <span className="font-black italic">{r.out ? r.rank : <Rank n={r.rank} />}</span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="rounded-full" style={{ boxShadow: `0 0 0 2px ${r.color}` }}><Face file={r.avatar} size={22} /></span>
                      <span className="truncate">{r.name}</span>
                    </span>
                    <span className="tabular-nums text-slate-600">{r.finishTime !== null ? fmt(r.finishTime) : r.out ? (hud.mode === "survival" ? "GAME OVER" : "TIME OVER") : hud.outcome === "alive" && r.isPlayer ? "ALIVE" : `${Math.round(r.progress * 100)}%`}</span>
                    <span className="text-right text-[11px] font-black text-emerald-600">{r.isPlayer ? (reward.bonus ? `+${reward.bonus}%` : "-") : ""}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-stretch gap-2">
                <div className="grid flex-1 grid-cols-3 gap-1.5 text-center text-xs font-black md:text-sm">
                  <div className="grid place-items-center rounded-xl bg-amber-100 py-2 text-amber-700">+{reward.gold} TR</div>
                  <div className="grid place-items-center rounded-xl bg-violet-100 py-2 text-violet-700">EXP +{reward.exp}</div>
                  <div className="grid place-items-center rounded-xl bg-sky-100 py-2 text-sky-700">코인 {hud.coins}</div>
                  <div className="col-span-3 text-left text-xs font-black">
                    {reward.newRecord && <span className="mr-1 rounded-full bg-orange-400 px-2 py-0.5 text-white">최고 기록</span>}
                    {reward.medal !== null && <span className="mr-1 text-amber-600"><Icon name={MEDALS[reward.medal].icon} /> {MEDALS[reward.medal].name} 메달!</span>}
                    {reward.levels > 0 && <div className="text-violet-600"><Icon name="party" /> 레벨 업! <Icon name={tierOf(profile.level).icon} /> {tierOf(profile.level).name} (Lv.{profile.level})</div>}
                    {reward.unlocked && <div className="text-emerald-600"><Icon name="unlock" /> 새 맵 해금: {reward.unlocked}</div>}
                    {!reward.cleared && hud.mode !== "solo" && <div className="font-bold text-slate-500">{hud.team ? "팀이 이기면 다음 맵이 열려요." : "3등 안에 들면 다음 맵이 열려요."}</div>}
                    {hud.mode === "solo" && reward.medal === null && <div className="font-bold text-slate-500">조금 더 빨리 달리면 메달을 받을 수 있어요.</div>}
                  </div>
                </div>
                {reward.cards > 0 && (
                  <div className={`${s.dropCard} ${s.pop}`} style={{ background: `linear-gradient(160deg, ${hex(curMap.skyTop)}, ${hex(curMap.side)})` }}>
                    <Icon name={curMap.emoji} size={44} />
                    <span className="text-[10px]">{curMap.name}</span>
                    <b>×{reward.cards}</b>
                  </div>
                )}
              </div>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {reward.cleared && nextMap && <button className={`${s.btn} !py-2`} onClick={() => startRace(nextMap.id)}>다음 맵으로!</button>}
                <button className={`${s.btn2} !py-2`} onClick={() => startRace()}>다시 하기</button>
                <button className={`${s.btn2} !py-2`} onClick={run((g) => g.toMenu())}>확인</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
