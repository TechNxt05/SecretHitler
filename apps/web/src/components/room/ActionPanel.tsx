"use client";

import { Emblem, PolicyCard, partyName } from "@/components/Emblem";
import { ROLE } from "@/components/game/RoleReveal";
import { HelpPopover } from "@/components/HelpPopover";
import { personFor } from "@/lib/people";
import { choiceFor, nameOf } from "@/lib/targets";
import type { GameAction, PrivatePlayerState, PublicGameState } from "@secret-hitler/shared-types";
import type { ReactNode } from "react";

const WIN_REASON = {
  LIBERAL_POLICIES: "Five Liberal policies are law.",
  FASCIST_POLICIES: "Six Fascist policies are law.",
  HITLER_ELECTED_CHANCELLOR: "Hitler was elected Chancellor.",
  HITLER_EXECUTED: "Hitler was executed.",
};

function Panel({ title, help, children }: { title: string; help?: ReactNode; children?: ReactNode }) {
  return (
    <section className="panel-surface px-4 py-3.5 sm:px-5" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-3xl uppercase leading-none">{title}</h2>
        {help}
      </div>
      {children}
    </section>
  );
}

const TASKS = {
  ELECTION_NOMINATION: ["Choose your Chancellor", "Pick someone at the table or from this list. Then everyone votes."],
  INVESTIGATE_LOYALTY: ["Investigate a player", "Only you will see which party they belong to. You may lie about it."],
  SPECIAL_ELECTION: ["Call a special election", "Choose the next President. The normal order carries on afterwards."],
  EXECUTION: ["Execute a player", "If it is Hitler, the Liberals win at once."],
} as const;

export function ActionPanel({
  pub,
  priv,
  now,
  targetId,
  onTarget,
  onAction,
}: {
  pub: PublicGameState;
  priv: PrivatePlayerState;
  /** Current server time in ms. */
  now: number;
  /** The player picked in the scene or in the list, before confirming. */
  targetId: string | null;
  onTarget: (id: string | null) => void;
  onAction: (action: GameAction) => void;
}) {
  const me = pub.players.find((p) => p.id === priv.playerId);
  const isPresident = pub.currentPresidentId === priv.playerId;
  const isChancellor = pub.chancellorCandidateId === priv.playerId;
  const president = nameOf(pub, pub.currentPresidentId, "The President");
  const chancellor = nameOf(pub, pub.chancellorCandidateId, "The Chancellor");

  const choice = choiceFor(pub, priv);
  if (choice) {
    const task = TASKS[(pub.phase === "ELECTION_NOMINATION" ? pub.phase : pub.activePower) as keyof typeof TASKS];
    const target = choice.ids.includes(targetId ?? "") ? pub.players.find((p) => p.id === targetId) : undefined;
    return (
      <Panel
        title={task[0]}
        help={pub.phase === "ELECTION_NOMINATION" && <HelpPopover title="Who can be Chancellor" body="Not the last elected Chancellor. With six or more players alive, not the last elected President either." />}
      >
        <p className="mt-1 leading-snug text-ivory/85">{task[1]}</p>
        <div className="mt-3 grid max-h-44 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {pub.players
            .filter((p) => choice.ids.includes(p.id))
            .map((p) => (
              <button key={p.id} type="button" className="choice min-w-0" aria-pressed={p.id === targetId} onClick={() => onTarget(p.id === targetId ? null : p.id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/art/person-${personFor(p.seatIndex)}.webp`} alt="" className="h-9 w-9 shrink-0 rounded-full bg-slatePanel object-cover" />
                <span className="truncate">{p.nickname}</span>
              </button>
            ))}
        </div>
        <button
          type="button"
          disabled={!target}
          onClick={() => {
            if (!target) return;
            onAction(choice.action(target.id));
            onTarget(null);
          }}
          className={`btn mt-3 w-full ${choice.danger ? "btn-red" : "btn-gold"}`}
        >
          {target ? `${choice.verb} ${target.nickname}` : "Pick a player"}
        </button>
      </Panel>
    );
  }

  switch (pub.phase) {
    case "ELECTION_NOMINATION":
      return (
        <Panel title={`${president} is President`}>
          <p className="mt-1 leading-snug text-ivory/85">They are choosing a Chancellor. Say what you think of it.</p>
        </Panel>
      );

    case "ELECTION_VOTING": {
      const left = pub.discussionEndsAt === null ? null : Math.ceil((pub.discussionEndsAt - now) / 1000);
      const waiting = pub.players.filter((p) => p.alive && !p.hasVoted).length;
      return (
        <Panel title="Vote on this government">
          <p className="mt-1 leading-snug text-ivory/85">
            <strong className="text-ivory">{president}</strong> as President, <strong className="text-ivory">{chancellor}</strong> as Chancellor.
            {pub.fascistPolicies >= 3 && " If the Chancellor is Hitler, the Fascists win now."}
          </p>
          {left !== null && (
            <p className="mt-1 font-semibold text-gold" role="timer" aria-live="off">
              {left > 0 ? `${Math.min(pub.settings.discussionTimerSeconds, left)} seconds to talk` : "Time is up. Please vote."}
            </p>
          )}
          {!me?.alive ? (
            <p className="mt-2 text-ivory/85">You were executed, so you have no vote.</p>
          ) : me.hasVoted ? (
            <p className="mt-2 font-semibold">Your ballot is in. Waiting for {waiting} more.</p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => onAction({ type: "SUBMIT_VOTE", vote: "JA" })} className="btn paper flex-col gap-0 py-3 shadow-none">
                <span className="font-display text-5xl leading-none">JA!</span>
                <span className="text-base font-medium">Vote yes</span>
              </button>
              <button type="button" onClick={() => onAction({ type: "SUBMIT_VOTE", vote: "NEIN" })} className="btn flex-col gap-0 border-2 border-paper/70 bg-[#2a1c16] py-3 text-paper">
                <span className="font-display text-5xl leading-none">NEIN!</span>
                <span className="text-base font-medium">Vote no</span>
              </button>
            </div>
          )}
        </Panel>
      );
    }

    case "LEGISLATIVE_PRESIDENT":
      if (!isPresident || !priv.drawnPolicies)
        return (
          <Panel title="Behind closed doors">
            <p className="mt-1 leading-snug text-ivory/85">{president} has drawn three policies and is throwing one away. {isChancellor ? "You" : chancellor} will get the other two.</p>
          </Panel>
        );
      return (
        <Panel title="Throw one policy away">
          <p className="mt-1 leading-snug text-ivory/85">Only you can see these. {chancellor} gets the two you keep.</p>
          <div className="mx-auto mt-3 grid max-w-sm grid-cols-3 gap-3">
            {priv.drawnPolicies.map((policy, i) => (
              <button key={i} type="button" aria-label={`Discard this ${partyName(policy)} policy`} onClick={() => onAction({ type: "PRESIDENT_DISCARD_POLICY", discardIndex: i })} className="group rounded-sm text-center">
                <PolicyCard policy={policy} className="transition-transform duration-200 group-hover:-translate-y-1.5" />
                <span className="mt-1.5 block font-semibold group-hover:text-gold">Discard</span>
              </button>
            ))}
          </div>
        </Panel>
      );

    case "LEGISLATIVE_CHANCELLOR":
      if (!isChancellor || !priv.chancellorPolicies)
        return (
          <Panel title="Behind closed doors">
            <p className="mt-1 leading-snug text-ivory/85">{chancellor} is choosing which of two policies becomes law.</p>
          </Panel>
        );
      return (
        <Panel title="Make one policy law" help={pub.vetoUnlocked && <HelpPopover title="Veto" body="You may ask to throw both policies away. If the President agrees, it counts as one more rejected government." />}>
          <p className="mt-1 leading-snug text-ivory/85">{pub.vetoRejected ? "The President refused your veto, so you must choose." : "Only you and the President know what was here."}</p>
          <div className="mx-auto mt-3 grid max-w-[16rem] grid-cols-2 gap-3">
            {priv.chancellorPolicies.map((policy, i) => (
              <button key={i} type="button" aria-label={`Enact this ${partyName(policy)} policy`} onClick={() => onAction({ type: "CHANCELLOR_ENACT_POLICY", enactIndex: i })} className="group rounded-sm text-center">
                <PolicyCard policy={policy} className="transition-transform duration-200 group-hover:-translate-y-1.5" />
                <span className="mt-1.5 block font-semibold group-hover:text-gold">Enact</span>
              </button>
            ))}
          </div>
          {pub.vetoUnlocked && !pub.vetoRejected && (
            <button type="button" onClick={() => onAction({ type: "CHANCELLOR_REQUEST_VETO" })} className="btn btn-line mt-3 w-full">
              Ask for a veto
            </button>
          )}
        </Panel>
      );

    case "LEGISLATIVE_VETO_VOTE":
      if (!isPresident)
        return (
          <Panel title="Veto requested">
            <p className="mt-1 leading-snug text-ivory/85">{chancellor} wants to throw both policies away. {president} decides.</p>
          </Panel>
        );
      return (
        <Panel title="Allow the veto?">
          <p className="mt-1 leading-snug text-ivory/85">{chancellor} wants to throw both policies away. That counts as one more rejected government.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" onClick={() => onAction({ type: "PRESIDENT_RESPOND_VETO", accept: true })} className="btn btn-gold">
              Allow it
            </button>
            <button type="button" onClick={() => onAction({ type: "PRESIDENT_RESPOND_VETO", accept: false })} className="btn btn-line">
              Refuse
            </button>
          </div>
        </Panel>
      );

    case "PRESIDENTIAL_POWER": {
      if (isPresident && pub.activePower === "POLICY_PEEK" && priv.peekedPolicies)
        return (
          <Panel title="The next three policies">
            <p className="mt-1 leading-snug text-ivory/85">Only you can see them. The left one is drawn first.</p>
            <div className="mx-auto mt-3 grid max-w-xs grid-cols-3 gap-3">
              {priv.peekedPolicies.map((policy, i) => (
                <PolicyCard key={i} policy={policy} />
              ))}
            </div>
            <button type="button" onClick={() => onAction({ type: "ACKNOWLEDGE_POLICY_PEEK" })} className="btn btn-gold mt-3 w-full">
              Put them back
            </button>
          </Panel>
        );
      if (isPresident && priv.investigationResult) {
        const { party, targetNickname } = priv.investigationResult;
        return (
          <Panel title={`${targetNickname} is ${partyName(party)}`}>
            <div className="mt-3 flex items-center gap-4">
              <Emblem party={party} className={`h-16 w-16 shrink-0 ${party === "LIBERAL" ? "text-liberal" : "text-fascist"}`} />
              <p className="leading-snug text-ivory/85">Only you know this. {party === "FASCIST" && "Hitler also shows as Fascist. "}Tell the table the truth, or do not.</p>
            </div>
            <button type="button" onClick={() => onAction({ type: "ACKNOWLEDGE_INVESTIGATION" })} className="btn btn-gold mt-3 w-full">
              Close the file
            </button>
          </Panel>
        );
      }
      const doing = {
        NONE: "using a presidential power",
        POLICY_PEEK: "looking at the next three policies",
        INVESTIGATE_LOYALTY: "investigating someone's party",
        SPECIAL_ELECTION: "choosing the next President",
        EXECUTION: "deciding whom to execute",
      }[pub.activePower];
      return (
        <Panel title="Presidential power">
          <p className="mt-1 leading-snug text-ivory/85">
            {president} is {doing}.
          </p>
        </Panel>
      );
    }

    case "GAME_OVER": {
      const liberal = pub.winner === "LIBERAL";
      return (
        <section className="paper rounded-sm px-5 py-5" aria-live="polite">
          <div className="flex items-center gap-4">
            <Emblem party={liberal ? "LIBERAL" : "FASCIST"} className={`h-16 w-16 shrink-0 ${liberal ? "text-liberal-deep" : "text-fascist-deep"}`} />
            <div>
              <h2 className={`font-display text-5xl uppercase leading-none ${liberal ? "text-liberal-deep" : "text-fascist-deep"}`}>{liberal ? "The Liberals win" : "The Fascists win"}</h2>
              <p className="mt-1">{pub.winReason && WIN_REASON[pub.winReason]}</p>
            </div>
          </div>
          <ul className="mt-4 grid max-h-[34vh] grid-cols-2 gap-x-4 gap-y-2 overflow-y-auto sm:grid-cols-3">
            {pub.players.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/art/person-${personFor(p.seatIndex)}.webp`} alt="" className="h-11 w-11 shrink-0 rounded-full bg-[#4b3a29] object-cover" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate font-semibold">{p.nickname}</span>
                  <span className={p.revealedParty === "LIBERAL" ? "text-liberal-deep" : "text-fascist-deep"}>{p.revealedRole && ROLE[p.revealedRole].name}</span>
                </span>
              </li>
            ))}
          </ul>
          {me?.isHost ? (
            <button type="button" onClick={() => onAction({ type: "PLAY_AGAIN" })} className="btn btn-ink mt-4 w-full">
              Play again
            </button>
          ) : (
            <p className="mt-4">The host can start another game.</p>
          )}
        </section>
      );
    }
    default:
      return null;
  }
}
