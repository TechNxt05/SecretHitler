import { personFor } from "@/lib/people";
import type { PublicGameState } from "@secret-hitler/shared-types";

/** Everyone in seat order, with what the whole table may know. */
export function PlayerTable({ state, myPlayerId }: { state: PublicGameState; myPlayerId: string }) {
  const alive = state.players.filter((p) => p.alive).length;
  return (
    <ul className="divide-y divide-ivory/10">
      {state.players.map((p) => {
        const limited = p.id === state.lastChancellorId || (alive >= 6 && p.id === state.lastPresidentId);
        const vote = state.phase === "ELECTION_VOTING" ? undefined : state.lastElectionResult?.votes[p.id];
        const notes = [
          !p.alive && "Executed",
          !p.connected && p.alive && "Away",
          state.phase === "ELECTION_VOTING" && p.alive && (p.hasVoted ? "Voted" : "Still to vote"),
          vote && `Last vote ${vote === "JA" ? "Ja" : "Nein"}`,
          state.investigatedPlayerIds.includes(p.id) && "Investigated",
          p.alive && limited && state.phase === "ELECTION_NOMINATION" && "Cannot be Chancellor",
        ].filter(Boolean);
        const office = p.id === state.currentPresidentId ? "President" : p.id === state.chancellorCandidateId ? "Chancellor" : null;
        return (
          <li key={p.id} className={`flex items-center gap-3 px-4 py-2 ${p.alive ? "" : "opacity-55"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/art/person-${personFor(p.seatIndex)}.webp`} alt="" className={`h-11 w-11 shrink-0 rounded-full bg-slatePanel object-cover ${p.alive ? "" : "grayscale"}`} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="flex items-baseline gap-2">
                <span className={`truncate font-semibold ${p.alive ? "" : "line-through"}`}>{p.nickname}</span>
                {p.id === myPlayerId && <span className="text-[15px] text-ivory/70">you</span>}
              </span>
              {notes.length > 0 && <span className="block text-[15px] text-ivory/75">{notes.join(", ")}</span>}
            </span>
            {office && <span className="rounded-sm bg-gold px-1.5 font-semibold leading-snug text-[#1b1107] text-[15px]">{office}</span>}
          </li>
        );
      })}
    </ul>
  );
}
