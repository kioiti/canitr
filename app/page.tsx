
"use client";

import { useState } from "react";

const monsters = [
  { name: "보라색 슬라임", emoji: "🟣", hp: 100, attack: 10, reward: 100 },
  { name: "분노한 고블린", emoji: "👺", hp: 180, attack: 15, reward: 200 },
  { name: "광기의 해골", emoji: "💀", hp: 250, attack: 20, reward: 350 },
  { name: "불꽃 드래곤", emoji: "🐉", hp: 500, attack: 28, reward: 700 },
  { name: "황금 골렘", emoji: "🗿", hp: 800, attack: 35, reward: 1200 },
  { name: "어둠의 군주", emoji: "👑", hp: 1500, attack: 45, reward: 3000 },
];

export default function Home() {
  const [nickname, setNickname] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [playerHp, setPlayerHp] = useState(100);
  const [monsterHp, setMonsterHp] = useState(0);
  const [potions, setPotions] = useState(3);
  const [gold, setGold] = useState(0);
  const [turn, setTurn] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [battle, setBattle] = useState(false);
  const [result, setResult] = useState<"win" | "lose" | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const monster = selected !== null ? monsters[selected] : null;

  function addLog(message: string) {
    setLog((prev) => [message, ...prev].slice(0, 6));
  }

  function startBattle() {
    if (!monster) return;

    setPlayerHp(100);
    setMonsterHp(monster.hp);
    setPotions(3);
    setTurn(0);
    setCooldown(0);
    setResult(null);
    setLog([`${monster.name} 등장!`]);
    setBattle(true);
  }

  function monsterAttack(currentHp: number) {
    if (!monster) return;

    const damage = Math.floor(Math.random() * monster.attack) + 5;
    const nextHp = Math.max(0, currentHp - damage);

    setPlayerHp(nextHp);
    addLog(`${monster.name}의 반격! ${damage} 피해!`);

    if (nextHp <= 0) {
      setResult("lose");
      setBattle(false);
      addLog("플레이어가 쓰러졌습니다!");
    }
  }

  function attack() {
    if (!monster || monsterHp <= 0 || result) return;

    const damage = Math.floor(Math.random() * 21) + 20;
    const nextHp = Math.max(0, monsterHp - damage);

    setMonsterHp(nextHp);
    setTurn((prev) => prev + 1);
    setCooldown((prev) => Math.max(0, prev - 1));
    addLog(`일반 공격! ${damage} 피해!`);

    if (nextHp <= 0) {
      setGold((prev) => prev + monster.reward);
      setBattle(false);
      setResult("win");
      addLog(`${monster.name} 처치! ${monster.reward} 골드 획득!`);
      return;
    }

    monsterAttack(playerHp);
  }

  function specialAttack() {
    if (!monster || cooldown > 0 || result || monsterHp <= 0) return;

    const damage = Math.floor(Math.random() * 31) + 50;
    const nextHp = Math.max(0, monsterHp - damage);

    setMonsterHp(nextHp);
    setCooldown(3);
    setTurn((prev) => prev + 1);
    addLog(`필살기 발동! ${damage} 피해!`);

    if (nextHp <= 0) {
      setGold((prev) => prev + monster.reward);
      setBattle(false);
      setResult("win");
      addLog(`${monster.name} 처치! ${monster.reward} 골드 획득!`);
      return;
    }

    monsterAttack(playerHp);
  }

  function heal() {
    if (potions <= 0 || playerHp >= 100 || result) return;

    const nextHp = Math.min(100, playerHp + 40);

    setPlayerHp(nextHp);
    setPotions((prev) => prev - 1);
    setTurn((prev) => prev + 1);
    addLog("회복 물약 사용! 체력 40 회복!");

    monsterAttack(nextHp);
  }

  function resetGame() {
    setBattle(false);
    setResult(null);
    setSelected(null);
    setPlayerHp(100);
    setMonsterHp(0);
    setTurn(0);
    setCooldown(0);
    setPotions(3);
    setLog([]);
  }

  function bar(hp: number, max: number, color: string) {
    return (
      <div className="h-4 rounded-full bg-white/10 overflow-hidden mt-2">
        <div
          className={`h-full ${color} transition-all duration-300`}
          style={{ width: `${(hp / max) * 100}%` }}
        />
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#090811] text-white p-5 md:p-10">
      <div className="max-w-4xl mx-auto">

        <header className="text-center mb-10">
          <p className="text-yellow-400 text-xs tracking-[0.5em]">
            TURN BASED RPG
          </p>
          <h1 className="text-4xl md:text-6xl font-black mt-4">
            MONSTER <span className="text-yellow-400">BATTLE</span>
          </h1>
        </header>

        {!battle && !result && (
          <>
            <section className="bg-white/5 border border-white/10 rounded-2xl p-6 mb-8">
              <label className="font-bold block mb-3">플레이어 닉네임</label>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="닉네임 입력"
                className="w-full bg-black/40 border border-white/10 rounded-xl p-4 outline-none focus:border-yellow-500"
              />
            </section>

            <h2 className="text-xl font-bold mb-5">몬스터 선택</h2>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {monsters.map((m, i) => (
                <button
                  key={m.name}
                  onClick={() => setSelected(i)}
                  className={`p-5 rounded-xl border text-left ${
                    selected === i
                      ? "border-yellow-400 bg-yellow-500/10"
                      : "border-white/10 bg-white/5"
                  }`}
                >
                  <div className="text-4xl mb-3">{m.emoji}</div>
                  <b>{m.name}</b>
                  <p className="text-xs text-gray-400 mt-2">HP {m.hp}</p>
                  <p className="text-xs text-yellow-400 mt-1">
                    보상 {m.reward}G
                  </p>
                </button>
              ))}
            </div>

            <button
              disabled={!nickname.trim() || selected === null}
              onClick={startBattle}
              className="w-full mt-8 py-5 rounded-xl bg-yellow-500 text-black font-black disabled:opacity-30"
            >
              전투 시작
            </button>

            <p className="text-center text-yellow-400 mt-6">
              보유 골드: {gold}G
            </p>
          </>
        )}

        {(battle || result) && monster && (
          <section className="bg-white/5 border border-white/10 rounded-2xl p-6 md:p-10">

            <div className="text-center mb-8">
              <p className="text-yellow-400 text-xs tracking-widest">
                TURN {turn + 1}
              </p>
              <div className="text-8xl my-6">{monster.emoji}</div>
              <h2 className="text-3xl font-black">{monster.name}</h2>
            </div>

            <div className="space-y-6">
              <div>
                <div className="flex justify-between text-sm">
                  <b>{nickname}</b>
                  <span className="text-green-400">{playerHp}/100 HP</span>
                </div>
                {bar(playerHp, 100, "bg-green-500")}
              </div>

              <div>
                <div className="flex justify-between text-sm">
                  <b>{monster.name}</b>
                  <span className="text-red-400">
                    {monsterHp}/{monster.hp} HP
                  </span>
                </div>
                {bar(monsterHp, monster.hp, "bg-red-500")}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-8">
              <button
                disabled={!battle}
                onClick={attack}
                className="py-5 rounded-xl bg-red-600 font-bold disabled:opacity-30"
              >
                ⚔️ 공격
              </button>

              <button
                disabled={!battle || cooldown > 0}
                onClick={specialAttack}
                className="py-5 rounded-xl bg-purple-600 font-bold disabled:opacity-30"
              >
                ✨ 필살기
                {cooldown > 0 && ` (${cooldown})`}
              </button>

              <button
                disabled={!battle || potions <= 0 || playerHp >= 100}
                onClick={heal}
                className="py-5 rounded-xl bg-green-700 font-bold disabled:opacity-30"
              >
                🧪 회복 ({potions})
              </button>
            </div>

            <div className="mt-8 p-5 rounded-xl bg-black/40">
              <h3 className="font-bold text-yellow-400 mb-4">전투 기록</h3>
              <div className="space-y-2 text-sm text-gray-300">
                {log.map((item, i) => (
                  <p key={i}>• {item}</p>
                ))}
              </div>
            </div>

            {result && (
              <div className="mt-8 text-center">
                <h2 className={`text-3xl font-black ${
                  result === "win" ? "text-yellow-400" : "text-red-400"
                }`}>
                  {result === "win" ? "VICTORY!" : "GAME OVER"}
                </h2>

                <p className="mt-3 text-gray-300">
                  {result === "win"
                    ? `${monster.reward}G 획득!`
                    : "다시 도전해 보세요."}
                </p>

                <button
                  onClick={resetGame}
                  className="mt-8 w-full py-5 rounded-xl bg-yellow-500 text-black font-black"
                >
                  몬스터 선택으로 돌아가기
                </button>
              </div>
            )}
          </section>
        )}

        <footer className="text-center text-gray-600 text-xs mt-12">
          MONSTER BATTLE ARENA
        </footer>
      </div>
    </main>
  );
}
