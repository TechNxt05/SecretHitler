"use client";

import { readDisplay, saveDisplay, type QualityChoice } from "@/lib/quality";
import { useEffect, useState } from "react";

export function QualityPicker() {
  const [choice, setChoice] = useState<QualityChoice>("auto");
  useEffect(() => setChoice(readDisplay().choice), []);
  return (
    <label className="flex items-center gap-3">
      Graphics
      <select
        value={choice}
        className="field w-auto"
        onChange={(e) => {
          const next = e.target.value as QualityChoice;
          setChoice(next);
          saveDisplay(next, readDisplay().reducedMotion);
        }}
      >
        <option value="auto">Automatic</option>
        <option value="full">Full 3D</option>
        <option value="light">Light 3D</option>
        <option value="still">Still pictures</option>
      </select>
    </label>
  );
}
