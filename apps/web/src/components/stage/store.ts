import type { PersonModel } from "@/lib/people";
import type { VoteChoice } from "@secret-hitler/shared-types";
import { useEffect, useSyncExternalStore } from "react";

export type Place = "chamber" | "square";
export type Mood = "evening" | "vote" | "session" | "power" | "liberalWin" | "fascistWin" | "night";

export interface CastMember {
  id: string;
  name: string;
  model: PersonModel;
  pose: "idle" | "talk" | "gone";
  /** Public office, shown on a nameplate. */
  office?: "President" | "Chancellor";
  status?: string;
  away?: boolean;
  /** "cast" is a face-down ballot; the choice is only known after the reveal. */
  ballot?: VoteChoice | "cast";
}

/** What lies on the table. Public information only. */
export interface TableState {
  playerCount: number;
  liberal: number;
  fascist: number;
  tracker: number;
  draw: number;
  discard: number;
}

export interface StageState {
  place: Place;
  mood: Mood;
  view: "vista" | "table";
  cast: CastMember[];
  table: TableState | null;
  /** Whose seat is nearest the camera. */
  selfId: string | null;
  selectable: string[];
  selectedId: string | null;
  onSelect: ((id: string) => void) | null;
  /** Changing this number puts the lights out for a moment. */
  blackout: number;
  /** Screen space covered by panels, in pixels. */
  inset: { top: number; right: number; bottom: number };
}

const initial: StageState = {
  place: "square",
  mood: "night",
  view: "vista",
  cast: [],
  table: null,
  selfId: null,
  selectable: [],
  selectedId: null,
  onSelect: null,
  blackout: 0,
  inset: { top: 0, right: 0, bottom: 0 },
};

let state = initial;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useStage(): StageState {
  return useSyncExternalStore(subscribe, () => state, () => initial);
}

/** Lets a page direct the shared stage. Pass a memoised patch. */
export function useDirectStage(patch: Partial<StageState>) {
  useEffect(() => {
    state = { ...initial, ...patch };
    listeners.forEach((l) => l());
  }, [patch]);
}
