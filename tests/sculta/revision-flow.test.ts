import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compileScultaPipe } from "@/lib/sculta/engine";
import {
  classifyRevisionRoute,
  reviseModel,
} from "@/lib/sculta/revise-model";
import { newStoredName, saveFile } from "@/lib/storage";

describe("Smart 3D Model Revision Router", () => {
  it("routes scaling, build-plate fit, and voxel repair to instant_postprocess", () => {
    const pct = classifyRevisionRoute({
      instruction: "Perbesar 25%",
      hasScultaPipe: true,
      baseBoundingBoxMm: { x: 40, y: 40, z: 40 },
    });
    expect(pct.mode).toBe("instant_postprocess");
    expect(pct.targetDimensions?.height_mm).toBeCloseTo(50, 1);

    const explicitBox = classifyRevisionRoute({
      instruction: "Ubah ukuran ke 60x45x20 mm",
      hasScultaPipe: false,
      baseBoundingBoxMm: { x: 30, y: 30, z: 30 },
    });
    expect(explicitBox.mode).toBe("instant_postprocess");
    expect(explicitBox.targetDimensions).toEqual({
      width_mm: 60,
      depth_mm: 45,
      height_mm: 20,
      proportional: false,
    });

    const singleHeight = classifyRevisionRoute({
      instruction: "tinggi jadi 120 mm",
      hasScultaPipe: true,
      baseBoundingBoxMm: { x: 40, y: 40, z: 80 },
    });
    expect(singleHeight.mode).toBe("instant_postprocess");
    expect(singleHeight.targetDimensions?.height_mm).toBe(120);
    expect(singleHeight.targetDimensions?.proportional).toBe(true);

    const fitPlate = classifyRevisionRoute({
      instruction: "Kecilkan agar muat build plate",
      hasScultaPipe: false,
      baseBoundingBoxMm: { x: 320, y: 200, z: 100 },
    });
    expect(fitPlate.mode).toBe("instant_postprocess");
    expect(fitPlate.targetDimensions?.proportional).toBe(true);

    const voxel = classifyRevisionRoute({
      instruction: "Perbaiki mesh dengan voxel remesh",
      hasScultaPipe: false,
      baseBoundingBoxMm: { x: 50, y: 50, z: 50 },
    });
    expect(voxel.mode).toBe("instant_postprocess");
    expect(voxel.enableVoxelFallback).toBe(true);
  });

  it("routes structural edits to sculta_patch when Sculta code exists, and neural_regen otherwise", () => {
    expect(
      classifyRevisionRoute({
        instruction: "Tebalkan dinding jadi 4 mm dan haluskan bevel sudut",
        hasScultaPipe: true,
      }).mode
    ).toBe("sculta_patch");

    // Mixed scale + structural edit should use sculta_patch so structure is updated cleanly
    expect(
      classifyRevisionRoute({
        instruction: "Perbesar 20% dan tambahkan lubang baut di kanan",
        hasScultaPipe: true,
      }).mode
    ).toBe("sculta_patch");

    expect(
      classifyRevisionRoute({
        instruction: "Tambahkan topi penyihir di atas kepala",
        hasScultaPipe: false,
      }).mode
    ).toBe("neural_regen");
  });

  it("executes Path A (instant_postprocess) revision end-to-end and returns version 2 metadata", async () => {
    const prevEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    const createdFiles: string[] = [];

    try {
      const compiled = await compileScultaPipe(`
units("mm")
part = box(20, 20, 40, z0=0)
`);
      const storedName = newStoredName(".stl");
      const baseUrl = await saveFile(storedName, compiled.stlBuffer);
      createdFiles.push(storedName);

      const revised = await reviseModel({
        baseFileId: "parent-id-v1",
        baseStlUrl: baseUrl,
        baseOriginalName: "kubus_test.stl",
        baseScultaPipe: 'units("mm")\npart = box(20, 20, 40, z0=0)',
        basePrompt: "Kubus tinggi 40 mm",
        baseEngine: "sculta",
        baseBoundingBoxMm: { x: 20, y: 20, z: 40 },
        revisionInstruction: "tinggi jadi 80 mm",
        currentVersion: 1,
      });

      const revisedName = revised.stl_url.replace("/api/files/", "");
      createdFiles.push(revisedName);

      expect(revised.version).toBe(2);
      expect(revised.parent_file_id).toBe("parent-id-v1");
      expect(revised.revision_mode).toBe("instant_postprocess");
      expect(revised.glb_url).toBeNull();
      expect(revised.geometry_metadata.bounding_box_mm.z).toBeCloseTo(80, 1);
      expect(revised.geometry_metadata.bounding_box_mm.x).toBeCloseTo(40, 1);
      expect(revised.printability.is_printable).toBe(true);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
      const uploadsDir = path.resolve(process.cwd(), ".uploads");
      for (const name of createdFiles) {
        await fs.rm(path.join(uploadsDir, name), { force: true }).catch(() => undefined);
      }
    }
  });
});
