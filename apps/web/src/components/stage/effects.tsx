"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

let glowTexture: THREE.Texture | null = null;
function glowMap() {
  if (glowTexture) return glowTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.18, "rgba(255,255,255,.42)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return (glowTexture = new THREE.CanvasTexture(c));
}

export function Glow({ at, size, color = "#ffb765", opacity = 1 }: { at: [number, number, number]; size: number; color?: string; opacity?: number }) {
  return (
    <sprite position={at} scale={size}>
      <spriteMaterial map={glowMap()} color={color} opacity={opacity} transparent blending={THREE.AdditiveBlending} depthWrite={false} fog={false} />
    </sprite>
  );
}

/** Flames for the grate. */
export function Flame({ at, width, height }: { at: [number, number, number]; width: number; height: number }) {
  const uniforms = useMemo(() => ({ time: { value: 0 } }), []);
  useFrame((_, dt) => void (uniforms.time.value += dt));
  return (
    <mesh position={at}>
      <planeGeometry args={[width, height]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
        uniforms={uniforms}
        vertexShader={`varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`}
        fragmentShader={`uniform float time; varying vec2 u;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
          void main(){
            float x = (u.x-.5)*2.;
            float t = n(vec2(u.x*5., u.y*3.-time*2.4))*.65 + n(vec2(u.x*11.+3., u.y*7.-time*4.))*.35;
            float shape = (1.-x*x)*(.55+.45*n(vec2(u.x*4.,time*.9)));
            float f = smoothstep(0., .55, shape*1.25 - u.y + (t-.5)*.75);
            vec3 c = mix(vec3(1.,.22,.03), vec3(1.,.78,.32), smoothstep(.35,1.,f));
            gl_FragColor = vec4(c*f*1.5, f);
          }`}
      />
    </mesh>
  );
}

/** Slow haze: cigar smoke indoors. */
export function Haze({ count, spread, y, size, opacity }: { count: number; spread: number; y: number; size: number; opacity: number }) {
  const group = useRef<THREE.Group>(null);
  const seeds = useMemo(() => Array.from({ length: count }, (_, i) => ({ a: i * 2.4, r: ((i * 0.37) % 1) * spread, h: y + ((i * 0.61) % 1) * 0.9 })), [count, spread, y]);
  useFrame(({ clock }) => {
    group.current?.children.forEach((s, i) => {
      const { a, r, h } = seeds[i]!;
      const t = clock.elapsedTime * 0.03 + a;
      s.position.set(Math.sin(t) * r, h + Math.sin(t * 2.1) * 0.2, Math.cos(t * 0.8) * r);
    });
  });
  return (
    <group ref={group}>
      {seeds.map((s) => (
        <sprite key={s.a} scale={[size, size * 0.45, 1]}>
          <spriteMaterial map={glowMap()} color="#b9a58c" opacity={opacity} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}

export function Rain({ count, area, height }: { count: number; area: [number, number, number, number]; height: number }) {
  const uniforms = useMemo(() => ({ time: { value: 0 }, height: { value: height } }), [height]);
  const geometry = useMemo(() => {
    const [x0, x1, z0, z1] = area;
    const p = new Float32Array(count * 6);
    const s = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const x = x0 + ((i * 0.6180339) % 1) * (x1 - x0);
      const z = z0 + ((i * 0.7548776) % 1) * (z1 - z0);
      p.set([x, 0, z, x, 1, z], i * 6);
      const start = (i * 0.5698402) % 1;
      s.set([start, 0, start, 1], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("drop", new THREE.BufferAttribute(s, 2));
    return g;
  }, [area, count]);
  useFrame((_, dt) => void (uniforms.time.value += dt));
  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`attribute vec2 drop; uniform float time, height; varying float a;
          void main(){ float y = fract(drop.x - time*.95)*height; vec3 p = vec3(position.x + (y+drop.y*.42)*.06, y + drop.y*.42, position.z);
          vec4 v = modelViewMatrix*vec4(p,1.); a = (1.-drop.y)*smoothstep(38.,4.,-v.z); gl_Position = projectionMatrix*v; }`}
        fragmentShader={`varying float a; void main(){ gl_FragColor = vec4(.72,.8,.92,a*.3); }`}
      />
    </lineSegments>
  );
}
