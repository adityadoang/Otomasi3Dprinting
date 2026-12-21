import { describe, expect, it } from "vitest";
import { AppError, toErrorResponse } from "@/lib/errors";
import { computeVolumeCm3, isWatertight } from "@/lib/geometry/mesh-metrics";
import { parseStl } from "@/lib/geometry/stl-parser";
import { compileScultaPipe } from "@/lib/sculta/engine";
import { shouldPreferNeural3dForPrompt } from "@/lib/sculta/hf-text-to-image";
import {
  extractScultaCode,
  SCULTA_PIPE_SYSTEM_PROMPT,
} from "@/lib/sculta/prompt";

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
    expect(compiled.lint.clean).toBe(true);
    expect(compiled.lint.disjointPairs).toBe(0);
    expect(compiled.observationText).toContain("WT=ok");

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

  it("compiles all high-craftsmanship prompt recipes as watertight lint-clean models", async () => {
    const sections = SCULTA_PIPE_SYSTEM_PROMPT.split(/^# Contoh \d+:.*$/m).slice(
      1
    );
    expect(sections).toHaveLength(3);

    for (const section of sections) {
      const endIdx = section.indexOf("\nOUTPUT FORMAT:");
      const code = (endIdx === -1 ? section : section.slice(0, endIdx)).trim();
      const compiled = await compileScultaPipe(code);
      expect(compiled.partNames.length).toBeGreaterThan(0);
      expect(compiled.geometryMetadata.is_watertight).toBe(true);
      expect(compiled.geometryMetadata.volume_cm3).toBeGreaterThan(1);
      expect(compiled.lint.clean).toBe(true);
      expect(compiled.previewPngBuffer).not.toBeNull();
      expect(compiled.glbBuffer).not.toBeNull();
    }
  });

  it("rejects invalid Sculta-Pipe syntax with AppError", async () => {
    await expect(
      compileScultaPipe(`units("mm")\npart = unknown_primitive(10, 20)`)
    ).rejects.toThrow(AppError);
  });

  it("strips markdown fences, <think> blocks, backslash continuations, and sanitizes keyword transform args in extractScultaCode", () => {
    const raw =
      "<think>Merencanakan dimensi...\n</think>\n```sculta\nunits(\"mm\")\npart = torus(6, 2) \\\n  | rot(rx=90) | move(z=5)\n```";
    expect(extractScultaCode(raw)).toBe(
      `units("mm")\npart = torus(6, 2) | rot(90, 0, 0) | move(0, 0, 5)`
    );

    const multiKwarg =
      'units("mm")\npart = box(10, 10, 10) | rot(rx=45, rz=90) | move(x=5, y=10) | scale(sx=2, sz=0.5)';
    expect(extractScultaCode(multiKwarg)).toBe(
      `units("mm")\npart = box(10, 10, 10) | rot(45, 0, 90) | move(5, 10, 0) | scale(2, 1, 0.5)`
    );
  });

  it("classifies organic figurative prompts vs precision CAD prompts", () => {
    expect(
      shouldPreferNeural3dForPrompt(
        "Figur patung kucing chibi duduk memakai helm astronot"
      )
    ).toBe(true);
    expect(
      shouldPreferNeural3dForPrompt("Miniatur naga berdiri di atas batu karang")
    ).toBe(true);
    expect(
      shouldPreferNeural3dForPrompt(
        "Gantungan kunci rounded ukuran 55x22x4 mm bertuliskan PRINT"
      )
    ).toBe(false);
    expect(
      shouldPreferNeural3dForPrompt(
        "Bracket siku L ukuran 50x40x30 mm dengan 4 lubang baut"
      )
    ).toBe(false);
    expect(
      shouldPreferNeural3dForPrompt(
        "Casing elektronik berongga ketebalan dinding 2.5 mm"
      )
    ).toBe(false);
  });

  it("formats opaque upstream LLM errors like <none> with host and HTTP status", () => {
    const opaqueErr = Object.assign(new Error("<none>"), {
      name: "AI_APICallError",
      statusCode: 502,
      url: "https://chat.jenderalpanel.com/v1/chat/completions?debug=secret",
      responseBody: JSON.stringify({ error: { message: "<none>" } }),
    });
    const res = toErrorResponse(opaqueErr);
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe("AGENT_FAILED");
    expect(res.body.error.message).toContain("chat.jenderalpanel.com");
    expect(res.body.error.message).toContain("HTTP 502");
    expect(res.body.error.message).not.toBe("<none>");
    expect(res.body.error.message).not.toContain("secret");
  });
});
