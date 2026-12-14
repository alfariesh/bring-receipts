import { useMemo } from "react";

/**
 * A row of activity drawn as a barcode: one bar per day, wider and darker on busier days.
 * `values` are contribution counts.
 */
export default function Barcode({
  values,
  className = "",
  height = 56,
  label,
}: {
  values: number[];
  className?: string;
  height?: number;
  label: string;
}) {
  const bars = useMemo(() => {
    const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
    // Scale against the 95th percentile so one huge day does not flatten the rest.
    const cap = sorted.length ? Math.max(1, sorted[Math.floor(sorted.length * 0.95)] ?? 1) : 1;
    return values.map((v) => (v <= 0 ? 0 : 0.28 + 0.72 * Math.min(1, v / cap)));
  }, [values]);

  return (
    <svg
      className={className}
      viewBox={`0 0 ${values.length} 10`}
      preserveAspectRatio="none"
      height={height}
      width="100%"
      role="img"
      aria-label={label}
    >
      {bars.map((strength, i) =>
        strength === 0 ? (
          <rect key={i} x={i + 0.42} y="0" width="0.16" height="10" fill="currentColor" opacity="0.16" />
        ) : (
          <rect
            key={i}
            x={i + (1 - strength * 0.86) / 2}
            y="0"
            width={strength * 0.86}
            height="10"
            fill="currentColor"
            opacity={0.45 + strength * 0.55}
          />
        ),
      )}
    </svg>
  );
}
