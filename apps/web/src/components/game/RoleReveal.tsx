"use client";

import type { PrivatePlayerState, Role } from "@secret-hitler/shared-types";
import { useState } from "react";

export const ROLE = {
  LIBERAL: { name: "Liberal", picture: "/art/role-liberal.webp" },
  FASCIST: { name: "Fascist", picture: "/art/role-fascist.webp" },
  HITLER: { name: "Hitler", picture: "/art/role-hitler.webp" },
} satisfies Record<Role, { name: string; picture: string }>;

function goal(role: Role, playerCount: number) {
  if (role === "LIBERAL") return "Pass five Liberal policies, or find Hitler and have him executed. You do not know who anyone is.";
  if (role === "FASCIST") return "Pass six Fascist policies, or get Hitler elected Chancellor once three are on the board. Keep him hidden.";
  return playerCount <= 6
    ? "Stay hidden. You win if you become Chancellor once three Fascist policies are on the board, or if six pass."
    : "Stay hidden. The Fascists know you, but you do not know them. Become Chancellor once three Fascist policies are on the board.";
}

export function RoleCard({ priv, playerCount }: { priv: PrivatePlayerState; playerCount: number }) {
  if (!priv.role) return null;
  const role = ROLE[priv.role];
  const liberal = priv.party === "LIBERAL";
  return (
    <div className="paper flex h-full flex-col overflow-hidden rounded-sm">
      <div className={`relative h-[47%] shrink-0 ${liberal ? "bg-liberal-deep" : "bg-[#38100c]"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={role.picture} alt="" className="h-full w-full object-cover object-top" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4">
        <h2 className={`font-display text-5xl uppercase leading-none ${liberal ? "text-liberal-deep" : "text-fascist-deep"}`}>{role.name}</h2>
        <p className="mt-2 leading-snug">{goal(priv.role, playerCount)}</p>
        {priv.knownTeammates.length > 0 && (
          <p className="mt-2 leading-snug">
            <strong>With you:</strong> {priv.knownTeammates.map((t) => `${t.nickname} (${ROLE[t.role].name})`).join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}

/** A sealed envelope that turns over to show the role. */
export function RoleReveal({ priv, playerCount, onAcknowledge }: { priv: PrivatePlayerState; playerCount: number; onAcknowledge: () => void }) {
  const [open, setOpen] = useState(false);
  const shown = open || priv.identityAcknowledged;
  return (
    <div className="touch w-[min(21rem,calc(100vw-2rem))]">
      <div className="flip" data-open={shown}>
        <div className="flip-inner h-[min(30rem,calc(100dvh-15rem))]">
          <button type="button" onClick={() => setOpen(true)} disabled={shown} className="flip-face paper grid h-full w-full place-items-center rounded-sm" aria-hidden={shown} tabIndex={shown ? -1 : 0}>
            <span className="absolute inset-x-0 top-0 h-1/2 bg-[#cdb98c] shadow-md" style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }} />
            <span className="relative mt-1 grid h-24 w-24 place-items-center rounded-full bg-fascist-deep font-display text-4xl text-[#ffd9c9] shadow-xl ring-4 ring-[#a93a2b]/60">SH</span>
            <span className="absolute bottom-8 text-center">
              <span className="block font-display text-4xl uppercase">For your eyes only</span>
              <span className="text-lg">Break the seal to see your role</span>
            </span>
          </button>
          <div className="flip-face flip-back" aria-hidden={!shown}>
            {shown && <RoleCard priv={priv} playerCount={playerCount} />}
          </div>
        </div>
      </div>
      <div className="mt-3 min-h-12" aria-live="polite">
        {priv.identityAcknowledged ? (
          <p className="panel-surface px-4 py-3 text-center">Waiting for everyone to read theirs</p>
        ) : (
          shown && (
            <button type="button" onClick={onAcknowledge} className="btn btn-gold w-full">
              I know my role
            </button>
          )
        )}
      </div>
    </div>
  );
}
