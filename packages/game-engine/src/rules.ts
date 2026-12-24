import type { Party, Policy, PresidentialPower, Role } from "@secret-hitler/shared-types";

export const LIBERAL_POLICY_COUNT = 6;
export const FASCIST_POLICY_COUNT = 11;
export const LIBERAL_WIN_POLICIES = 5;
export const FASCIST_WIN_POLICIES = 6;

/**
 * Role distribution by total player count (5-10).
 * Hitlers are always counted separately from ordinary Fascists.
 */
export const ROLE_DISTRIBUTION: Record<number, { liberals: number; fascists: number }> = {
  5: { liberals: 3, fascists: 1 },
  6: { liberals: 4, fascists: 1 },
  7: { liberals: 4, fascists: 2 },
  8: { liberals: 5, fascists: 2 },
  9: { liberals: 5, fascists: 3 },
  10: { liberals: 6, fascists: 3 },
};

/**
 * Presidential power unlocked when the Nth Fascist policy (1-indexed: 1..5) is enacted.
 * The 6th Fascist policy triggers an immediate Fascist victory instead of a power.
 */
export function getPresidentialPower(playerCount: number, fascistPoliciesEnacted: number): PresidentialPower {
  if (fascistPoliciesEnacted < 1 || fascistPoliciesEnacted >= FASCIST_WIN_POLICIES) {
    return "NONE";
  }

  // 5-6 players: [None, None, Policy Peek, Execution, Execution]
  if (playerCount <= 6) {
    const board56: PresidentialPower[] = ["NONE", "NONE", "POLICY_PEEK", "EXECUTION", "EXECUTION"];
    return board56[fascistPoliciesEnacted - 1] ?? "NONE";
  }

  // 7-8 players: [None, Investigate, Special Election, Execution, Execution]
  if (playerCount <= 8) {
    const board78: PresidentialPower[] = [
      "NONE",
      "INVESTIGATE_LOYALTY",
      "SPECIAL_ELECTION",
      "EXECUTION",
      "EXECUTION",
    ];
    return board78[fascistPoliciesEnacted - 1] ?? "NONE";
  }

  // 9-10 players: [Investigate, Investigate, Special Election, Execution, Execution]
  const board910: PresidentialPower[] = [
    "INVESTIGATE_LOYALTY",
    "INVESTIGATE_LOYALTY",
    "SPECIAL_ELECTION",
    "EXECUTION",
    "EXECUTION",
  ];
  return board910[fascistPoliciesEnacted - 1] ?? "NONE";
}

export function roleToParty(role: Role): Party {
  return role === "LIBERAL" ? "LIBERAL" : "FASCIST";
}

export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function createShuffledPolicyDeck(rng: () => number = Math.random): Policy[] {
  const deck: Policy[] = [
    ...Array<Policy>(LIBERAL_POLICY_COUNT).fill("LIBERAL"),
    ...Array<Policy>(FASCIST_POLICY_COUNT).fill("FASCIST"),
  ];
  return shuffleArray(deck, rng);
}

export function createRolePool(playerCount: number, rng: () => number = Math.random): Role[] {
  const dist = ROLE_DISTRIBUTION[playerCount];
  if (!dist) {
    throw new Error(`Unsupported player count: ${playerCount}. Must be between 5 and 10.`);
  }
  const pool: Role[] = [
    ...Array<Role>(dist.liberals).fill("LIBERAL"),
    ...Array<Role>(dist.fascists).fill("FASCIST"),
    "HITLER",
  ];
  return shuffleArray(pool, rng);
}
