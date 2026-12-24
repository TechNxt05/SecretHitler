/** Short name of the power a Fascist policy grants, or "" for none. Slots count from 1. */
export function slotPower(playerCount: number, slot: number): string {
  if (slot === 6) return "Win";
  if (playerCount <= 6) return ["", "", "Peek", "Execute", "Execute, veto"][slot - 1] ?? "";
  if (playerCount <= 8) return ["", "Investigate", "Special vote", "Execute", "Execute, veto"][slot - 1] ?? "";
  return ["Investigate", "Investigate", "Special vote", "Execute", "Execute, veto"][slot - 1] ?? "";
}
