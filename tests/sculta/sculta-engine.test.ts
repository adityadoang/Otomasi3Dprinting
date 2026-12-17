import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { computeVolumeCm3, isWatertight } from "@/lib/geometry/mesh-metrics";
import { parseStl } from "@/lib/geometry/stl-parser";
import { compileScultaPipe } from "@/lib/sculta/engine";
import { extractScultaCode } from "@/lib/sculta/prompt";

describe("Sculta 3D WASM engine integration", () => {
  it("compiles a valid Sculta-Pipe script into watertight binary STL and PNG studio preview", async () => {
    const code = `
units("mm")
part = box(40, 20, 4)
  | bevel(vertical, 2, segs=2)
  | cut(cyl(4, 10))
`;
    const compiled = await compileScultaPipe(code);

    expect(compiled.partNames).toContain("part");
    expect(compiled.geometryMetadata.is_watertight).toBe(true);
    expect(compiled.geometryMetadata.volume_cm3).toBeGreaterThan(2.5);
    expect(compiled.geometryMetadata.volume_cm3).toBeLessThan(3.5);
    expect(compiled.geometryMetadata.bounding_box_mm.x).toBeCloseTo(40, 1);
    expect(compiled.geometryMetadata.bounding_box_mm.y).toBeCloseTo(20, 1);
    expect(compiled.geometryMetadata.bounding_box_mm.z).toBeCloseTo(4, 1);

    // Cross-verify exported STL using PrintFlow's independent STL parser
    const stlArrayBuffer = Uint8Array.from(compiled.stlBuffer).buffer;
    const parsed = parseStl(stlArrayBuffer);
    expect(computeVolumeCm3(parsed)).toBeGreaterThan(2.5);
    expect(isWatertight(parsed)).toBe(true);

    // Verify zero-GPU PNG studio preview bytes (PNG magic header) and GLB magic header
    expect(compiled.previewPngBuffer).not.toBeNull();
    expect(compiled.previewPngBuffer!.subarray(0, 4)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47])
    );
    expect(compiled.glbBuffer).not.toBeNull();
    expect(compiled.glbBuffer!.subarray(0, 4).toString("ascii")).toBe("glTF");
  });

  it("rejects invalid Sculta-Pipe syntax with AppError", async () => {
    await expect(
      compileScultaPipe(`units("mm")\npart = unknown_primitive(10, 20)`)
    ).rejects.toThrow(AppError);
  });

  it("strips markdown fences and sanitizes keyword transform args in extractScultaCode", () => {
    const raw =
      "```sculta\nunits(\"mm\")\npart = torus(6, 2) | rot(rx=90) | move(z=5)\n```";
    expect(extractScultaCode(raw)).toBe(
      `units("mm")\npart = torus(6, 2) | rot(90, 0, 0) | move(0, 0, 5)`
    );
  });
});
