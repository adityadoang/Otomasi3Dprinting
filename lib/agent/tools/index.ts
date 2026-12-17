import { calculatePrintEstimate } from "./calculate-print-estimate";
import { calculatePrintingCost } from "./calculate-printing-cost";
import { checkFilamentInventory } from "./check-filament-inventory";
import { createPendingQuotation } from "./create-pending-quotation";
import { findAvailablePrinterSlot } from "./find-available-printer-slot";
import { generate3dModelWithSculta } from "./generate-3d-model-with-sculta";
import { parse3dModelMetadata } from "./parse-3d-model-metadata";

export const agentTools = {
  generate_3d_model_with_sculta: generate3dModelWithSculta,
  parse_3d_model_metadata: parse3dModelMetadata,
  calculate_print_estimate: calculatePrintEstimate,
  check_filament_inventory: checkFilamentInventory,
  find_available_printer_slot: findAvailablePrinterSlot,
  calculate_printing_cost: calculatePrintingCost,
  create_pending_quotation: createPendingQuotation,
};
