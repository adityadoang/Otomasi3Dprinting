export type MaterialCodeType = "PLA" | "PETG" | "ABS" | "RESIN_STD";
export type ConfidenceLevel = "low" | "medium" | "high";

export type FilamentProfile = {
  material_code: MaterialCodeType;
  density_g_cm3: number;
  time_factor_min_per_gram: number;
  setup_overhead_min: number;
  price_per_gram_idr: number;
};

export type EstimatePrintInput = {
  volume_cm3: number;
  material_code: MaterialCodeType;
  infill_percent: number;
  wall_loops: number;
  quantity: number;
  profile: FilamentProfile;
  confidence?: ConfidenceLevel;
};

export type EstimatePrintOutput = {
  filament_grams_per_unit: number;
  filament_grams_total: number;
  print_minutes_per_unit: number;
  print_minutes_total: number;
  formula_used: string;
  confidence: ConfidenceLevel;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function estimatePrint(input: EstimatePrintInput): EstimatePrintOutput {
  const effectiveFill = Math.min(
    1,
    input.infill_percent / 100 + input.wall_loops * 0.06
  );

  const filamentGramsPerUnit = round2(
    input.volume_cm3 * effectiveFill * input.profile.density_g_cm3
  );
  const filamentGramsTotal = round2(filamentGramsPerUnit * input.quantity);

  const printMinutesPerUnit =
    Math.ceil(filamentGramsPerUnit * input.profile.time_factor_min_per_gram) +
    input.profile.setup_overhead_min;
  const printMinutesTotal = printMinutesPerUnit * input.quantity;

  return {
    filament_grams_per_unit: filamentGramsPerUnit,
    filament_grams_total: filamentGramsTotal,
    print_minutes_per_unit: printMinutesPerUnit,
    print_minutes_total: printMinutesTotal,
    formula_used: `volume_cm3 × min(1, ${input.infill_percent}% + ${input.wall_loops}×0.06) × ${input.profile.density_g_cm3} g/cm³`,
    confidence: input.confidence ?? "high",
  };
}
