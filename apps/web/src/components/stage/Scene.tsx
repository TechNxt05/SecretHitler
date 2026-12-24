"use client";

import { useDirectStage } from "./store";

const CHAMBER = { place: "chamber", view: "vista", mood: "evening" } as const;

/** The empty chamber behind pages that are mostly text. */
export function Scene() {
  useDirectStage(CHAMBER);
  return null;
}
