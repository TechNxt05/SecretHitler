"use client";

import { PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Chamber } from "./Chamber";
import { MOODS, type Light } from "./moods";
import { SeatedPerson } from "./Person";
import { Square } from "./Square";
import { useStage, type CastMember, type Mood, type StageState } from "./store";

/** The light as it is now, easing towards the mood. */
export type LiveLight = { [K in keyof Light]: Light[K] extends string ? THREE.Color : number } & {
  /** Electric supply: 1 normally, 0 while the lights are out. */
  power: number;
};
const toLive = (l: Light): LiveLight =>
  ({ ...Object.fromEntries(Object.entries(l).map(([k, v]) => [k, typeof v === "string" ? new THREE.Color(v) : v])), power: 1 }) as LiveLight;

const FOV = 42;
const tableRadius = (n: number) => Math.max(1.5, 0.75 + n * 0.135);

function seating(cast: CastMember[], selfId: string | null) {
  const own = Math.max(0, cast.findIndex((c) => c.id === selfId));
  return cast.map((member, i) => ({ member, angle: Math.PI + ((i - own) / cast.length) * Math.PI * 2 }));
}

function CameraRig({ stage, still }: { stage: StageState; still: boolean }) {
  const { camera, gl, size } = useThree();
  const { place, view, inset } = stage;
  const count = stage.cast.length;
  const look = useRef(new THREE.Vector3());
  const last = useRef("");
  const goal = useMemo(() => {
    const width = size.width - inset.right;
    // Tall screens see less to each side, so step back.
    const narrow = Math.max(0, 1.35 - width / size.height);
    const crowd = Math.max(0, count - 6) * 0.2;
    if (place === "chamber") {
      if (view === "vista") return { at: [-3.4, 2.5, 6.4 + narrow], to: [0.7, 1.7, -3] };
      // Step back again when panels leave only a strip of the height.
      const strip = Math.min(1.45, Math.max(1, 0.8 / (1 - (inset.top + inset.bottom) / size.height)));
      // And far enough that the chairs at the sides stay in view.
      const reach = (tableRadius(count) + 1.35) / (Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * (width / size.height));
      const distance = Math.max((6.3 + crowd * 1.15) * strip, reach);
      // Tall screens look down more steeply, which makes the table fill them.
      const pitch = 0.61 + Math.min(1, narrow / 0.8) * 0.3;
      return { at: [0, 0.72 + Math.sin(pitch) * distance, -0.28 + Math.cos(pitch) * distance], to: [0, 0.72, -0.28] };
    }
    return { at: [-1.7, 1.75, 10.4 + narrow * 2], to: [-1.3 + narrow * 1.5, 6.1, -18] };
  }, [count, inset.bottom, inset.right, inset.top, place, size.height, size.width, view]);

  // Seen from above, the room is a stage set: no ceiling and no wall behind the camera.
  useEffect(() => {
    const cut = place === "chamber" && view === "table";
    gl.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), cut ? 3.4 : 1000), new THREE.Plane(new THREE.Vector3(0, 0, -1), cut ? 4.8 : 1000)];
  }, [gl, place, view]);

  // Keep the scene centred in the part of the window no panel covers.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.setViewOffset(size.width, size.height, inset.right / 2, (inset.bottom - inset.top) / 2, size.width, size.height);
    return () => cam.clearViewOffset();
  }, [camera, inset.bottom, inset.right, inset.top, size.height, size.width]);

  useFrame(({ pointer, clock }, dt) => {
    const jump = still || last.current !== place;
    last.current = place;
    const k = jump ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 1.9);
    const t = clock.elapsedTime;
    const sway = still ? 0 : 1;
    camera.position.lerp(
      new THREE.Vector3(goal.at[0]! + sway * (pointer.x * 0.35 + Math.sin(t * 0.19) * 0.1), goal.at[1]! + sway * (pointer.y * 0.15 + Math.sin(t * 0.27) * 0.05), goal.at[2]!),
      k,
    );
    look.current.lerp(new THREE.Vector3(...(goal.to as [number, number, number])), k);
    camera.lookAt(look.current);
  });
  return null;
}

function Lighting({ stage, live, full }: { stage: StageState; live: { current: LiveLight }; full: boolean }) {
  const { gl, scene } = useThree();
  const { place, mood, blackout } = stage;
  const goals = useMemo(() => Object.fromEntries(Object.entries(MOODS).map(([m, l]) => [m, toLive(l)])) as Record<Mood, LiveLight>, []);
  const sky = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.HemisphereLight>(null);
  const front = useRef<THREE.DirectionalLight>(null);
  const out = useRef(0);
  const seen = useRef(blackout);
  const outdoors = place === "square";

  useEffect(() => {
    if (blackout !== seen.current) out.current = 1.9;
    seen.current = blackout;
  }, [blackout]);
  useEffect(() => {
    const color = outdoors ? "#1a2533" : "#0d0907";
    scene.background = new THREE.Color(color);
    scene.fog = outdoors ? new THREE.Fog(color, 12, 74) : null;
  }, [outdoors, scene]);

  useFrame((_, dt) => {
    const now = live.current;
    const goal = goals[mood];
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 1.6);
    for (const key of Object.keys(goal) as Array<keyof LiveLight>) {
      if (key === "power") continue;
      const to = goal[key];
      if (to instanceof THREE.Color) (now[key] as THREE.Color).lerp(to, k);
      else (now as unknown as Record<string, number>)[key] = THREE.MathUtils.lerp(now[key] as number, to as number, k);
    }
    // The lamps fail, there is one flash, and they stutter back on.
    out.current = Math.max(0, out.current - dt);
    const o = out.current;
    now.power = o === 0 ? 1 : o > 0.5 ? 0.02 : Math.sin(o * 60) > 0 ? 0.7 : 0.15;
    const flash = o > 1.18 && o < 1.28 ? 9 : 0;
    gl.toneMappingExposure = now.exposure;
    if (sky.current) {
      sky.current.color.copy(now.sky);
      sky.current.intensity = now.skyPower * (outdoors ? 1 : 0.55);
    }
    if (fill.current) {
      fill.current.color.copy(now.fill);
      fill.current.groundColor.copy(now.ground);
      fill.current.intensity = now.fillPower * (0.25 + 0.75 * now.power) + flash;
    }
    if (front.current) {
      front.current.color.copy(now.fill);
      front.current.intensity = now.fillPower * 0.8 * now.power;
    }
  });
  return (
    <>
      <hemisphereLight ref={fill} />
      <directionalLight ref={front} position={[2, 4, 9]} />
      <directionalLight
        ref={sky}
        position={outdoors ? [-14, 24, 6] : [3, 5, -12]}
        castShadow={full && outdoors}
        shadow-mapSize={[1536, 1536]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.05}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-far={70}
      />
    </>
  );
}

/** Shadows move slowly here, so redrawing them every third frame is enough. */
function SlowShadows() {
  const { gl } = useThree();
  const frame = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    return () => void (gl.shadowMap.autoUpdate = true);
  }, [gl]);
  useFrame(() => {
    if (frame.current++ % 3 === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}

/** Mounts only once everything beside it has loaded. */
function Ready({ onReady }: { onReady?: () => void }) {
  useEffect(() => {
    document.documentElement.dataset.stageReady = "true";
    onReady?.();
    return () => void delete document.documentElement.dataset.stageReady;
  }, [onReady]);
  return null;
}

function World({ full, still, labels, onReady }: { full: boolean; still: boolean; labels: boolean; onReady?: () => void }) {
  const stage = useStage();
  const live = useRef<LiveLight>(toLive(MOODS[stage.mood]));
  const { place, cast, selfId, selectable, selectedId, onSelect, view, table } = stage;
  const seats = useMemo(() => seating(cast, selfId), [cast, selfId]);
  const radius = tableRadius(cast.length);
  return (
    <>
      <CameraRig stage={stage} still={still} />
      <Lighting stage={stage} live={live} full={full} />
      <Suspense key={place} fallback={null}>
        {place === "chamber" ? <Chamber live={live} seats={seats} radius={radius} table={table} full={full} /> : <Square full={full} still={still} />}
        <Ready onReady={onReady} />
      </Suspense>
      {place === "chamber" &&
        seats.map(({ member, angle }) =>
          member.pose === "gone" ? null : (
            <Suspense key={member.id} fallback={null}>
              <SeatedPerson
                member={member}
                at={[Math.sin(angle) * (radius + 0.5), 0, -Math.cos(angle) * (radius + 0.5)]}
                yaw={-angle}
                shadows={full}
                isSelf={member.id === selfId}
                selectable={selectable.includes(member.id)}
                selected={member.id === selectedId}
                onSelect={onSelect}
                showLabel={labels && view === "table" && !(table && member.id === selfId)}
              />
            </Suspense>
          ),
        )}
    </>
  );
}

export default function StageCanvas({
  quality,
  still = false,
  labels = true,
  onReady,
  onFail,
}: {
  quality: "full" | "light";
  still?: boolean;
  labels?: boolean;
  onReady?: () => void;
  onFail?: () => void;
}) {
  const full = quality === "full";
  const [dpr, setDpr] = useState(full ? 1.5 : 1);
  return (
    <Canvas
      shadows={full ? "percentage" : false}
      dpr={still ? 1 : [0.75, dpr]}
      camera={{ fov: FOV, near: 0.1, far: 160, position: [-1.7, 1.75, 9.6] }}
      gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: still }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => onFail?.(), { once: true })}
    >
      {!still && <PerformanceMonitor onDecline={() => setDpr(0.8)} onIncline={() => setDpr(full ? 1.5 : 1.1)} flipflops={2} />}
      {full && <SlowShadows />}
      <World full={full} still={still} labels={labels} onReady={onReady} />
    </Canvas>
  );
}
