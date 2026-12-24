"use client";

import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { useDirectStage } from "@/components/stage/store";
import { apiCreateRoom, apiJoinRoom, normalizeRoomCode, saveSession } from "@/lib/realtimeClient";
import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const SQUARE = { place: "square", view: "vista", mood: "night" } as const;

const ROUND = [
  { art: "round-evening", name: "Nominate", text: "The presidency moves around the table. Each President picks a Chancellor." },
  { art: "round-vote", name: "Vote", text: "Everyone votes Ja or Nein in secret, and all the ballots turn over together." },
  { art: "round-session", name: "Pass a law", text: "The President draws three policies and hands over two. The Chancellor enacts one. Either may lie about it." },
  { art: "round-power", name: "Take power", text: "Fascist policies let the President investigate, peek, call an election or have someone shot." },
];

const ROLES = [
  { art: "role-liberal", name: "Liberal", text: "You are the majority, and you know nobody. Pass five Liberal policies or find Hitler." },
  { art: "role-fascist", name: "Fascist", text: "You know who Hitler is. Sow doubt, pass six Fascist policies and keep him safe." },
  { art: "role-hitler", name: "Hitler", text: "Look trustworthy. Get elected Chancellor after three Fascist policies and it is over." },
];

export default function LandingPage() {
  useDirectStage(SQUARE);
  const router = useRouter();
  const [mode, setMode] = useState<"none" | "create" | "join">("none");
  const [nickname, setNickname] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [timerSeconds, setTimerSeconds] = useState<0 | 30 | 60 | 90>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!nickname.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiCreateRoom(nickname.trim(), {
        maxPlayers,
        discussionTimerSeconds: timerSeconds,
      });
      saveSession(res.publicState.roomCode, {
        playerId: res.playerId,
        sessionToken: res.sessionToken,
        nickname: nickname.trim(),
      });
      router.push(`/room/${res.publicState.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room.");
    } finally {
      setLoading(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!nickname.trim() || !roomCode.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const normalized = normalizeRoomCode(roomCode);
      const res = await apiJoinRoom(normalized, nickname.trim());
      saveSession(res.publicState.roomCode, {
        playerId: res.playerId,
        sessionToken: res.sessionToken,
        nickname: nickname.trim(),
      });
      router.push(`/room/${res.publicState.roomCode}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setLoading(false);
    }
  }

  const open = (next: "create" | "join") => {
    setError(null);
    setMode(next);
  };

  return (
    <>
      <Navbar />
      <main className="relative z-10">
        <section className="flex min-h-[calc(100dvh-4rem)] flex-col justify-end bg-[radial-gradient(58rem_36rem_at_0%_85%,rgb(15_11_8/0.9),transparent_72%),linear-gradient(to_top,#0f0b08,transparent_40%)] px-5 pb-10 sm:px-10 sm:pb-14">
          {mode === "none" ? (
            <div className="rise max-w-2xl">
              <h1 className="font-display text-[clamp(4rem,11vw,8rem)] uppercase leading-[0.86]">Trust nobody in this room</h1>
              <p className="mt-4 max-w-[44ch] text-xl leading-snug">A game of secret roles for 5 to 10 friends. Most of you want to save the republic. The rest are lying.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" onClick={() => open("create")} className="btn btn-gold px-7 text-lg">
                  Create a room
                </button>
                <button type="button" onClick={() => open("join")} className="btn btn-line px-7 text-lg">
                  Join with a code
                </button>
                <Link href="/tutorial" className="btn btn-line px-7 text-lg">
                  Practice first
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={mode === "create" ? handleCreate : handleJoin} className="panel-surface rise w-full max-w-md p-5 sm:p-6">
              <div className="flex items-start justify-between">
                <h1 className="font-display text-5xl uppercase leading-none">{mode === "create" ? "Create a room" : "Join a room"}</h1>
                <button type="button" onClick={() => setMode("none")} aria-label="Close form" className="-mr-2 -mt-2 grid h-11 w-11 place-items-center hover:text-gold">
                  <X className="h-6 w-6" />
                </button>
              </div>
              <p className="mt-2 leading-snug text-ivory/85">{mode === "create" ? "No account needed. You will get a link to send your friends." : "The host can read you the code or send you a link."}</p>
              {error && (
                <p role="alert" className="mt-4 border-l-4 border-fascist bg-fascist-deep/40 px-3 py-2">
                  {error}
                </p>
              )}
              <div className="mt-5 space-y-4">
                {mode === "join" && (
                  <label className="block">
                    <span className="label">Room code</span>
                    <input required autoFocus value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} placeholder="SH-8K29Q" autoComplete="off" className="field uppercase tracking-widest" />
                  </label>
                )}
                <label className="block">
                  <span className="label">Your name at the table</span>
                  <input required autoFocus={mode === "create"} maxLength={24} value={nickname} onChange={(e) => setNickname(e.target.value)} autoComplete="nickname" className="field" />
                </label>
                {mode === "create" && (
                  <div className="grid grid-cols-2 gap-3">
                    <label>
                      <span className="label">Seats</span>
                      <select value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))} className="field">
                        {[5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} players
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span className="label">Time to talk</span>
                      <select value={timerSeconds} onChange={(e) => setTimerSeconds(Number(e.target.value) as 0 | 30 | 60 | 90)} className="field">
                        <option value={0}>No limit</option>
                        <option value={30}>30 seconds</option>
                        <option value={60}>60 seconds</option>
                        <option value={90}>90 seconds</option>
                      </select>
                    </label>
                  </div>
                )}
                <button type="submit" disabled={loading} className="btn btn-gold w-full text-lg">
                  {loading ? "Opening the doors" : mode === "create" ? "Create the room" : "Take a seat"}
                </button>
              </div>
            </form>
          )}
        </section>

        <div className="bg-midnight px-5 pb-24 pt-14 sm:px-10">
          <div className="mx-auto max-w-6xl space-y-24">
            <section>
              <h2 className="max-w-2xl font-display text-5xl uppercase leading-[0.95] sm:text-6xl">One round, four chances to be betrayed</h2>
              <ol className="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
                {ROUND.map((r) => (
                  <li key={r.name}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/art/${r.art}.webp`} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-sm object-cover" />
                    <h3 className="mt-3 font-display text-3xl uppercase leading-none">{r.name}</h3>
                    <p className="mt-1.5 leading-snug text-ivory/80">{r.text}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className="grid items-center gap-8 lg:grid-cols-[1.35fr_1fr]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/art/table.webp" alt="Eight players around the cabinet table, with the policy boards in the middle" loading="lazy" className="w-full rounded-sm" />
              <div>
                <h2 className="font-display text-5xl uppercase leading-[0.95]">Everyone gets a chair</h2>
                <p className="mt-3 text-lg text-ivory/80">Play on a phone or a laptop, in one room or on a call. The game deals the roles, counts the votes and keeps the rules, so nobody has to sit out and run it.</p>
              </div>
            </section>

            <section>
              <h2 className="font-display text-5xl uppercase leading-[0.95] sm:text-6xl">Who are you tonight?</h2>
              <ul className="mt-8 grid gap-5 sm:grid-cols-3">
                {ROLES.map((r) => (
                  <li key={r.name}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/art/${r.art}.webp`} alt="" loading="lazy" className={`aspect-[4/5] w-full rounded-sm object-cover object-top ${r.name === "Liberal" ? "bg-liberal-deep" : "bg-[#38100c]"}`} />
                    <h3 className="mt-3 font-display text-4xl uppercase leading-none">{r.name}</h3>
                    <p className="mt-1.5 leading-snug text-ivory/80">{r.text}</p>
                  </li>
                ))}
              </ul>
              <Link href="/rules" className="btn btn-line mt-8">
                Read the full rules
              </Link>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
