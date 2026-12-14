import { lazy, Suspense, useMemo } from "react";
import { usePrefersReducedMotion } from "../lib/motion.ts";

// three.js is the heaviest thing in the bundle, so it loads after the page is readable.
const Tape3D = lazy(() => import("./Tape3D.tsx"));

function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Flat stand-in for the 3D tape: used without WebGL, with reduced motion, and while three.js loads. */
function Tape2D() {
  return (
    <svg
      className="absolute inset-0 h-full w-full"
      viewBox="0 0 1200 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tape-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4f0e6" stopOpacity="0.2" />
          <stop offset="0.55" stopColor="#f4f0e6" stopOpacity="0.1" />
          <stop offset="1" stopColor="#f4f0e6" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M1010 -40 C 900 160, 1150 300, 960 470 S 760 720, 900 960"
        fill="none"
        stroke="url(#tape-fade)"
        strokeWidth="150"
        strokeLinecap="round"
      />
      <path
        d="M1010 -40 C 900 160, 1150 300, 960 470 S 760 720, 900 960"
        fill="none"
        stroke="#0c0b0a"
        strokeOpacity="0.5"
        strokeWidth="96"
        strokeDasharray="3 15"
      />
    </svg>
  );
}

export default function Backdrop({ dim = false }: { dim?: boolean }) {
  const reduced = usePrefersReducedMotion();
  const webgl = useMemo(hasWebGL, []);
  const flat = reduced || !webgl;

  return (
    <div
      className="no-print pointer-events-none fixed inset-0 -z-10 transition-opacity duration-1000"
      style={{ opacity: dim ? 0.4 : 1 }}
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_78%_8%,#2a251e_0%,#12100e_45%,#0c0b0a_75%)]" />
      {flat ? (
        <Tape2D />
      ) : (
        <Suspense fallback={<Tape2D />}>
          <Tape3D />
        </Suspense>
      )}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,#0c0b0a_0%,rgb(12_11_10/0.72)_32%,transparent_66%)] max-lg:bg-[rgb(12_11_10/0.78)]" />
    </div>
  );
}
