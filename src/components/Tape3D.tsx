import { AdaptiveDpr, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { tape } from "../lib/tape.ts";

/**
 * The one 3D scene in the app: a long strip of receipt paper winding down through the dark.
 * Scrolling the year moves the camera along it. GSAP writes `tape.progress`; this file only
 * reads it inside useFrame, so React never re-renders while you scroll.
 */

const PAPER = "#f4f0e6";
const INK = "#191613";

function drawReceipt(canvas: HTMLCanvasElement) {
  const w = canvas.width;
  const h = canvas.height;
  const g = canvas.getContext("2d");
  if (!g) return;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);

  // Paper grain
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(70,58,36,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }

  const mono = (size: number, weight = 500) =>
    `${weight} ${size}px "JetBrains Mono Variable", ui-monospace, Menlo, monospace`;
  g.fillStyle = INK;
  g.textBaseline = "middle";
  const left = 44;
  const right = w - 44;
  let y = 60;

  const row = (a: string, b = "", size = 26, weight = 500) => {
    g.font = mono(size, weight);
    g.textAlign = "left";
    g.fillText(a, left, y);
    if (b) {
      g.textAlign = "right";
      g.fillText(b, right, y);
    }
    y += size * 1.75;
  };
  const dashes = () => {
    g.save();
    g.globalAlpha = 0.4;
    g.setLineDash([10, 8]);
    g.lineWidth = 3;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(right, y);
    g.stroke();
    g.restore();
    y += 40;
  };
  const barcode = (height: number) => {
    let x = left;
    while (x < right - 6) {
      const bw = 2 + Math.floor(Math.random() * 4) * 2;
      if (Math.random() > 0.35) g.fillRect(x, y, Math.min(bw, right - x), height);
      x += bw + 2;
    }
    y += height + 40;
  };
  const highlight = (text: string) => {
    g.font = mono(26, 600);
    const tw = g.measureText(text).width;
    g.fillStyle = "#e9ff4a";
    g.fillRect(left - 8, y - 22, tw + 16, 44);
    g.fillStyle = INK;
    g.textAlign = "left";
    g.fillText(text, left, y);
    y += 26 * 1.75;
  };

  const blocks: (() => void)[] = [
    () => {
      row("RECEIPTS", "2026", 40, 700);
      row("YEAR IN REVIEW", "", 22);
      dashes();
    },
    () => {
      row("PR #482", "MERGED");
      row("+1,204 -310", "14 FILES", 22);
      row("PR #491", "MERGED");
      highlight("CLAIM HAS PROOF");
      dashes();
    },
    () => {
      row("REVIEW", "APPROVED");
      row("ISSUE #77", "CLOSED");
      row("COMMIT 9F3A1C2", "", 22);
      barcode(90);
    },
    () => {
      row("RUBRIC ITEM", "3 CLAIMS");
      row("RUBRIC ITEM", "1 CLAIM");
      row("RUBRIC ITEM", "NO RECEIPT");
      dashes();
      row("TOTAL", "214", 34, 700);
      dashes();
    },
    () => {
      row("PR #503", "MERGED");
      row("+88 -412", "6 FILES", 22);
      highlight("KEEP YOUR RECEIPTS");
      barcode(70);
    },
  ];

  let i = 0;
  while (y < h - 260) {
    blocks[i % blocks.length]();
    i++;
  }
}

function useReceiptTexture(): THREE.CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 2048;
    drawReceipt(canvas);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }, []);

  useEffect(() => {
    // Redraw once the webfont is in, so the print is in the real typeface.
    let alive = true;
    void document.fonts.ready.then(() => {
      if (!alive) return;
      drawReceipt(texture.image as HTMLCanvasElement);
      texture.needsUpdate = true;
    });
    return () => {
      alive = false;
      texture.dispose();
    };
  }, [texture]);

  return texture;
}

function makeCurve(): THREE.CatmullRomCurve3 {
  const points: THREE.Vector3[] = [new THREE.Vector3(7.5, 13, -5), new THREE.Vector3(4.4, 8.4, -2.4)];
  const turns = 17;
  for (let i = 0; i <= turns; i++) {
    points.push(
      new THREE.Vector3(Math.sin(i * 1.12 + 0.6) * 3.3, 4.2 - i * 3.5, Math.cos(i * 0.83) * 2.3 - 1.1),
    );
  }
  return new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
}

function makeRibbon(curve: THREE.Curve<THREE.Vector3>, segments: number, width: number, repeat: number) {
  const positions = new Float32Array((segments + 1) * 6);
  const uvs = new Float32Array((segments + 1) * 4);
  const indices: number[] = [];
  const frames = curve.computeFrenetFrames(segments, false);
  const point = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u, point);
    // The strip slowly rolls over as it falls, like paper leaving a printer.
    const twist = Math.sin(u * Math.PI * 7) * 0.95 + u * 2.4;
    side.copy(frames.normals[i]).applyAxisAngle(frames.tangents[i], twist).multiplyScalar(width / 2);
    positions.set([point.x - side.x, point.y - side.y, point.z - side.z, point.x + side.x, point.y + side.y, point.z + side.z], i * 6);
    // Rotated half a turn so the print reads upright from the camera.
    uvs.set([1, -u * repeat, 0, -u * repeat], i * 4);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

type Slip = { position: THREE.Vector3; rotation: THREE.Euler; spin: THREE.Vector3; scale: number; phase: number };

function Slips({ curve, count }: { curve: THREE.Curve<THREE.Vector3>; count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const slips = useMemo<Slip[]>(() => {
    // Seeded so the layout is the same on every visit.
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    return Array.from({ length: count }, () => {
      const anchor = curve.getPointAt(0.04 + rand() * 0.94);
      const angle = rand() * Math.PI * 2;
      const radius = 2.6 + rand() * 5.5;
      return {
        position: new THREE.Vector3(
          anchor.x + Math.cos(angle) * radius,
          anchor.y + (rand() - 0.5) * 5,
          anchor.z + Math.sin(angle) * radius * 0.7 - 2.5,
        ),
        rotation: new THREE.Euler(rand() * 6.28, rand() * 6.28, rand() * 6.28),
        spin: new THREE.Vector3((rand() - 0.5) * 0.28, (rand() - 0.5) * 0.28, (rand() - 0.5) * 0.18),
        scale: 0.35 + rand() * 0.65,
        phase: rand() * 6.28,
      };
    });
  }, [curve, count]);

  useFrame(({ clock }) => {
    const instanced = mesh.current;
    if (!instanced) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < slips.length; i++) {
      const s = slips[i];
      dummy.position.set(s.position.x, s.position.y + Math.sin(t * 0.3 + s.phase) * 0.35, s.position.z);
      dummy.rotation.set(s.rotation.x + t * s.spin.x, s.rotation.y + t * s.spin.y, s.rotation.z + t * s.spin.z);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
    }
    instanced.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} frustumCulled={false}>
      <planeGeometry args={[0.62, 1]} />
      <meshStandardMaterial color={PAPER} side={THREE.DoubleSide} roughness={0.95} transparent opacity={0.5} />
    </instancedMesh>
  );
}

function Scene({ light }: { light: boolean }) {
  const curve = useMemo(makeCurve, []);
  const texture = useReceiptTexture();
  const geometry = useMemo(() => makeRibbon(curve, light ? 420 : 760, 1.7, 11), [curve, light]);
  const lamp = useRef<THREE.PointLight>(null);
  const state = useMemo(
    () => ({ p: tape.progress, target: new THREE.Vector3(), look: new THREE.Vector3(), eye: new THREE.Vector3(), ready: false }),
    [],
  );

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera, clock, pointer, size }, delta) => {
    const dt = Math.min(delta, 0.05);
    // Paper keeps feeding slowly; faster while a review is printing.
    texture.offset.y += dt * (0.012 + tape.feed * 0.22);

    state.p += (tape.progress - state.p) * (1 - Math.exp(-dt * 4.5));
    const u = THREE.MathUtils.clamp(0.085 + state.p * 0.88, 0, 1);
    curve.getPointAt(u, state.target);

    // On wide screens the tape sits right of the text column; on phones it stays centred.
    const wide = size.width > 900;
    const drift = Math.sin(clock.elapsedTime * 0.18) * 0.25;
    state.eye.set(
      state.target.x * 0.35 - (wide ? 3.4 : 0) + pointer.x * 0.5 + drift,
      state.target.y + 1.5 + pointer.y * 0.3,
      state.target.z + (wide ? 8.4 : 10.5),
    );
    state.look.set(state.target.x * 0.6 - (wide ? 2.2 : 0), state.target.y - 0.4, state.target.z);

    if (!state.ready) {
      camera.position.copy(state.eye);
      state.ready = true;
    } else {
      camera.position.lerp(state.eye, 1 - Math.exp(-dt * 3));
    }
    camera.lookAt(state.look);
    lamp.current?.position.set(state.target.x + 1.5, state.target.y + 2.5, state.target.z + 4);
  });

  return (
    <>
      <fog attach="fog" args={["#0c0b0a", 7, 27]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[4, 8, 6]} intensity={1.5} color="#fff6e6" />
      <pointLight ref={lamp} intensity={38} distance={16} decay={2} color="#ffe9c4" />
      <mesh geometry={geometry} frustumCulled={false}>
        <meshStandardMaterial map={texture} side={THREE.DoubleSide} roughness={0.86} metalness={0} />
      </mesh>
      <Slips curve={curve} count={light ? 36 : 84} />
    </>
  );
}

export default function Tape3D() {
  const [dpr, setDpr] = useState(() => Math.min(window.devicePixelRatio, 1.75));
  const light = useMemo(() => window.innerWidth < 720, []);

  return (
    <Canvas
      dpr={dpr}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 42, near: 0.1, far: 60, position: [0, 6, 9] }}
      aria-hidden="true"
    >
      <PerformanceMonitor onDecline={() => setDpr(1)} />
      <AdaptiveDpr pixelated={false} />
      <Scene light={light} />
    </Canvas>
  );
}
