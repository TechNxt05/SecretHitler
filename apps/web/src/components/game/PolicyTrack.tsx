import { Emblem } from "@/components/Emblem";
import type { Party, PublicGameState } from "@secret-hitler/shared-types";

function Pips({ party, count, of }: { party: Party; count: number; of: number }) {
  const liberal = party === "LIBERAL";
  return (
    <span className="flex items-center gap-1.5" role="img" aria-label={`${count} of ${of} ${liberal ? "Liberal" : "Fascist"} policies`}>
      <Emblem party={party} className={`h-5 w-5 ${liberal ? "text-liberal" : "text-fascist"}`} />
      <span className="flex gap-[3px]">
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={`h-4 w-2.5 rounded-[1px] border sm:w-3 ${liberal ? "border-liberal" : "border-fascist"} ${i < count ? (liberal ? "bg-liberal" : "bg-fascist") : "opacity-45"}`} />
        ))}
      </span>
    </span>
  );
}

/** The score at a glance, for screens where the table is small. */
export function PolicyTrack({ pub }: { pub: PublicGameState }) {
  return (
    <div className="panel-surface flex items-center justify-center gap-3 px-3 py-1.5 sm:gap-5">
      <Pips party="LIBERAL" count={pub.liberalPolicies} of={5} />
      <Pips party="FASCIST" count={pub.fascistPolicies} of={6} />
      <span className="whitespace-nowrap text-[15px]" title="Governments rejected in a row. The third passes the top policy automatically.">
        <span className="max-sm:sr-only">Rejected </span>
        <strong className={pub.electionTracker === 2 ? "text-fascist" : ""}>{pub.electionTracker}/3</strong>
      </span>
    </div>
  );
}
