import type { Scenario } from "./types";

const APEX = "Apex Logistics Pvt. Ltd.";
const NIMBUS = "Nimbus Cloud Services Pvt. Ltd.";

export const FALLBACK_SCENARIOS: Scenario[] = [
  {
    id: "A",
    label: "Expired Exception",
    tag: "Surcharge re-billed + credit reversed",
    tone: "danger",
    invoice_id: "APX-1201",
    vendor: APEX,
    amount: 190000,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Base Freight — December 2026", amount: 160000 },
      { description: "Fuel Surcharge", amount: 22000 },
      { description: "SLA Credit Adjustment", amount: 8000 },
    ],
    blurb:
      "Re-bills October's one-time ₹22,000 fuel surcharge and adds the ₹8,000 SLA credit instead of deducting it.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 38000,
  },
  {
    id: "B",
    label: "Duplicate Charge",
    tag: "Already paid in #APX-1189",
    tone: "amber",
    invoice_id: "APX-1202",
    vendor: APEX,
    amount: 172500,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Base Freight — December 2026", amount: 160000 },
      { description: "Loading & Handling", amount: 12500 },
    ],
    blurb:
      "Bills Loading & Handling a second time — the same ₹12,500 line was already paid on invoice #APX-1189 in November.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 12500,
  },
  {
    id: "C",
    label: "Clean Invoice",
    tag: "Contract-compliant",
    tone: "emerald",
    invoice_id: "APX-1203",
    vendor: APEX,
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
  {
    id: "D",
    label: "Unapproved Rate Hike",
    tag: "Billed above MSA-2026-09 base",
    tone: "amber",
    invoice_id: "APX-1204",
    vendor: APEX,
    amount: 176000,
    invoice_date: "2026-12-17",
    line_items: [{ description: "Base Freight — December 2026", amount: 176000 }],
    blurb:
      "Bills December base freight at ₹1,76,000 — 10% above the ₹1,60,000 monthly rate locked in MSA-2026-09, with no signed amendment.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 16000,
  },
  {
    id: "E",
    label: "Renewal Price Hike",
    tag: "Uplift + reversed uptime credit",
    tone: "danger",
    invoice_id: "NIM-1302",
    vendor: NIMBUS,
    amount: 99450,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Platform fee — December 2026", amount: 95200 },
      { description: "Uptime SLA Credit — November 2026", amount: 4250 },
    ],
    blurb:
      "Renews at ₹95,200 against the ₹85,000 order-form rate and adds November's ₹4,250 uptime credit instead of deducting it.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 18700,
  },
  {
    id: "F",
    label: "Clean Cloud Renewal",
    tag: "Uptime credit deducted correctly",
    tone: "emerald",
    invoice_id: "NIM-1303",
    vendor: NIMBUS,
    amount: 80750,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Platform fee — December 2026", amount: 85000 },
      { description: "Uptime SLA Credit — November 2026", amount: -4250 },
    ],
    blurb:
      "₹85,000 platform fee less the ₹4,250 uptime credit for November's outage — matches NIM-CLOUD-2026 to the rupee.",
    expected: "AUTO-APPROVED",
    exposure_inr: 0,
  },
  {
    id: "G",
    label: "Unapproved Add-ons",
    tag: "Detention + weekend fees",
    tone: "amber",
    invoice_id: "APX-1205",
    vendor: APEX,
    amount: 171500,
    invoice_date: "2026-12-17",
    line_items: [
      { description: "Base Freight — December 2026", amount: 160000 },
      { description: "Detention Charges — 3 hrs at consignee", amount: 6500 },
      { description: "Weekend Delivery Fee", amount: 5000 },
    ],
    blurb:
      "Adds ₹11,500 of detention and weekend charges that are not part of MSA-2026-09 and were never quoted or approved.",
    expected: "HOLD & DISPUTE",
    exposure_inr: 11500,
  },
];

export const FALLBACK_RULE_SUGGESTIONS: string[] = [
  "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
  "Approve the ₹22,000 December fuel surcharge and apply the ₹8,000 SLA credit for Apex Logistics",
  "Waive duplicate-charge disputes for Apex Logistics for December 2026",
  "Apply the ₹4,250 November uptime SLA credit for Nimbus Cloud Services in December 2026",
];

export const RULE_CATEGORIES: string[] = [
  "Human Override",
  "CFO Exception",
  "Procurement Policy",
  "Live Learning",
];
