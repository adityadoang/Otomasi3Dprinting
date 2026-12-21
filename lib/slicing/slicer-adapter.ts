import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  estimatePrint,
  type ConfidenceLevel,
  type EstimatePrintOutput,
  type FilamentProfile,
  type MaterialCodeType,
} from "@/lib/estimation/print-estimator";

const execFileAsync = promisify(execFile);

export type SlicerSource =
  | "prusa_slicer_cli"
  | "orca_slicer_cli"
  | "volume_fallback";

export type SlicerEstimateInput = {
  volume_cm3: number;
  material_code: MaterialCodeType;
  infill_percent: number;
  wall_loops: number;
  quantity: number;
  profile: FilamentProfile;
  confidence?: ConfidenceLevel;
  /** Optional path to local STL file when running a real CLI slicer. */
  stl_path?: string;
  /** Optional override path to slicer preset (.ini / .json). */
  profile_path?: string;
};

export type SlicerEstimateResult = EstimatePrintOutput & {
  source: SlicerSource;
  slicer_note?: string;
};

export interface SlicerAdapter {
  readonly name: SlicerSource;
  isAvailable(): Promise<boolean>;
  sliceEstimate(input: SlicerEstimateInput): Promise<SlicerEstimateResult>;
}

/**
 * Parses filament mass (grams) and estimated printing time (minutes)
 * from PrusaSlicer / OrcaSlicer / BambuStudio G-code comment headers/footers.
 */
export function parseGcodeEstimates(gcodeText: string): {
  filamentGrams: number | null;
  printMinutes: number | null;
} {
  let filamentGrams: number | null = null;
  const gramPatterns = [
    /;\s*filament used \[g\]\s*=\s*([0-9]+(?:\.[0-9]+)?)/i,
    /;\s*total filament used \[g\]\s*=\s*([0-9]+(?:\.[0-9]+)?)/i,
  ];
  for (const re of gramPatterns) {
    const match = gcodeText.match(re);
    if (match?.[1]) {
      const parsed = Number.parseFloat(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) {
        filamentGrams = Math.round(parsed * 100) / 100;
        break;
      }
    }
  }

  let printMinutes: number | null = null;
  const timeMatch = gcodeText.match(
    /;\s*estimated printing time(?:\s*\([^)]*\))?\s*=\s*([^\r\n]+)/i
  );
  if (timeMatch?.[1]) {
    const raw = timeMatch[1];
    const days = Number.parseFloat(raw.match(/(\d+(?:\.\d+)?)\s*d/i)?.[1] ?? "0");
    const hours = Number.parseFloat(raw.match(/(\d+(?:\.\d+)?)\s*h/i)?.[1] ?? "0");
    const mins = Number.parseFloat(raw.match(/(\d+(?:\.\d+)?)\s*m/i)?.[1] ?? "0");
    const secs = Number.parseFloat(raw.match(/(\d+(?:\.\d+)?)\s*s/i)?.[1] ?? "0");
    const totalMin = days * 1440 + hours * 60 + mins + secs / 60;
    if (totalMin > 0) {
      printMinutes = Math.ceil(totalMin);
    }
  }

  return { filamentGrams, printMinutes };
}

function defaultProfilePathFor(materialCode: MaterialCodeType): string | undefined {
  const filename =
    materialCode === "PETG"
      ? "petg.ini"
      : materialCode === "ABS"
        ? "abs.ini"
        : materialCode === "PLA"
          ? "pla.ini"
          : undefined;
  if (!filename) return undefined;
  return path.resolve(process.cwd(), "lib", "slicing", "profiles", filename);
}

async function resolveExecutable(candidates: string[]): Promise<string | null> {
  for (const bin of candidates) {
    const trimmed = bin.trim();
    if (!trimmed) continue;
    try {
      if (path.isAbsolute(trimmed)) {
        await fs.access(trimmed);
        return trimmed;
      }
      await execFileAsync(trimmed, ["--help"], {
        timeout: 5_000,
        windowsHide: true,
      });
      return trimmed;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export class PrusaSlicerCliAdapter implements SlicerAdapter {
  readonly name: SlicerSource = "prusa_slicer_cli";

  private async findBin(): Promise<string | null> {
    const configured = process.env.SLICER_CLI_PATH?.trim() || "";
    return resolveExecutable([
      configured,
      "prusa-slicer-console",
      "prusa-slicer",
    ]);
  }

  async isAvailable(): Promise<boolean> {
    return (await this.findBin()) !== null;
  }

  async sliceEstimate(input: SlicerEstimateInput): Promise<SlicerEstimateResult> {
    if (!input.stl_path) {
      throw new Error("PrusaSlicer CLI membutuhkan stl_path.");
    }
    const bin = await this.findBin();
    if (!bin) {
      throw new Error("PrusaSlicer CLI tidak ditemukan di environment lokal.");
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "printflow-prusa-"));
    const outGcode = path.join(tmpDir, "output.gcode");

    try {
      const profilePath =
        input.profile_path ?? defaultProfilePathFor(input.material_code);
      const args = ["--export-gcode", "--output", outGcode];
      if (profilePath) {
        await fs.access(profilePath).then(
          () => args.push("--load", profilePath),
          () => undefined
        );
      }
      args.push(
        "--fill-density",
        `${input.infill_percent}%`,
        "--perimeters",
        String(input.wall_loops),
        input.stl_path
      );

      await execFileAsync(bin, args, {
        timeout: 90_000,
        windowsHide: true,
      });

      const gcodeText = await fs.readFile(outGcode, "utf8");
      const { filamentGrams, printMinutes } = parseGcodeEstimates(gcodeText);
      if (filamentGrams === null || printMinutes === null) {
        throw new Error(
          "Gagal membaca estimasi gramasi/durasi dari G-code PrusaSlicer."
        );
      }

      return {
        filament_grams_per_unit: filamentGrams,
        filament_grams_total: Math.round(filamentGrams * input.quantity * 100) / 100,
        print_minutes_per_unit: printMinutes,
        print_minutes_total: printMinutes * input.quantity,
        formula_used: `PrusaSlicer CLI (infill ${input.infill_percent}%, perimeters ${input.wall_loops})`,
        confidence: "high",
        source: "prusa_slicer_cli",
      };
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

export class OrcaSlicerCliAdapter implements SlicerAdapter {
  readonly name: SlicerSource = "orca_slicer_cli";

  private async findBin(): Promise<string | null> {
    const configured = process.env.SLICER_CLI_PATH?.trim() || "";
    return resolveExecutable([configured, "orca-slicer"]);
  }

  async isAvailable(): Promise<boolean> {
    return (await this.findBin()) !== null;
  }

  async sliceEstimate(input: SlicerEstimateInput): Promise<SlicerEstimateResult> {
    if (!input.stl_path) {
      throw new Error("OrcaSlicer CLI membutuhkan stl_path.");
    }
    const bin = await this.findBin();
    if (!bin) {
      throw new Error("OrcaSlicer CLI tidak ditemukan di environment lokal.");
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "printflow-orca-"));
    try {
      const args = ["--slice", "0", "--outputdir", tmpDir];
      const profilePath =
        input.profile_path ?? defaultProfilePathFor(input.material_code);
      if (profilePath) {
        await fs.access(profilePath).then(
          () => args.push("--load-settings", profilePath),
          () => undefined
        );
      }
      args.push(input.stl_path);

      await execFileAsync(bin, args, {
        timeout: 90_000,
        windowsHide: true,
      });

      const entries = await fs.readdir(tmpDir);
      const gcodeFile = entries.find((f) => f.toLowerCase().endsWith(".gcode"));
      if (!gcodeFile) {
        throw new Error("OrcaSlicer CLI tidak menghasilkan file G-code.");
      }
      const gcodeText = await fs.readFile(path.join(tmpDir, gcodeFile), "utf8");
      const { filamentGrams, printMinutes } = parseGcodeEstimates(gcodeText);
      if (filamentGrams === null || printMinutes === null) {
        throw new Error(
          "Gagal membaca estimasi gramasi/durasi dari G-code OrcaSlicer."
        );
      }

      return {
        filament_grams_per_unit: filamentGrams,
        filament_grams_total: Math.round(filamentGrams * input.quantity * 100) / 100,
        print_minutes_per_unit: printMinutes,
        print_minutes_total: printMinutes * input.quantity,
        formula_used: `OrcaSlicer CLI (infill ${input.infill_percent}%, walls ${input.wall_loops})`,
        confidence: "high",
        source: "orca_slicer_cli",
      };
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

export class VolumeFallbackSlicerAdapter implements SlicerAdapter {
  readonly name: SlicerSource = "volume_fallback";

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async sliceEstimate(input: SlicerEstimateInput): Promise<SlicerEstimateResult> {
    const estimate = estimatePrint({
      volume_cm3: input.volume_cm3,
      material_code: input.material_code,
      infill_percent: input.infill_percent,
      wall_loops: input.wall_loops,
      quantity: input.quantity,
      profile: input.profile,
      confidence: input.confidence,
    });

    return {
      ...estimate,
      source: "volume_fallback",
      slicer_note:
        "CLI slicer belum terpasang/dikonfigurasi; menggunakan estimasi berbasis volume dan densitas filamen.",
    };
  }
}

export async function estimateWithSlicer(
  input: SlicerEstimateInput
): Promise<SlicerEstimateResult> {
  const mode = (process.env.SLICER_ENGINE ?? "auto").trim().toLowerCase();
  const fallback = new VolumeFallbackSlicerAdapter();

  if (mode === "fallback" || !input.stl_path) {
    return fallback.sliceEstimate(input);
  }

  const candidates: SlicerAdapter[] =
    mode === "prusaslicer"
      ? [new PrusaSlicerCliAdapter()]
      : mode === "orcaslicer"
        ? [new OrcaSlicerCliAdapter()]
        : [new PrusaSlicerCliAdapter(), new OrcaSlicerCliAdapter()];

  for (const adapter of candidates) {
    try {
      if (await adapter.isAvailable()) {
        return await adapter.sliceEstimate(input);
      }
    } catch {
      // Fall through to next adapter or volume fallback
    }
  }

  return fallback.sliceEstimate(input);
}
