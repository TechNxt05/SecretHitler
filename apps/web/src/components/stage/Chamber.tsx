"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Flame, Glow, Haze } from "./effects";
import type { LiveLight } from "./StageCanvas";
import type { CastMember, TableState } from "./store";
import { TableTop } from "./TableTop";

/** A woven carpet: dark field, two borders and a central medallion. */
function useCarpet() {
  return useMemo(() => {
    const S = 1024;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    g.fillStyle = "#4a1614";
    g.fillRect(0, 0, S, S);
    const frame = (inset: number, width: number, color: string) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.strokeRect(inset, inset, S - inset * 2, S - inset * 2);
    };
    frame(40, 60, "#14201f");
    frame(76, 6, "#b08a4c");
    frame(10, 6, "#b08a4c");
    frame(112, 4, "#b08a4c");
    g.fillStyle = "#b08a4c";
    for (let i = 0; i < 20; i++)
      for (const [x, y] of [[i * 48 + 56, 40], [i * 48 + 56, S - 40], [40, i * 48 + 56], [S - 40, i * 48 + 56]] as const) {
        g.save();
        g.translate(x, y);
        g.rotate(Math.PI / 4);
        g.fillRect(-9, -9, 18, 18);
        g.restore();
      }
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const px = 150 + x * 48.500;
        const py = 150 + y * 48.500;
        g.fillStyle = (x + y) % 2 ? "rgba(176,138,76,.2)" : "rgba(20,32,31,.5)";
        g.beginPath();
        g.ellipse(px, py, 5, 13, ((x + y) % 2) * (Math.PI / 2), 0, 7);
        g.fill();
      }
    for (let i = 0; i < 14000; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.16})`;
      g.fillRect(Math.random() * S, Math.random() * S, 3, 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
}

function Chair({ at, yaw, shadows }: { at: [number, number, number]; yaw: number; shadows: boolean }) {
  const { scene } = useGLTF("/models/chair.glb", false, true);
  const chair = useMemo(() => {
    const copy = scene.clone();
    copy.traverse((o) => void (o.castShadow = o.receiveShadow = shadows));
    return copy;
  }, [scene, shadows]);
  return <primitive object={chair} position={at} rotation-y={yaw} scale={1.04} />;
}

export function Chamber({
  live,
  seats,
  radius,
  table,
  full,
}: {
  live: { current: LiveLight };
  seats: Array<{ member: CastMember; angle: number }>;
  radius: number;
  table: TableState | null;
  full: boolean;
}) {
  const { scene } = useGLTF("/models/chamber.glb", false, true);
  const carpet = useCarpet();
  const lamp = useRef<THREE.PointLight>(null);
  const fire = useRef<THREE.PointLight>(null);
  const glowing = useMemo(() => {
    const found: { glass: THREE.MeshStandardMaterial[]; bulbs: THREE.MeshStandardMaterial[] } = { glass: [], bulbs: [] };
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.receiveShadow = full;
      const mat = m.material as THREE.MeshStandardMaterial;
      for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 8;
      if (mat.name === "Glass") found.glass.push(mat);
      if (mat.name === "Bulb" || mat.name === "LampGreen") found.bulbs.push(mat);
    });
    return found;
  }, [full, scene]);

  useFrame(({ clock }) => {
    const l = live.current;
    const t = clock.elapsedTime;
    for (const m of glowing.glass) {
      m.emissive.copy(l.sky);
      m.emissiveIntensity = 0.03 + l.skyPower * 0.085;
    }
    for (const m of glowing.bulbs) m.emissiveIntensity = (m.name === "Bulb" ? 2.6 : 0.9) * l.power;
    if (lamp.current) {
      lamp.current.color.copy(l.lamp);
      lamp.current.intensity = l.lampPower * l.power * (0.98 + 0.02 * Math.sin(t * 9) * Math.sin(t * 2.3));
    }
    if (fire.current) fire.current.intensity = 13 * l.fire * (0.8 + 0.2 * Math.sin(t * 11) * Math.sin(t * 3.7));
  });

  return (
    <>
      <primitive object={scene} />
      <mesh rotation-x={-Math.PI / 2} position-y={0.012} receiveShadow>
        <planeGeometry args={[8.6, 8.6]} />
        <meshStandardMaterial map={carpet} roughness={1} />
      </mesh>
      <pointLight ref={lamp} position={[0, 3.62, 0]} distance={17} decay={1.6} castShadow={full} shadow-mapSize={[1024, 1024]} shadow-bias={-0.003} shadow-radius={5} />
      <pointLight ref={fire} position={[0, 0.6, -6.2]} color="#ff8138" distance={9} decay={1.7} />
      <Flame at={[0, 0.55, -6.86]} width={1.1} height={0.95} />
      <Glow at={[0, 0.5, -6.7]} size={2.8} color="#ff7a2e" opacity={0.5} />
      {[-5.55, -1.65, 1.65, 5.55].map((x) => (
        <Glow key={x} at={[x, 3.2, -6.85]} size={1.7} opacity={0.42} />
      ))}
      <Glow at={[0, 4.35, 0]} size={3.6} opacity={0.34} />
      {Array.from({ length: 10 }, (_, i) => (
        <Glow key={i} at={[Math.sin(i * 0.628) * 0.58, 4.32 + (i % 2) * 0.12, Math.cos(i * 0.628) * 0.58]} size={0.42} />
      ))}
      <Haze count={full ? 9 : 4} spread={3.4} y={2} size={4.6} opacity={0.055} />
      <TableTop radius={radius} seats={seats} table={table} />
      {seats.map(({ member, angle }) => (
        <Chair key={member.id} at={[Math.sin(angle) * (radius + 0.52), 0, -Math.cos(angle) * (radius + 0.52)]} yaw={-angle} shadows={full} />
      ))}
    </>
  );
}
