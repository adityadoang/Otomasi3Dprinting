import type { MaterialCodeType } from "./print-estimator";

export type FilamentAdvisorInput = {
  use_case: string;
  environment?: "indoor" | "outdoor" | "high_heat";
  mechanical_load?: "low" | "medium" | "high";
  detail_priority?: "standard" | "high";
};

export type FilamentRecommendationResult = {
  recommended_material: MaterialCodeType;
  alternative_material: MaterialCodeType;
  matched_rule: string;
  summary_id: string;
  pros: string[];
  cons: string[];
  suggested_infill_percent: number;
  suggested_wall_loops: number;
};

const HIGH_DETAIL_RE =
  /\b(miniatur(?:e)?|figur(?:a|ine)?|perhiasan|jewelry|detail sangat halus|patung kecil|resin|tabletop)\b/i;

const HIGH_HEAT_RE =
  /\b(panas|heat|suhu tinggi|otomotif|mobil|motor|mesin|dashboard|knalpot|enclosed|komponen mesin|casing panas)\b/i;

const OUTDOOR_MECHANICAL_RE =
  /\b(outdoor|luar ruangan|hujan|air|uv|sinar matahari|tahan benturan|mekanis|bracket|braket|siku|holder|engsel|klip|clamp|gear|roda gigi|beban|kuat|fungsional|snap[- ]?fit)\b/i;

export function recommendFilament(
  input: FilamentAdvisorInput
): FilamentRecommendationResult {
  const text = input.use_case.trim();

  // Rule 1: Ultra-fine decorative detail -> RESIN_STD
  if (input.detail_priority === "high" || HIGH_DETAIL_RE.test(text)) {
    return {
      recommended_material: "RESIN_STD",
      alternative_material: "PLA",
      matched_rule: "high_detail_display",
      summary_id:
        "Untuk figur/miniatur dengan detail sangat halus, Resin Standar memberikan permukaan paling mulus tanpa garis layer mencolok.",
      pros: [
        "Resolusi detail sangat tinggi dan permukaan halus",
        "Ideal untuk pajangan, miniatur, dan karakter organik",
      ],
      cons: [
        "Lebih rapuh terhadap benturan dibanding filamen FDM",
        "Kurang cocok untuk beban mekanis atau paparan panas tinggi",
      ],
      suggested_infill_percent: 100,
      suggested_wall_loops: 2,
    };
  }

  // Rule 2: High heat / automotive / heavy thermal enclosure -> ABS
  if (input.environment === "high_heat" || HIGH_HEAT_RE.test(text)) {
    return {
      recommended_material: "ABS",
      alternative_material: "PETG",
      matched_rule: "high_heat_structural",
      summary_id:
        "Untuk penggunaan dekat sumber panas, otomotif, atau casing tahan suhu tinggi, ABS paling aman karena titik lunaknya lebih tinggi.",
      pros: [
        "Tahan panas tinggi (hingga ~95–100°C)",
        "Kuat, ringan, dan dapat dihaluskan dengan uap aseton",
      ],
      cons: [
        "Rentan melengkung (warping) jika dicetak tanpa enclosure",
        "Bau lebih menyengat saat proses cetak dibanding PLA/PETG",
      ],
      suggested_infill_percent: 30,
      suggested_wall_loops: 3,
    };
  }

  // Rule 3: Outdoor / UV / moisture / mechanical load -> PETG
  if (
    input.environment === "outdoor" ||
    input.mechanical_load === "medium" ||
    input.mechanical_load === "high" ||
    OUTDOOR_MECHANICAL_RE.test(text)
  ) {
    return {
      recommended_material: "PETG",
      alternative_material: "ABS",
      matched_rule: "outdoor_or_mechanical",
      summary_id:
        "Untuk kebutuhan luar ruangan, tahan air/benturan, atau komponen mekanis seperti bracket dan holder, PETG adalah pilihan paling seimbang.",
      pros: [
        "Lebih ulet, tahan benturan, dan tahan kelembapan/air",
        "Lebih tahan panas dibanding PLA (~75–80°C)",
        "Tidak semudah warping seperti ABS",
      ],
      cons: [
        "Sedikit lebih rentan stringing halus dibanding PLA",
        "Pilihan warna matte tidak sebanyak PLA",
      ],
      suggested_infill_percent: input.mechanical_load === "high" ? 40 : 25,
      suggested_wall_loops: input.mechanical_load === "high" ? 4 : 3,
    };
  }

  // Rule 4: Default indoor display / prototype / general purpose -> PLA
  return {
    recommended_material: "PLA",
    alternative_material: "PETG",
    matched_rule: "indoor_general_display",
    summary_id:
      "Untuk pajangan indoor, prototipe cepat, gantungan kunci, atau organizer meja, PLA adalah pilihan terbaik dan paling ekonomis.",
    pros: [
      "Harga paling terjangkau dengan kualitas permukaan rapi",
      "Dimensi akurat dan pilihan warna paling beragam",
      "Minim warping saat pencetakan",
    ],
    cons: [
      "Mulai melunak di suhu ~55–60°C (kurang cocok di dalam mobil panas)",
      "Lebih kaku dan getas untuk beban mekanis berat",
    ],
    suggested_infill_percent: 20,
    suggested_wall_loops: 2,
  };
}
