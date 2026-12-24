"use client";

import type { PersonModel } from "@/lib/people";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect } from "react";
import { Attach } from "./Attach";
import { PersonBody } from "./Person";
import { Hat } from "./Square";

const ROLES = {
  liberal: { model: "ilse", clip: "idleArms", at: 0.3, yaw: 0.15, rim: "#7fb8ea", key: "#ffe9d0", power: 3.2, fill: 1.4, hat: false },
  fascist: { model: "felix", clip: "idleArms", at: 0.6, yaw: -0.4, rim: "#ff5038", key: "#ffc9a8", power: 1.5, fill: 0.55, hat: true },
  // Never a likeness: only an outline with the face in shadow.
  hitler: { model: "otto", clip: "idle", at: 0.2, yaw: 0.25, rim: "#ff3a22", key: "#ff8a66", power: 0, fill: 0.05, hat: true },
} as const;
export type RolePicture = keyof typeof ROLES;

function Ready() {
  useEffect(() => void (document.documentElement.dataset.stageReady = "true"), []);
  return null;
}

/** Development only: photographed into public/art. */
export function Portrait({ role, person }: { role?: RolePicture; person?: PersonModel }) {
  const s = role ? ROLES[role] : { model: person ?? "otto", clip: "idle", at: 0.2, yaw: 0.15, rim: "#ffb066", key: "#ffe2bd", power: 3.2, fill: 1.4, hat: false };
  return (
    <Canvas
      shadows
      dpr={1}
      gl={{ preserveDrawingBuffer: true, antialias: true, alpha: true }}
      camera={{ fov: 24, position: role ? [0, 1.5, 2.7] : [0, 1.66, 1.02] }}
      onCreated={({ camera }) => camera.lookAt(0, role ? 1.36 : 1.635, 0)}
    >
      <hemisphereLight args={["#9fb0c0", "#4a382c", s.fill]} />
      <directionalLight castShadow position={[1.5, 2.2, 3.4]} intensity={s.power} color={s.key} shadow-normalBias={0.03} />
      <directionalLight position={[-2.5, 2.6, -2]} intensity={5} color={s.rim} />
      <directionalLight position={[2.6, 2, -2.4]} intensity={role ? 4 : 2} color={s.rim} />
      <Suspense fallback={null}>
        <Ready />
        <group rotation-y={s.yaw}>
          <PersonBody model={s.model} clip={s.clip} frozenAt={s.at} />
          {s.hat && (
            <Attach bone="Head" offset={[0, 0.165, 0.005]}>
              <Hat />
            </Attach>
          )}
        </group>
      </Suspense>
    </Canvas>
  );
}
