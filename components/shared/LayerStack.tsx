import type { ModelShape } from "@/lib/queries";
import { cn } from "@/lib/utils";

const WIDTH = 200;
const LAYER = 4;
const PITCH = 6;

function isPale(hex: string): boolean {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255].every((c) => c > 200);
}

/** Kemajuan cetak sebagai tumpukan lapisan berbentuk siluet model aslinya. */
export function LayerStack({
  percent,
  color,
  shape,
  className,
}: {
  percent: number;
  color: string | null;
  shape: ModelShape;
  className?: string;
}) {
  const fill = color ?? "#171717";
  const count = Math.round(
    Math.min(40, Math.max(8, (WIDTH * (shape?.height_ratio ?? 0.9)) / PITCH))
  );
  const silhouette = shape?.silhouette ?? [];
  const done = Math.round((count * percent) / 100);

  return (
    <svg
      viewBox={`-1 -1 ${WIDTH + 2} ${count * PITCH}`}
      className={cn("h-full w-full", className)}
      role="img"
      aria-label={`Perkiraan kemajuan cetak ${percent}%`}
    >
      {Array.from({ length: count }, (_, i) => {
        const relative =
          silhouette.length > 0
            ? silhouette[
                Math.floor(((i + 0.5) / count) * silhouette.length)
              ]
            : 1;
        const width = Math.max(LAYER, WIDTH * relative);
        const x = (WIDTH - width) / 2;
        const y = (count - 1 - i) * PITCH;
        const current = i === done && percent > 0 && percent < 100;
        const outline = isPale(fill)
          ? { stroke: "#17171740", strokeWidth: 0.75 }
          : {};
        return (
          <g key={i}>
            {i >= done && (
              <rect x={x} y={y} width={width} height={LAYER} rx={2} fill="#e4e4e7" />
            )}
            {(i < done || current) && (
              <rect
                x={x}
                y={y}
                width={current ? width * 0.6 : width}
                height={LAYER}
                rx={2}
                fill={fill}
                {...outline}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
