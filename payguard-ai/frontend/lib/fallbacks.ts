import type { Scenario } from "./types";

export const FALLBACK_SCENARIOS: Scenario[] = [
  {
    id: "A",
    label: "The Killer Demo",
    tag: "Expired surcharge + missing credit",
    tone: "danger",
    invoice_id: "APX-1201",
    vendor: "Apex Logistics Pvt. Ltd.",
    amount: 190000,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Base Freight — December 2026", amount: 160000 },
      { description: "Fuel Surcharge — re-billed from October exception", amount: 22000 },
      { description: "SLA Credit Adjustment — SH-449 (added instead of deducted)", amount: 8000 },
    ],
    blurb:
      "Re-bills October's one-time ₹22,000 fuel surcharge and adds the ₹8,000 SLA credit instead of deducting it.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 38000,
  },
  {
    id: "B",
    label: "Duplicate Charge",
    tag: "Already billed in #APX-1102",
    tone: "amber",
    invoice_id: "APX-1202",
    vendor: "Apex Logistics Pvt. Ltd.",
    amount: 172500,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Base Freight — December 2026", amount: 160000 },
      { description: "Loading & Handling — already billed in #APX-1102", amount: 12500 },
    ],
    blurb:
      "Duplicates the ₹12,500 Loading & Handling line item that was already settled in invoice #APX-1102.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 12500,
  },
  {
    id: "C",
    label: "Clean Invoice",
    tag: "Contract-compliant",
    tone: "emerald",
    invoice_id: "APX-1203",
    vendor: "Apex Logistics Pvt. Ltd.",
    amount: 152000,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Base Freight — December 2026", amount: 160000 },
      { description: "SLA Credit — Shipment #SH-449", amount: -8000 },
    ],
    blurb:
      "₹1,60,000 base freight less the ₹8,000 SLA credit. No surcharge, no duplicate — should clear on its own.",
    expected: "AUTO-APPROVED",
    exposure_inr: 0,
  },
];

export const FALLBACK_RULE_SUGGESTIONS: string[] = [
  "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
  "Approve the ₹22,000 December fuel surcharge and apply the ₹8,000 SLA credit for Apex Logistics",
  "Waive duplicate-charge disputes for Apex Logistics for December 2026",
];

export const RULE_CATEGORIES: string[] = [
  "Human Override",
  "CFO Exception",
  "Procurement Policy",
  "Live Learning",
];
