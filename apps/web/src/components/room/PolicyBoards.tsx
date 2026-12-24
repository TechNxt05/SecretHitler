import { Emblem } from "@/components/Emblem";
import { slotPower } from "@/lib/powers";
import type { Party, PublicGameState } from "@secret-hitler/shared-types";

function Track({ party, count, labels }: { party: Party; count: number; labels: string[] }) {
  const liberal = party === "LIBERAL";
  return (
    <div>
      <h3 className={`font-display text-2xl uppercase leading-none ${liberal ? "text-liberal" : "text-fascist"}`}>
        {liberal ? "Liberal" : "Fascist"} policies: {count}
      </h3>
      <ol className="mt-2 space-y-1">
        {labels.map((label, i) => (
          <li key={i} className={`flex min-h-9 items-center gap-3 rounded-sm px-2.5 ${i < count ? (liberal ? "bg-liberal-deep" : "bg-fascist-deep") : "bg-ivory/5 text-ivory/75"}`}>
            <span className="w-3 tabular-nums">{i + 1}</span>
            {i < count && <Emblem party={party} className="h-5 w-5" />}
            <span>{label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function PolicyBoards({ state }: { state: PublicGameState }) {
  return (
    <div className="space-y-5 p-4">
      <Track party="LIBERAL" count={state.liberalPolicies} labels={["", "", "", "", "Liberals win"]} />
      <Track party="FASCIST" count={state.fascistPolicies} labels={[1, 2, 3, 4, 5, 6].map((n) => (n === 6 ? "Fascists win" : slotPower(state.players.length, n) || "No power"))} />
      <p className="leading-snug text-ivory/85">
        {state.electionTracker} of 3 governments rejected in a row. After the third, the top policy becomes law by itself.
      </p>
      <p className="text-ivory/85">
        {state.drawPileCount} policies to draw, {state.discardPileCount} discarded.
      </p>
    </div>
  );
}
