import { z } from "zod";
import type { BoundingBoxMm } from "@/lib/geometry/types";

const boxSchema = z.object({
  bounding_box_mm: z.object({ x: z.number(), y: z.number(), z: z.number() }),
});

/** Ukuran model dari metadata file; null bila belum diukur. */
export function modelBox(geometry: unknown): BoundingBoxMm | null {
  const parsed = boxSchema.safeParse(geometry);
  return parsed.success ? parsed.data.bounding_box_mm : null;
}

/**
 * Model boleh dibaringkan, jadi sisi terurut yang dibandingkan. Ukuran mesin
 * yang tidak terbaca dianggap cukup supaya mesin lama tidak ikut terblokir.
 */
export function fitsPrinter(
  box: BoundingBoxMm | null,
  buildVolume: string
): boolean {
  const bed = (buildVolume.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!box || bed.length !== 3) {
    return true;
  }
  const byLength = (a: number, b: number) => a - b;
  const model = [box.x, box.y, box.z].sort(byLength);
  bed.sort(byLength);
  return model.every((side, i) => side <= bed[i]);
}
