"use client";

import type { PersonModel } from "@/lib/people";
import { MeshReflectorMaterial, useGLTF, useTexture } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import { Attach } from "./Attach";
import { Glow, Rain } from "./effects";
import { PersonBody } from "./Person";

const LAMPS: Array<[number, number]> = [[-6.2, 2.5], [6.2, 2.8], [-6.4, -5.5], [6.4, -6], [-6.4, -13.5], [6.4, -13.5], [-11.9, -1.5], [11.9, -10]];

export function Hat({ color = "#1d1916" }: { color?: string }) {
  const geometry = useMemo(() => {
    const g = new THREE.LatheGeometry(
      [[0.185, 0.004], [0.178, 0.012], [0.112, 0.004], [0.108, 0.02], [0.103, 0.09], [0.088, 0.122], [0.045, 0.118], [0, 0.112]].map(([x, y]) => new THREE.Vector2(x, y)),
      32,
    );
    const p = g.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      // Snap the brim down in front and pinch the crown.
      if (Math.hypot(x, z) > 0.13) p.setY(i, y + (z > 0 ? -0.022 : 0.012) * Math.abs(z / 0.18) + 0.018 * Math.abs(x / 0.18));
      if (y > 0.1) p.setY(i, y - 0.03 * Math.exp(-((x / 0.03) ** 2)));
      p.setZ(i, p.getZ(i) * 1.16);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <group rotation-x={-0.06}>
      <mesh geometry={geometry} castShadow>
        <meshStandardMaterial color={color} roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh position-y={0.022} scale={[1, 1, 1.16]}>
        <cylinderGeometry args={[0.107, 0.11, 0.03, 32, 1, true]} />
        <meshStandardMaterial color="#0c0a09" roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

const CROWD: Array<{ model: PersonModel; clip: string; at: [number, number]; yaw: number; hat?: boolean; seed: number }> = [
  { model: "konrad", clip: "talk", at: [1.35, 1.6], yaw: 1.25, hat: true, seed: 0.2 },
  { model: "greta", clip: "idle", at: [2.35, 1.75], yaw: -1.4, seed: 0.6 },
  { model: "anton", clip: "idleArms", at: [4.2, -4.4], yaw: -0.5, hat: true, seed: 0.4 },
  { model: "otto", clip: "idle", at: [-2.9, -4.6], yaw: 0.9, hat: true, seed: 0.8 },
  { model: "marta", clip: "talk", at: [-2.0, -4.3], yaw: -1.7, seed: 0.1 },
  { model: "felix", clip: "idle", at: [3.3, -7.6], yaw: -2.7, hat: true, seed: 0.5 },
  { model: "viktor", clip: "idleArms", at: [-4.9, -10], yaw: 0.6, hat: true, seed: 0.3 },
];

const RAIN: [number, number, number, number] = [-13, 13, -22, 8];

export function Square({ full, still }: { full: boolean; still: boolean }) {
  const { scene } = useGLTF("/models/square.glb", false, true);
  useMemo(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = full;
      const mat = m.material as THREE.MeshStandardMaterial;
      for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 8;
      if (mat.name === "PaneLit") {
        mat.emissive.set("#ffa24a");
        mat.emissiveIntensity = 0.95;
      }
      if (mat.name === "PaneDim") mat.emissiveIntensity = 0.8;
      if (mat.name === "Headlight") mat.emissiveIntensity = 5;
    });
  }, [full, scene]);
  const [cobble, normal] = useTexture(["/textures/cobble.webp", "/textures/cobble-normal.webp"], (list) => {
    list.forEach((t, i) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(16, 16);
      t.anisotropy = 8;
      if (i === 0) t.colorSpace = THREE.SRGBColorSpace;
    });
  });

  return (
    <>
      <primitive object={scene} />
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -8]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        {full ? (
          <MeshReflectorMaterial
            map={cobble}
            normalMap={normal}
            normalScale={new THREE.Vector2(1.3, 1.3)}
            color="#8f979f"
            roughness={0.5}
            metalness={0.12}
            mirror={0.45}
            resolution={still ? 1024 : 512}
            blur={[380, 110]}
            mixBlur={1.4}
            mixStrength={2.4}
            distortion={0.35}
            distortionMap={normal}
          />
        ) : (
          <meshStandardMaterial map={cobble} normalMap={normal} color="#8b939c" roughness={0.42} metalness={0.15} />
        )}
      </mesh>
      {LAMPS.map(([x, z], i) => (
        <group key={i} position={[x, 3.5, z]}>
          <Glow at={[0, 0, 0.24]} size={1.5} />
          <Glow at={[0, 0, 0.24]} size={5.5} opacity={0.2} />
          {i < (full ? 6 : 3) && <pointLight color="#ffb25e" intensity={26} distance={15} decay={1.7} />}
        </group>
      ))}
      {/* Headlamps of the waiting car. */}
      <group position={[7.4, 0.92, -2.2]} rotation-y={0.5}>
        {[-0.5, 0.5].map((x) => (
          <Glow key={x} at={[x, 0, 2.5]} size={1.9} color="#ffe9b8" />
        ))}
        <pointLight position={[0, 0, 4]} color="#ffe4b0" intensity={12} distance={10} decay={1.8} />
      </group>
      <pointLight position={[0, 5, -17.5]} color="#ffa84f" intensity={60} distance={18} decay={1.6} />
      <pointLight position={[-2, 4, -5.5]} color="#a9c4e6" intensity={16} distance={9} decay={1.6} />
      {CROWD.slice(0, full ? undefined : 4).map((p) => (
        <group key={p.model} position={[p.at[0], 0, p.at[1]]} rotation-y={p.yaw}>
          <PersonBody model={p.model} clip={p.clip} seed={p.seed} shadows={full} />
          {p.hat && (
            <Attach bone="Head" offset={[0, 0.165, 0.005]}>
              <Hat />
            </Attach>
          )}
        </group>
      ))}
      <Rain count={full ? 1500 : 600} area={RAIN} height={11} />
    </>
  );
}
