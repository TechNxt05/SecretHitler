import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { Scene } from "@/components/stage/Scene";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Rules" };

export default function RulesPage() {
  return (
    <>
      <Scene />
      <Navbar />
      <main className="relative z-10 px-3 py-8 sm:px-6 sm:py-12">
        <article className="paper mx-auto max-w-3xl rounded-sm px-5 py-8 sm:px-12 sm:py-12">
          <h1 className="font-display text-6xl uppercase leading-[0.9] sm:text-7xl">The rules</h1>
          <p className="mt-3 max-w-[55ch] text-lg">The game enforces all of this for you. If you would rather learn by doing, play a round against the computer.</p>
          <Link href="/tutorial" className="btn btn-ink mt-4">
            Practice first
          </Link>
<div className="mt-8 space-y-10">
            <section>
              <h2 className="font-display text-4xl uppercase leading-none">Roles and teams</h2>
              <p className="mt-2">
                Players are secretly divided into <span className="font-semibold text-liberal-deep">Liberals</span>{" "}
                and <span className="font-semibold text-fascist-deep">Fascists</span> (including one{" "}
                <span className="font-semibold text-fascist-deep">Hitler</span>).
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-ink/40">
                    <tr>
                      <th className="py-2 pr-4">Players</th>
                      <th className="py-2 pr-4">Liberals</th>
                      <th className="py-2 pr-4">Fascists</th>
                      <th className="py-2">Hitler</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/20 ">
                    <tr><td className="py-2">5</td><td>3</td><td>1</td><td>1 (knows Fascist)</td></tr>
                    <tr><td className="py-2">6</td><td>4</td><td>1</td><td>1 (knows Fascist)</td></tr>
                    <tr><td className="py-2">7</td><td>4</td><td>2</td><td>1 (does not know Fascists)</td></tr>
                    <tr><td className="py-2">8</td><td>5</td><td>2</td><td>1 (does not know Fascists)</td></tr>
                    <tr><td className="py-2">9</td><td>5</td><td>3</td><td>1 (does not know Fascists)</td></tr>
                    <tr><td className="py-2">10</td><td>6</td><td>3</td><td>1 (does not know Fascists)</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
  
            <section>
              <h2 className="font-display text-4xl uppercase leading-none">How to win</h2>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div className="bg-liberal-deep p-4 text-paper">
                  <h3 className="font-display text-3xl uppercase leading-none">Liberals win if</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>5 Liberal Policies are enacted, OR</li>
                    <li>Hitler is executed.</li>
                  </ul>
                </div>
                <div className="bg-fascist-deep p-4 text-paper">
                  <h3 className="font-display text-3xl uppercase leading-none">Fascists win if</h3>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    <li>6 Fascist Policies are enacted, OR</li>
                    <li>Hitler is elected Chancellor after 3+ Fascist Policies are on the board.</li>
                  </ul>
                </div>
              </div>
            </section>
  
            <section>
              <h2 className="font-display text-4xl uppercase leading-none">Elections and chaos</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5">
                <li>Each round, the President nominates an eligible living player as Chancellor.</li>
                <li>
                  <strong>Term Limits:</strong> The last elected Chancellor is ineligible. With 6+ living
                  players, the last elected President is also ineligible.
                </li>
                <li>
                  Everyone votes simultaneously (<strong>JA!</strong> or <strong>NEIN!</strong>). Strict
                  majority (&gt;50%) is required to pass; ties fail.
                </li>
                <li>
                  If 3 governments are rejected in a row, <strong>Chaos</strong> occurs: the top Policy is
                  enacted automatically (with no Presidential Power) and term limits reset.
                </li>
              </ul>
            </section>
  
            <section>
              <h2 className="font-display text-4xl uppercase leading-none">
                Passing policies, and the veto
              </h2>
              <p className="mt-2">
                The deck starts with <strong>6 Liberal</strong> and <strong>11 Fascist</strong> Policies.
                The President draws 3, secretly discards 1, and passes 2 to the Chancellor, who enacts 1.
                Once 5 Fascist Policies are enacted, the Chancellor may request a <strong>Veto</strong>; if
                the President agrees, both cards are discarded and the Election Tracker advances by 1.
              </p>
            </section>
  
            <section>
              <h2 className="font-display text-4xl uppercase leading-none">Presidential powers</h2>
              <p className="mt-2">
                Enacting a Fascist Policy can give the President a power, which must be used before the
                next election.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-ink/40">
                    <tr>
                      <th className="py-2 pr-4">Fascist Policy</th>
                      <th className="py-2 pr-4">5–6 players</th>
                      <th className="py-2 pr-4">7–8 players</th>
                      <th className="py-2">9–10 players</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/20 ">
                    <tr><td className="py-2">1st</td><td>None</td><td>None</td><td>Investigate</td></tr>
                    <tr><td className="py-2">2nd</td><td>None</td><td>Investigate</td><td>Investigate</td></tr>
                    <tr><td className="py-2">3rd</td><td>Policy Peek</td><td>Special Election</td><td>Special Election</td></tr>
                    <tr><td className="py-2">4th</td><td>Execution</td><td>Execution</td><td>Execution</td></tr>
                    <tr><td className="py-2">5th</td><td>Execution</td><td>Execution</td><td>Execution</td></tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}
