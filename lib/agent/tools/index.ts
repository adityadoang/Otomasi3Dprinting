import { calculatePrintEstimate } from "./calculate-print-estimate";
import { calculatePrintingCost } from "./calculate-printing-cost";
import { checkFilamentInventory } from "./check-filament-inventory";
import type { AgentRunContext } from "./context";
import { createPendingQuotationTool } from "./create-pending-quotation";
import { findAvailablePrinterSlot } from "./find-available-printer-slot";
import { createGenerate3dModelTool } from "./generate-3d-model-with-sculta";
import { parse3dModelMetadata } from "./parse-3d-model-metadata";
import { recommendFilamentMaterial } from "./recommend-filament";

export const createAgentTools = (run: AgentRunContext) => ({
  generate_3d_model_with_sculta: createGenerate3dModelTool(run),
  parse_3d_model_metadata: parse3dModelMetadata,
  recommend_filament_material: recommendFilamentMaterial,
  calculate_print_estimate: calculatePrintEstimate,
  check_filament_inventory: checkFilamentInventory,
  find_available_printer_slot: findAvailablePrinterSlot,
  calculate_printing_cost: calculatePrintingCost,
  create_pending_quotation: createPendingQuotationTool(run),
});
