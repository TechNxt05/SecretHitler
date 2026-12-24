"use client";

import type { RolePicture } from "@/components/stage/Portrait";
import { useDirectStage, type CastMember, type Mood, type Place, type StageState } from "@/components/stage/store";
import { personFor, type PersonModel } from "@/lib/people";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

const StageCanvas = dynamic(() => import("@/components/stage/StageCanvas"), { ssr: false });
const Portrait = dynamic(() => import("@/components/stage/Portrait").then((m) => m.Portrait), { ssr: false });
const NAMES = ["Amelia", "Rudi", "Clara", "Marcus", "Elena", "Jonas", "Frieda", "Paul", "Lotte", "Hugo"];

/** Query: place, mood, view, n, lib, fas, vote, labels, quality; or role / person. */
export function Studio() {
  const [query, setQuery] = useState<URLSearchParams | null>(null);
  useEffect(() => setQuery(new URLSearchParams(window.location.search)), []);
  const patch = useMemo<Partial<StageState>>(() => {
    const get = (k: string, d: string) => query?.get(k) ?? d;
    const n = Number(get("n", "7"));
    const cast: CastMember[] = Array.from({ length: n }, (_, i) => ({
      id: `p${i}`,
      name: NAMES[i]!,
      model: personFor(i),
      pose: i % 3 === 1 ? "talk" : "idle",
      office: query?.get("office") === "0" ? undefined : i === 2 ? "President" : i === 5 ? "Chancellor" : undefined,
      ballot: query?.get("vote") ? (query.get("vote") === "cast" ? "cast" : i % 3 ? "JA" : "NEIN") : undefined,
    }));
    return {
      place: get("place", "chamber") as Place,
      mood: get("mood", "evening") as Mood,
      view: get("view", "table") as StageState["view"],
      cast,
      table: { playerCount: n, liberal: Number(get("lib", "2")), fascist: Number(get("fas", "3")), tracker: 1, draw: 9, discard: 3 },
      selfId: "p0",
      selectable: query?.get("select") ? cast.slice(1).map((c) => c.id) : [],
    };
  }, [query]);
  useDirectStage(patch);
  if (!query) return null;
  const role = query.get("role") as RolePicture | null;
  const person = query.get("person") as PersonModel | null;
  return (
    <div className="fixed inset-0 z-50">
      {role || person ? (
        <Portrait role={role ?? undefined} person={person ?? undefined} />
      ) : (
        <StageCanvas quality={query.get("quality") === "light" ? "light" : "full"} labels={query.get("labels") !== "0"} still={query.get("still") !== "0"} />
      )}
    </div>
  );
}
