import type { Mood } from "./store";

export interface Light {
  /** Light from the windows or the moon. */
  sky: string;
  skyPower: number;
  fill: string;
  ground: string;
  fillPower: number;
  lamp: string;
  lampPower: number;
  fire: number;
  exposure: number;
}

export const MOODS: Record<Mood, Light> = {
  evening: { sky: "#5f86b0", skyPower: 0.9, fill: "#a8937c", ground: "#2c1c12", fillPower: 0.85, lamp: "#ffd2a0", lampPower: 50, fire: 1, exposure: 1.2 },
  vote: { sky: "#4c6c94", skyPower: 0.5, fill: "#8d7a68", ground: "#20140d", fillPower: 0.5, lamp: "#ffd093", lampPower: 58, fire: 0.8, exposure: 1.2 },
  session: { sky: "#3f5f8a", skyPower: 0.7, fill: "#7a7470", ground: "#1b130e", fillPower: 0.5, lamp: "#ffb765", lampPower: 34, fire: 1.3, exposure: 1.2 },
  power: { sky: "#7a3440", skyPower: 0.9, fill: "#8a5c50", ground: "#260f0b", fillPower: 0.6, lamp: "#ff9a5e", lampPower: 38, fire: 1.7, exposure: 1.2 },
  liberalWin: { sky: "#bcd8f2", skyPower: 2.6, fill: "#c7cfd6", ground: "#5a4632", fillPower: 1.3, lamp: "#ffdca8", lampPower: 44, fire: 0.6, exposure: 1.2 },
  fascistWin: { sky: "#b02a20", skyPower: 2.2, fill: "#7c3a30", ground: "#1c0906", fillPower: 0.55, lamp: "#ff6a40", lampPower: 26, fire: 2, exposure: 1.2 },
  night: { sky: "#9ab8dc", skyPower: 1.5, fill: "#5d7796", ground: "#14110f", fillPower: 0.8, lamp: "#ffb765", lampPower: 34, fire: 1, exposure: 1.35 },
};
