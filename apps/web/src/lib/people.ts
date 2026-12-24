/**
 * The ten people a player can appear as. The seat decides, never the role, so an
 * appearance gives nothing away.
 */
export const PEOPLE = ["otto", "greta", "viktor", "ilse", "emil", "marta", "konrad", "helene", "felix", "anton"] as const;
export type PersonModel = (typeof PEOPLE)[number];

export function personFor(seatIndex: number): PersonModel {
  return PEOPLE[((seatIndex % PEOPLE.length) + PEOPLE.length) % PEOPLE.length]!;
}
