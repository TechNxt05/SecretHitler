import { DOVE, SERPENT, SERPENT_HEAD, SERPENT_TONGUE } from "@/lib/emblems";
import type { Party } from "@secret-hitler/shared-types";

export function Emblem({ party, className }: { party: Party; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" fill="currentColor">
      {party === "LIBERAL" ? (
        <path d={DOVE} />
      ) : (
        <>
          <path d={SERPENT} fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" />
          <path d={SERPENT_HEAD} />
          <path d={SERPENT_TONGUE} fill="none" stroke="currentColor" strokeWidth="2.5" />
        </>
      )}
    </svg>
  );
}

export const partyName = (p: Party) => (p === "LIBERAL" ? "Liberal" : "Fascist");

/** A policy as printed: solid party colour, cream emblem. */
export function PolicyCard({ policy, className = "" }: { policy: Party; className?: string }) {
  return (
    <span className={`flex aspect-[5/7] flex-col items-center justify-center gap-[6%] rounded-sm p-[5%] text-paper shadow-lg ${policy === "LIBERAL" ? "bg-liberal-deep" : "bg-fascist-deep"} ${className}`}>
      <span className="flex h-full w-full flex-col items-center justify-center gap-1 border border-paper/70">
        <Emblem party={policy} className="w-1/2" />
        <span className="font-display text-2xl uppercase leading-none tracking-wide">{partyName(policy)}</span>
      </span>
    </span>
  );
}
