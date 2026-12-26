import { formatDuration, formatGrams, MATERIAL_LABEL } from "@/lib/utils/labels";
import { formatIdr } from "@/lib/utils/money";
import { formatWibDateTime } from "@/lib/utils/time";

type Output = {
  error?: { message?: string };
  volume_cm3?: number;
  is_watertight?: boolean;
  filament_grams_total?: number;
  print_minutes_total?: number;
  recommendation?: string;
  recommended_material?: string;
  summary_id?: string;
  candidate_slots?: { printer_name: string; start_iso: string }[];
  reason_if_not_found?: string | null;
  rounded_price_idr?: number;
  max_price_idr?: number;
};

/** Satu baris hasil tool untuk jejak agen, dengan angka yang sebenarnya. */
export function summarizeToolResult(
  toolName: string,
  toolOutput: unknown
): string {
  const output = (toolOutput ?? {}) as Output;
  if (output.error) {
    return output.error.message ?? "Tool gagal dijalankan.";
  }
  switch (toolName) {
    case "generate_3d_model_with_sculta":
      return "Model 3D sudah dibuat";
    case "parse_3d_model_metadata":
      if (output.volume_cm3 !== undefined) {
        const mesh = output.is_watertight ? "tertutup rapat" : "punya celah";
        return `${output.volume_cm3.toLocaleString("id-ID")} cm³, mesh ${mesh}`;
      }
      break;
    case "calculate_print_estimate":
      if (
        output.filament_grams_total !== undefined &&
        output.print_minutes_total !== undefined
      ) {
        return `${formatGrams(output.filament_grams_total)}, ${formatDuration(output.print_minutes_total)}`;
      }
      break;
    case "recommend_filament_material":
      if (output.recommended_material && output.summary_id) {
        return `Disarankan ${MATERIAL_LABEL[output.recommended_material]}. ${output.summary_id}`;
      }
      break;
    case "check_filament_inventory":
      if (output.recommendation) {
        return output.recommendation;
      }
      break;
    case "find_available_printer_slot": {
      const slot = output.candidate_slots?.[0];
      if (slot) {
        return `${slot.printer_name}, ${formatWibDateTime(slot.start_iso)}`;
      }
      return output.reason_if_not_found ?? "Tidak ada mesin yang kosong";
    }
    case "calculate_printing_cost":
      if (output.rounded_price_idr !== undefined) {
        return `${formatIdr(output.rounded_price_idr)} sebelum cadangan`;
      }
      break;
    case "create_pending_quotation":
      return output.max_price_idr === undefined
        ? "Tersimpan, belum dikirim ke pembeli"
        : `Harga maksimal ${formatIdr(output.max_price_idr)}, belum dikirim ke pembeli`;
  }
  return "Hasil diterima";
}
