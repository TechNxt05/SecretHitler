"use client";

import type { PersonModel } from "@/lib/people";
import { Html, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { SkeletonUtils } from "three-stdlib";
import type { CastMember } from "./store";

const ANIMATIONS = "/models/animations.glb";

/** Stable number per player, so neighbours never move in step. */
function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

export function PersonBody({
  model,
  clip,
  seed = 0,
  shadows = true,
  frozenAt,
}: {
  model: PersonModel;
  clip: string;
  seed?: number;
  shadows?: boolean;
  /** Holds one moment of the clip, for still pictures. */
  frozenAt?: number;
}) {
  const { scene } = useGLTF(`/models/person-${model}.glb`, false, true);
  const { animations } = useGLTF(ANIMATIONS, false, true);
  const body = useMemo(() => {
    const copy = SkeletonUtils.clone(scene);
    copy.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      o.castShadow = shadows;
      o.receiveShadow = shadows;
      o.frustumCulled = false;
    });
    return copy;
  }, [scene, shadows]);
  const mixer = useMemo(() => new THREE.AnimationMixer(body), [body]);
  const current = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    const source = animations.find((a) => a.name === clip);
    if (!source) return;
    const action = mixer.clipAction(source);
    action.reset();
    action.play();
    if (frozenAt !== undefined) {
      action.time = frozenAt * source.duration;
      action.paused = true;
      mixer.update(0);
    } else {
      action.time = seed * source.duration;
      action.timeScale = 0.8 + seed * 0.3;
      if (current.current && current.current !== action) current.current.crossFadeTo(action, 0.5, false);
    }
    current.current = action;
  }, [animations, clip, frozenAt, mixer, seed]);
  useEffect(() => () => void mixer.stopAllAction(), [mixer]);
  useFrame((_, dt) => {
    if (frozenAt === undefined) mixer.update(Math.min(dt, 0.1));
  });
  return <primitive object={body} />;
}

export function SeatedPerson({
  member,
  at,
  yaw,
  shadows,
  isSelf,
  selectable,
  selected,
  onSelect,
  showLabel,
}: {
  member: CastMember;
  at: [number, number, number];
  yaw: number;
  shadows: boolean;
  isSelf: boolean;
  selectable: boolean;
  selected: boolean;
  onSelect: ((id: string) => void) | null;
  showLabel: boolean;
}) {
  const seed = useMemo(() => hash(member.id), [member.id]);
  const ring = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const lit = hovered && selectable;
  useEffect(() => {
    if (!lit) return;
    document.body.style.cursor = "pointer";
    return () => void (document.body.style.cursor = "");
  }, [lit]);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    (ring.current.material as THREE.MeshBasicMaterial).opacity = selected ? 1 : lit ? 0.8 : 0.35 + 0.15 * Math.sin(clock.elapsedTime * 2.6);
  });
  const choose = () => {
    if (selectable) onSelect?.(member.id);
  };

  return (
    <group position={at} rotation-y={yaw}>
      <group
        onClick={(e) => {
          if (!selectable) return;
          e.stopPropagation();
          choose();
        }}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <PersonBody model={member.model} clip={member.pose === "talk" ? "sitTalk" : "sit"} seed={seed} shadows={shadows} />
        <mesh position={[0, 0.8, 0.1]} visible={false}>
          <cylinderGeometry args={[0.42, 0.42, 1.6, 8]} />
        </mesh>
      </group>
      {(selectable || selected) && (
        <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.03, 0]} renderOrder={3}>
          <ringGeometry args={[0.5, 0.58, 48]} />
          <meshBasicMaterial color={selected ? "#ff7350" : "#ffd98a"} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      {showLabel && (
        <Html position={[0, 1.6, 0]} center zIndexRange={[8, 0]} wrapperClass="stage-label-wrap">
          <button
            type="button"
            // The panel lists the same choices for keyboard and screen readers.
            tabIndex={-1}
            aria-hidden="true"
            disabled={!selectable}
            onClick={choose}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
            className="stage-label"
            data-selectable={selectable || undefined}
            data-selected={selected || undefined}
            data-away={member.away || undefined}
            data-office={member.office}
          >
            {member.office && <em>{member.office}</em>}
            <span>{isSelf ? "You" : member.name}</span>
            {member.status && <small>{member.status}</small>}
          </button>
        </Html>
      )}
    </group>
  );
}
