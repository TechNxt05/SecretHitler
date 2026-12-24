"use client";

import { DOVE, SERPENT, SERPENT_HEAD, SERPENT_TONGUE } from "@/lib/emblems";
import { slotPower } from "@/lib/powers";
import type { Policy } from "@secret-hitler/shared-types";
import { useTexture } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { CastMember, TableState } from "./store";

export const TABLE_Y = 0.79;
const PAPER = "#e6d8b8";
const INK = "#241a12";
const PARTY = { LIBERAL: "#1f4f78", FASCIST: "#8f2a20" } as const;

function drawn(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function useDrawn(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, key: string) {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names the drawing
  const texture = useMemo(() => drawn(w, h, draw), [key]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}
const font = (px: number) => {
  const face = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim();
  return `${px}px ${face || "Impact"}, Impact, sans-serif`;
};
function emblem(g: CanvasRenderingContext2D, party: Policy, x: number, y: number, size: number, color: string) {
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 100, size / 100);
  g.fillStyle = g.strokeStyle = color;
  if (party === "LIBERAL") g.fill(new Path2D(DOVE));
  else {
    g.lineCap = "round";
    g.lineWidth = 12;
    g.stroke(new Path2D(SERPENT));
    g.fill(new Path2D(SERPENT_HEAD));
    g.lineWidth = 2.5;
    g.stroke(new Path2D(SERPENT_TONGUE));
  }
  g.restore();
}
function sheet(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(90,60,30,${Math.random() * 0.07})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2);
  }
}

const BOARD = { w: 1.42, h: 0.5 };
/** Slot centres in metres from the middle of a board. */
const slotX = (party: Policy, i: number) => (i - ((party === "LIBERAL" ? 5 : 6) - 1) / 2) * 0.226;
const SLOT_Y = 0.02;

function Board({ party, z, players }: { party: Policy; z: number; players: number }) {
  const map = useDrawn(
    1420,
    500,
    (g) => {
      sheet(g, 1420, 500);
      const c = PARTY[party];
      g.fillStyle = c;
      g.fillRect(0, 0, 1420, 92);
      g.strokeStyle = c;
      g.lineWidth = 5;
      g.strokeRect(16, 108, 1388, 376);
      g.fillStyle = PAPER;
      g.font = font(74);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(party === "LIBERAL" ? "LIBERAL POLICIES" : "FASCIST POLICIES", 710, 50);
      const n = party === "LIBERAL" ? 5 : 6;
      for (let i = 0; i < n; i++) {
        const x = 710 + slotX(party, i) * 1000;
        const last = i === n - 1;
        g.fillStyle = last ? c : "rgba(36,26,18,.08)";
        g.fillRect(x - 98, 128, 196, 284);
        g.lineWidth = 3;
        g.strokeRect(x - 98, 128, 196, 284);
        g.globalAlpha = last ? 1 : 0.3;
        emblem(g, party, x, last ? 235 : 250, 120, last ? PAPER : c);
        g.globalAlpha = 1;
        g.fillStyle = last ? PAPER : INK;
        g.font = font(last ? 52 : 40);
        const label = last ? "WIN" : party === "FASCIST" ? slotPower(players, i + 1) : "";
        if (last) g.fillText(label, x, 355);
        else if (label) {
          g.fillStyle = INK;
          g.fillText(label.toUpperCase(), x, 450, 205);
        }
      }
      if (party === "LIBERAL") {
        g.fillStyle = INK;
        g.font = font(36);
        g.fillText("REJECTED GOVERNMENTS", 330, 450);
        for (let i = 0; i < 3; i++) {
          g.beginPath();
          g.arc(610 + i * 130, 448, 24, 0, 7);
          g.strokeStyle = i === 2 ? PARTY.FASCIST : INK;
          g.lineWidth = 5;
          g.stroke();
          g.fillText(String(i + 1), 610 + i * 130, 450);
        }
      }
    },
    `${party}-${players}`,
  );
  return (
    <mesh position={[0, 0.006, z]} receiveShadow castShadow>
      <boxGeometry args={[BOARD.w, 0.012, BOARD.h]} />
      <meshStandardMaterial attach="material-0" color="#8d7b5a" />
      <meshStandardMaterial attach="material-1" color="#8d7b5a" />
      <meshStandardMaterial attach="material-2" map={map} roughness={0.9} />
      <meshStandardMaterial attach="material-3" color="#8d7b5a" />
      <meshStandardMaterial attach="material-4" color="#8d7b5a" />
      <meshStandardMaterial attach="material-5" color="#8d7b5a" />
    </mesh>
  );
}

const policyFace = (party: Policy) => (g: CanvasRenderingContext2D) => {
  g.fillStyle = PARTY[party];
  g.fillRect(0, 0, 200, 288);
  g.strokeStyle = PAPER;
  g.lineWidth = 5;
  g.strokeRect(11, 11, 178, 266);
  emblem(g, party, 100, 122, 128, PAPER);
  g.fillStyle = PAPER;
  g.font = font(44);
  g.textAlign = "center";
  g.fillText(party, 100, 246, 160);
};

/** A policy that is lifted over the table and pressed into its slot. */
function PolicyTile({ party, index, z, drop }: { party: Policy; index: number; z: number; drop: boolean }) {
  const map = useDrawn(200, 288, policyFace(party), `tile-${party}`);
  const ref = useRef<THREE.Mesh>(null);
  const t = useRef(drop ? 0 : 1);
  useFrame((_, dt) => {
    if (!ref.current || t.current > 1) return;
    t.current = t.current === 1 ? 2 : Math.min(1, t.current + dt / 1.5);
    const k = Math.min(1, t.current);
    const fall = k < 0.55 ? 1 : 1 - ((k - 0.55) / 0.45) ** 3;
    ref.current.position.y = 0.018 + 0.5 * Math.max(0, fall) * Math.min(1, k * 6);
    ref.current.rotation.z = Math.max(0, fall) * 0.3;
    ref.current.scale.setScalar(k < 0.12 ? k / 0.12 : 1);
  });
  return (
    <mesh ref={ref} position={[slotX(party, index), 0.018, z + SLOT_Y]} castShadow receiveShadow>
      <boxGeometry args={[0.188, 0.012, 0.275]} />
      {[0, 1, 3, 4, 5].map((i) => (
        <meshStandardMaterial key={i} attach={`material-${i}`} color="#d9c9a4" />
      ))}
      <meshStandardMaterial attach="material-2" map={map} roughness={0.7} />
    </mesh>
  );
}

function Tiles({ party, count, z }: { party: Policy; count: number; z: number }) {
  // Tiles that were already down when the table was set do not fall again.
  const [settled] = useState(count);
  return Array.from({ length: count }, (_, i) => <PolicyTile key={i} party={party} index={i} z={z} drop={i >= settled} />);
}

function Pile({ x, z, count, label }: { x: number; z: number; count: number; label: string }) {
  const map = useDrawn(
    200,
    288,
    (g) => {
      g.fillStyle = "#2b2119";
      g.fillRect(0, 0, 200, 288);
      g.strokeStyle = g.fillStyle = "#cfa55b";
      g.lineWidth = 4;
      g.strokeRect(12, 12, 176, 264);
      g.font = font(52);
      g.textAlign = "center";
      g.fillText(label, 100, 126, 158);
      g.font = font(92);
      g.fillText(String(count), 100, 218);
    },
    `${label}-${count}`,
  );
  const h = 0.006 + count * 0.005;
  return (
    <mesh position={[x, h / 2, z]} castShadow receiveShadow>
      <boxGeometry args={[0.18, h, 0.26]} />
      {[0, 1, 3, 4, 5].map((i) => (
        <meshStandardMaterial key={i} attach={`material-${i}`} color="#cbb98f" />
      ))}
      <meshStandardMaterial attach="material-2" map={map} roughness={0.8} />
    </mesh>
  );
}

/** Ballots lie face down until the count, then all turn together. */
function Ballot({ vote }: { vote: NonNullable<CastMember["ballot"]> }) {
  const open = vote !== "cast";
  const ref = useRef<THREE.Group>(null);
  const [shown, setShown] = useState(vote);
  useEffect(() => {
    if (vote !== "cast") setShown(vote);
  }, [vote]);
  const face = useDrawn(
    300,
    200,
    (g) => {
      const ja = shown === "JA";
      g.fillStyle = ja ? PAPER : "#2a1c16";
      g.fillRect(0, 0, 300, 200);
      g.strokeStyle = g.fillStyle = ja ? INK : PAPER;
      g.lineWidth = 6;
      g.strokeRect(10, 10, 280, 180);
      g.font = font(120);
      g.textAlign = "center";
      g.textBaseline = "middle";
      if (shown !== "cast") g.fillText(ja ? "JA!" : "NEIN!", 150, 108, 250);
    },
    `ballot-${shown}`,
  );
  useFrame((_, dt) => {
    if (!ref.current) return;
    const goal = open ? 0 : Math.PI;
    const now = ref.current.rotation.x + (goal - ref.current.rotation.x) * (1 - Math.exp(-dt * 6));
    ref.current.rotation.x = now;
    ref.current.position.y = 0.012 + Math.sin(Math.min(Math.PI, Math.max(0, now))) * 0.1;
  });
  return (
    <group ref={ref} rotation-x={open ? 0 : Math.PI} position-y={0.012}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.002} castShadow>
        <planeGeometry args={[0.34, 0.225]} />
        <meshStandardMaterial map={face} roughness={0.8} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position-y={-0.002}>
        <planeGeometry args={[0.34, 0.225]} />
        <meshStandardMaterial color="#7d6238" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Nameplate({ office }: { office: "President" | "Chancellor" }) {
  const map = useDrawn(
    512,
    128,
    (g) => {
      g.fillStyle = "#c9a052";
      g.fillRect(0, 0, 512, 128);
      g.strokeStyle = g.fillStyle = "#2a1c0f";
      g.lineWidth = 6;
      g.strokeRect(10, 10, 492, 108);
      g.font = font(84);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(office.toUpperCase(), 256, 70, 450);
    },
    office,
  );
  return (
    <group rotation-x={-0.6}>
      <mesh position-y={0.055} castShadow>
        <boxGeometry args={[0.46, 0.115, 0.02]} />
        <meshStandardMaterial map={map} metalness={0.45} roughness={0.4} />
      </mesh>
    </group>
  );
}

export function TableTop({ radius, seats, table }: { radius: number; seats: Array<{ member: CastMember; angle: number }>; table: TableState | null }) {
  const [wood, leather] = useTexture(["/textures/walnut.webp", "/textures/leather.webp"], (list) => {
    for (const t of list) {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1.6, 1.6);
    }
  });
  const scale = Math.min(1.55, (radius - 0.5) / 0.93);
  const marker = useRef<THREE.Mesh>(null);
  const step = table?.tracker ?? 0;
  useFrame((_, dt) => {
    // Off the board at zero, then one ring per rejected government.
    const x = step === 0 ? -0.66 : -0.1 + (step - 1) * 0.13;
    if (marker.current) marker.current.position.x += (x - marker.current.position.x) * (1 - Math.exp(-dt * 5));
  });
  return (
    <>
      <mesh position-y={TABLE_Y - 0.045} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius - 0.05, 0.09, 72]} />
        <meshStandardMaterial map={wood} color="#75594a" roughness={0.42} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={TABLE_Y + 0.0015} receiveShadow>
        <circleGeometry args={[radius - 0.14, 72]} />
        <meshStandardMaterial map={leather} color="#8fc7a8" roughness={0.55} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={TABLE_Y + 0.003}>
        <ringGeometry args={[radius - 0.155, radius - 0.14, 72]} />
        <meshStandardMaterial color="#c79a4b" metalness={0.8} roughness={0.35} />
      </mesh>
      <mesh position-y={0.37} castShadow>
        <cylinderGeometry args={[0.3, 0.62, 0.74, 8]} />
        <meshStandardMaterial map={wood} color="#574339" roughness={0.5} />
      </mesh>
      {table && (
        <group position={[0, TABLE_Y + 0.002, -0.02]} scale={scale}>
          <Board party="LIBERAL" z={-0.28} players={table.playerCount} />
          <Board party="FASCIST" z={0.26} players={table.playerCount} />
          <Tiles party="LIBERAL" count={table.liberal} z={-0.28} />
          <Tiles party="FASCIST" count={table.fascist} z={0.26} />
          <mesh ref={marker} position={[-0.66, 0.03, -0.082]} castShadow>
            <cylinderGeometry args={[0.024, 0.03, 0.035, 20]} />
            <meshStandardMaterial color={step === 2 ? "#d2452f" : "#d6a852"} metalness={0.7} roughness={0.3} />
          </mesh>
          <Pile x={-0.83} z={0} count={table.draw} label="DRAW" />
          <Pile x={0.83} z={0} count={table.discard} label="DISCARD" />
        </group>
      )}
      {seats.map(({ member, angle }) => {
        // `along` slides an item sideways, so a ballot and a nameplate lie side by side.
        const at = (r: number, along: number): [number, number, number] => [
          Math.sin(angle) * r + Math.cos(angle) * along,
          TABLE_Y + 0.003,
          -Math.cos(angle) * r + Math.sin(angle) * along,
        ];
        const alive = member.pose !== "gone";
        return (
          <group key={member.id}>
            {alive && member.ballot && (
              <group position={at(radius - 0.24, member.office ? 0.24 : 0)}>
                <Ballot vote={member.ballot} />
              </group>
            )}
            {alive && member.office && (
              <group position={at(radius - 0.2, member.ballot ? -0.2 : 0)}>
                <Nameplate office={member.office} />
              </group>
            )}
          </group>
        );
      })}
    </>
  );
}
