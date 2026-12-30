"use client";

import { Line } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";

export type Phase = "search" | "found" | "fixed";

const COMMITS = 30;
const CULPRIT = 19;
const CYCLE = 11; // seconds
const FOUND_AT = 3.2;
const FIXED_AT = 7;
const STILL_AT = 5; // the moment shown when motion is off: the guilty commit is found

const phaseAt = (t: number): Phase => (t < FOUND_AT ? "search" : t < FIXED_AT ? "found" : "fixed");
const smooth = (from: number, to: number, t: number) => THREE.MathUtils.smoothstep(t, from, to);

const CURVE = new THREE.CatmullRomCurve3(
  [[-4, -11, 2], [-0.6, -6.4, 1.6], [1.6, -3, 1.2], [4, -0.9, 0.8], [6.4, 0.9, -0.4], [9.6, 2.6, -4], [15, 6.4, -11]].map(
    ([x, y, z]) => new THREE.Vector3(x, y, z),
  ),
);
const POINTS = Array.from({ length: COMMITS }, (_, i) => CURVE.getPointAt(i / (COMMITS - 1)));
const at = (i: number) => POINTS[i];

const HOME = at(CULPRIT);

const MINT = new THREE.Color("#9fe3d3");
const CORAL = new THREE.Color("#ff5a4f");
const LEAF = new THREE.Color("#7ff0c4");

const PANELS: { color: string; intensity: number; position: [number, number, number]; size: [number, number] }[] = [
  { color: "#d1e8e2", intensity: 3, position: [0, 6, 4], size: [14, 3] },
  { color: "#8b5cf6", intensity: 2.2, position: [9, 1, 5], size: [4, 8] },
  { color: "#8b5cf6", intensity: 2, position: [-9, 0, 4], size: [4, 8] },
];

/**
 * Three soft light panels, drawn once into a cube map for the glass to reflect.
 * Phong materials read it directly. Physical ones need a blurred copy, which froze the page for half a second.
 */
function useReflections(): THREE.CubeTexture {
  const gl = useThree((state) => state.gl);
  const target = useMemo(() => new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), []);
  useLayoutEffect(() => {
    const room = new THREE.Scene();
    const plane = new THREE.PlaneGeometry();
    const panels = PANELS.map(({ color, intensity, position, size }) => {
      const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false });
      const panel = new THREE.Mesh(plane, material);
      panel.position.set(...position);
      panel.scale.set(size[0], size[1], 1);
      panel.lookAt(0, 0, 0);
      room.add(panel);
      return material;
    });
    new THREE.CubeCamera(0.1, 100, target).update(gl, room);
    plane.dispose();
    panels.forEach((m) => m.dispose());
    return () => target.dispose();
  }, [gl, target]);
  return target.texture;
}

/** Cut-glass commits. The search light passes over them and each one flashes cyan. */
function Commits({ time, glass }: { time: RefObject<number>; glass: THREE.CubeTexture }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => Array.from({ length: COMMITS }, (_, i) => i).filter((i) => i !== CULPRIT), []);
  const work = useMemo(() => ({ o: new THREE.Object3D(), c: new THREE.Color(), hot: new THREE.Color("#22d3ee"), violet: new THREE.Color("#8b5cf6") }), []);
  const paint = () => {
    const m = mesh.current;
    if (!m) return;
    const t = time.current % CYCLE;
    const scan = (t / FOUND_AT) * COMMITS;
    items.forEach((i, n) => {
      const heat = t < FOUND_AT ? Math.max(0, 1 - Math.abs(scan - i) / 2.2) : 0;
      work.o.position.copy(at(i));
      work.o.rotation.set(i * 0.7 + time.current * 0.12, i * 1.3 + time.current * 0.18, 0);
      work.o.scale.setScalar(0.34 + (i % 3) * 0.05 + heat * 0.14);
      work.o.updateMatrix();
      m.setMatrixAt(n, work.o.matrix);
      m.setColorAt(n, work.c.copy(i % 7 === 3 ? work.violet : MINT).lerp(work.hot, heat));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  };
  // Instance colours change the shader, so they must exist before Warmup compiles it.
  useLayoutEffect(paint);
  useFrame(paint);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshPhongMaterial flatShading shininess={90} specular="#ffffff" envMap={glass} combine={THREE.AddOperation} reflectivity={0.22} emissive="#2aa79c" emissiveIntensity={0.45} transparent opacity={0.92} />
    </instancedMesh>
  );
}

/** Mint, then coral when found. The peach ring is the fix: it lands and the commit recovers. */
function Culprit({ time, glass }: { time: RefObject<number>; glass: THREE.CubeTexture }) {
  const gem = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>>(null);
  const ring = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => {
    if (!gem.current || !ring.current || !light.current) return;
    const t = time.current % CYCLE;
    const bad = smooth(FOUND_AT - 0.3, FOUND_AT + 0.4, t);
    const drop = smooth(FIXED_AT - 1.3, FIXED_AT, t);
    const good = smooth(FIXED_AT, FIXED_AT + 0.7, t);
    const reset = smooth(CYCLE - 0.6, CYCLE, t);
    const m = gem.current.material;
    m.color.copy(MINT).lerp(CORAL, bad).lerp(LEAF, good).lerp(MINT, reset);
    m.emissive.copy(m.color);
    m.emissiveIntensity = 0.55 * bad * (1 - reset) * (good ? 0.6 : 0.8 + 0.2 * Math.sin(time.current * 5));
    gem.current.scale.setScalar(0.46 + 0.5 * bad * (1 - reset));
    gem.current.rotation.set(time.current * 0.25, time.current * 0.4, 0);
    ring.current.position.set(HOME.x, HOME.y + (1 - drop) * 5, HOME.z);
    ring.current.scale.setScalar(Math.max(0.001, smooth(FIXED_AT - 1.5, FIXED_AT - 1, t) * (1 - reset)));
    ring.current.rotation.set(1.25, 0.25 + time.current * 0.3, 0);
    light.current.color.copy(m.color);
    light.current.intensity = 14 * bad * (1 - reset);
  });
  return (
    <>
      <mesh ref={gem} position={HOME}>
        <icosahedronGeometry args={[1, 0]} />
        <meshPhongMaterial flatShading shininess={90} specular="#ffffff" envMap={glass} combine={THREE.AddOperation} reflectivity={0.22} />
      </mesh>
      <mesh ref={ring}>
        <torusGeometry args={[1.55, 0.09, 16, 72]} />
        <meshPhongMaterial color="#ffcb9a" emissive="#d9813f" emissiveIntensity={0.5} shininess={60} envMap={glass} combine={THREE.AddOperation} reflectivity={0.2} />
      </mesh>
      <pointLight ref={light} position={[HOME.x, HOME.y, HOME.z + 1.8]} distance={9} />
    </>
  );
}

/** Data running from old commits to new ones. */
function Stream({ time, count }: { time: RefObject<number>; count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    if (!mesh.current) return;
    for (let i = 0; i < count; i++) {
      o.position.copy(CURVE.getPointAt((i / count + time.current * 0.035) % 1));
      o.position.y += Math.sin(i * 12.9) * 0.16;
      o.position.z += Math.cos(i * 7.3) * 0.16;
      o.scale.setScalar(0.035 + (i % 4) * 0.012);
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial color="#67e8f9" toneMapped={false} />
    </instancedMesh>
  );
}

/** Upright glass plates the line passes through, one tint per stage: predict, bisect, fix. */
function Plates({ glass }: { glass: THREE.CubeTexture }) {
  return (
    <>
      {[{ i: 11, c: "#8b5cf6" }, { i: 16, c: "#22d3ee" }, { i: 23, c: "#ffcb9a" }].map(({ i, c }) => (
        <mesh key={i} position={at(i)} rotation={[0, 0.85, 0.08]}>
          <boxGeometry args={[3, 4.6, 0.06]} />
          <meshPhongMaterial color={c} transparent opacity={0.17} shininess={90} specular="#ffffff" envMap={glass} combine={THREE.AddOperation} reflectivity={0.3} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

function Glass({ time, plates }: { time: RefObject<number>; plates: boolean }) {
  const glass = useReflections();
  return (
    <>
      <Commits time={time} glass={glass} />
      <Culprit time={time} glass={glass} />
      {plates && <Plates glass={glass} />}
    </>
  );
}

function Rig({ time, warm, moving, onPhase }: { time: RefObject<number>; warm: boolean; moving: boolean; onPhase: (p: Phase) => void }) {
  const last = useRef<Phase | null>(null);
  const { camera, pointer, size, invalidate } = useThree();
  const narrow = size.width <= 1120;
  useEffect(() => invalidate(), [narrow, warm, invalidate]);
  // Runs before the other parts, so they all see the same time.
  useFrame((_, delta) => {
    if (moving) time.current += Math.min(delta, 0.05);
    const first = last.current === null;
    const phase = phaseAt(time.current % CYCLE);
    if (phase !== last.current) onPhase((last.current = phase));
    const drift = Math.sin(time.current * 0.15) * 0.5;
    // Phones and tablets show only the guilty commit and its neighbours.
    const target = narrow ? { x: HOME.x - 0.3, y: HOME.y + 0.2, z: 8.5 } : { x: 2.5, y: 0.6, z: 11.5 };
    const px = moving && !narrow ? pointer.x : 0;
    const py = moving && !narrow ? pointer.y : 0;
    camera.position.lerp(new THREE.Vector3(target.x + drift + px * 0.7, target.y + py * 0.4, target.z), moving && !first ? 0.05 : 1);
    camera.lookAt(narrow ? HOME.x - 0.3 : 2.5, narrow ? HOME.y + 0.2 : 0.9, 0);
  }, -1);
  return null;
}

/** Compiles the shaders in the background, so the first frame does not freeze the page. */
function Warmup({ onReady, onLost }: { onReady: () => void; onLost: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let live = true;
    const canvas = gl.domElement;
    canvas.addEventListener("webglcontextlost", onLost);
    // Reading shader logs forces the browser to wait for the compiler.
    gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    if (gl.getContext().isContextLost()) onLost();
    else gl.compileAsync(scene, camera).then(() => live && onReady(), () => live && onLost());
    return () => {
      live = false;
      canvas.removeEventListener("webglcontextlost", onLost);
    };
  }, [gl, scene, camera, onReady, onLost]);
  return null;
}

/** The hero's 3D commit line. Decorative: the caption next to it says what happens. */
export default function Scene({ paused, onPhase, onLost }: { paused: boolean; onPhase: (p: Phase) => void; onLost: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const time = useRef(0);
  const [visible, setVisible] = useState(true);
  const [warm, setWarm] = useState(false);
  const onReady = useCallback(() => setWarm(true), []);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [phone] = useState(() => innerWidth <= 640);
  const line = useMemo(() => CURVE.getSpacedPoints(160), []);

  useLayoutEffect(() => {
    if (reduced) time.current = STILL_AT;
  }, [reduced]);
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(query.matches);
    query.addEventListener("change", change);
    const seen = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    seen.observe(box.current!);
    return () => {
      query.removeEventListener("change", change);
      seen.disconnect();
    };
  }, []);

  const moving = visible && !paused && !reduced;
  return (
    <div ref={box} className="hero-canvas">
      <Canvas frameloop={!warm ? "never" : moving ? "always" : "demand"} dpr={[1, phone ? 1.25 : 1.75]} camera={{ fov: 42, position: [2.5, 0.6, 11.5] }} gl={{ alpha: true, antialias: !phone, powerPreference: "high-performance" }}>
        <fog attach="fog" args={["#0b4a4c", 12, 27]} />
        <ambientLight intensity={1.1} />
        <directionalLight position={[4, 8, 6]} intensity={1.6} color="#ffe3c7" />
        <Rig time={time} warm={warm} moving={moving} onPhase={onPhase} />
        <Line points={line} color="#9ff3ea" lineWidth={1.6} transparent opacity={0.65} />
        <Glass time={time} plates={!phone} />
        <Stream time={time} count={phone ? 40 : 110} />
        <Warmup onReady={onReady} onLost={onLost} />
      </Canvas>
    </div>
  );
}
