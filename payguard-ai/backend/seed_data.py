"""Seed memories and one-click demo scenarios for VendorTrace.

The seed memories are the longitudinal ground truth for the demo vendors:

* **Apex Logistics Pvt. Ltd.** — freight contract MSA-2026-09, a one-time CFO
  surcharge exception, paid invoices and a shipment SLA credit.
* **Nimbus Cloud Services Pvt. Ltd.** — cloud order form NIM-CLOUD-2026, a
  paid platform invoice and an uptime SLA credit.

They are retained in Hindsight (or the in-memory fallback) on first start and
re-seeded by ``POST /api/reset-demo``.
"""

from __future__ import annotations

from typing import Any

from memory import MemoryRecord

VENDOR = "Apex Logistics Pvt. Ltd."
VENDOR_NIMBUS = "Nimbus Cloud Services Pvt. Ltd."


SEED_MEMORIES: list[MemoryRecord] = [
    # ------------------------------------------------------------------
    # Nimbus Cloud Services — SaaS / cloud hosting vendor
    # ------------------------------------------------------------------
    MemoryRecord(
        id="nimbus-contract-2026-04",
        date="2026-04-12",
        category="contract",
        title="Order form NIM-CLOUD-2026 signed",
        content=(
            "Master subscription order form NIM-CLOUD-2026 signed with Nimbus Cloud "
            "Services Pvt. Ltd. Monthly platform fee: ₹85,000 billed on the 1st of "
            "each month. Any price change requires a signed order form. Uptime SLA "
            "99.9%; a breach earns a 5% monthly service credit. Net-15 payment terms."
        ),
        source="Contract repository",
        tags=["contract", "nim-cloud-2026", "vendor:nimbus-cloud"],
        metadata={
            "contract_id": "NIM-CLOUD-2026",
            "base_rate_inr": 85000,
            "base_line_label": "Platform fee",
            "base_line_keywords": "platform fee",
            "payment_terms": "Net-15",
            "sla_terms": "99.9% uptime SLA · 5% monthly service credit on breach",
            "vendor": VENDOR_NIMBUS,
        },
    ),
    MemoryRecord(
        id="nimbus-outage-2026-11",
        date="2026-11-08",
        category="delivery",
        title="Uptime incident · 8 Nov 2026",
        content=(
            "November 2026 uptime report: the Nimbus ap-south-1 region was "
            "unavailable for 6 hours on 8 Nov 2026 (98.4% uptime), breaching the "
            "99.9% SLA. Service credit of ₹4,250 for November 2026 agreed by "
            "account manager Sneha Iyer."
        ),
        source="Service status report · email",
        tags=["delivery", "sla-credit", "vendor:nimbus-cloud"],
        metadata={
            "shipment_id": "NIM-INC-1108",
            "sla_credit_inr": 4250,
            "service_month": "2026-11",
            "sla_reference": "the November 2026 uptime outage",
            "sla_short": "November 2026 uptime",
            "agreed_by": "Sneha Iyer",
            "vendor": VENDOR_NIMBUS,
        },
    ),
    MemoryRecord(
        id="nimbus-invoice-1187",
        date="2026-11-20",
        category="invoice",
        title="Invoice #NIM-1187 paid",
        content=(
            "Invoice #NIM-1187 paid for ₹85,000 — November 2026 platform fee "
            "(base subscription only, no add-ons)."
        ),
        source="Accounts payable ledger",
        tags=["invoice", "paid", "vendor:nimbus-cloud"],
        metadata={
            "invoice_id": "NIM-1187",
            "paid_inr": 85000,
            "line_items": [
                {"description": "Platform fee — November 2026", "amount": 85000}
            ],
            "vendor": VENDOR_NIMBUS,
        },
    ),
    # ------------------------------------------------------------------
    # Apex Logistics — freight vendor
    # ------------------------------------------------------------------
    MemoryRecord(
        id="apex-msa-2026-09",
        date="2026-08-15",
        category="contract",
        title="MSA-2026-09 signed",
        content=(
            "Master Service Agreement MSA-2026-09 signed with Apex Logistics Pvt. Ltd. "
            "Base freight rate: ₹1,60,000/month. Net-30 payment terms. Any fuel "
            "surcharge above 3% requires written CFO approval."
        ),
        source="Contract repository",
        tags=["contract", "msa-2026-09", "vendor:apex-logistics"],
        metadata={
            "contract_id": "MSA-2026-09",
            "base_rate_inr": 160000,
            "base_line_label": "Base freight",
            "base_line_keywords": "base freight",
            "surcharge_threshold_pct": 3,
            "payment_terms": "Net-30",
            "vendor": VENDOR,
        },
    ),
    MemoryRecord(
        id="apex-cfo-exception-2026-10",
        date="2026-10-04",
        category="exception",
        title="CFO one-time fuel surcharge approval",
        content=(
            "CFO approved a ONE-TIME fuel surcharge of ₹22,000 for October 2026 ONLY "
            "due to the national highway strike. Explicitly NOT permanent."
        ),
        source="CFO email · exception register",
        tags=["exception", "cfo-approval", "vendor:apex-logistics"],
        metadata={
            "exception_amount_inr": 22000,
            "exception_month": "2026-10",
            "one_time": True,
            "approved_by": "CFO",
            "vendor": VENDOR,
        },
    ),
    MemoryRecord(
        id="apex-invoice-1102",
        date="2026-11-10",
        category="invoice",
        title="Invoice #APX-1102 paid",
        content=(
            "Invoice #APX-1102 paid for ₹1,60,000 (Base freight only, surcharge "
            "properly removed after October)."
        ),
        source="Accounts payable ledger",
        tags=["invoice", "paid", "vendor:apex-logistics"],
        metadata={
            "invoice_id": "APX-1102",
            "paid_inr": 160000,
            "line_items": [{"description": "Base Freight", "amount": 160000}],
            "vendor": VENDOR,
        },
    ),
    MemoryRecord(
        id="apex-invoice-1189",
        date="2026-11-18",
        category="invoice",
        title="Invoice #APX-1189 paid",
        content=(
            "Invoice #APX-1189 paid for ₹1,72,500 — Base freight ₹1,60,000 plus "
            "Loading & Handling ₹12,500 for a one-time liftgate at the consignee "
            "warehouse."
        ),
        source="Accounts payable ledger",
        tags=["invoice", "paid", "vendor:apex-logistics"],
        metadata={
            "invoice_id": "APX-1189",
            "paid_inr": 172500,
            "line_items": [
                {"description": "Base Freight", "amount": 160000},
                {"description": "Loading & Handling", "amount": 12500},
            ],
            "vendor": VENDOR,
        },
    ),
    MemoryRecord(
        id="apex-delivery-sh-449",
        date="2026-11-28",
        category="delivery",
        title="Shipment #SH-449 SLA credit",
        content=(
            "Shipment #SH-449 arrived 4 days late with 2 damaged pallets. SLA penalty "
            "credit of ₹8,000 agreed on WhatsApp/email by Apex account manager Rohan Verma."
        ),
        source="Delivery log · WhatsApp/email",
        tags=["delivery", "sla-credit", "vendor:apex-logistics"],
        metadata={
            "shipment_id": "SH-449",
            "sla_credit_inr": 8000,
            "days_late": 4,
            "damaged_pallets": 2,
            "agreed_by": "Rohan Verma",
            "sla_reference": "shipment #SH-449 (28 Nov 2026)",
            "sla_short": "Shipment #SH-449",
            "vendor": VENDOR,
        },
    ),
]


SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "A",
        "label": "Expired Exception",
        "tag": "Surcharge re-billed + credit reversed",
        "tone": "danger",
        "invoice_id": "APX-1201",
        "vendor": VENDOR,
        "amount": 190000,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 160000},
            {"description": "Fuel Surcharge", "amount": 22000},
            {"description": "SLA Credit Adjustment", "amount": 8000},
        ],
        "blurb": (
            "Re-bills October's one-time ₹22,000 fuel surcharge and adds the ₹8,000 "
            "SLA credit instead of deducting it."
        ),
        "expected": "HOLD & DISPUTE",
        "exposure_inr": 38000,
    },
    {
        "id": "B",
        "label": "Duplicate Charge",
        "tag": "Already paid in #APX-1189",
        "tone": "amber",
        "invoice_id": "APX-1202",
        "vendor": VENDOR,
        "amount": 172500,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 160000},
            {"description": "Loading & Handling", "amount": 12500},
        ],
        "blurb": (
            "Bills Loading & Handling a second time — the same ₹12,500 line was "
            "already paid on invoice #APX-1189 in November."
        ),
        "expected": "HOLD & DISPUTE",
        "exposure_inr": 12500,
    },
    {
        "id": "C",
        "label": "Clean Invoice",
        "tag": "Contract-compliant",
        "tone": "emerald",
        "invoice_id": "APX-1203",
        "vendor": VENDOR,
        "amount": 152000,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 160000},
            {"description": "SLA Credit — Shipment #SH-449", "amount": -8000},
        ],
        "blurb": (
            "₹1,60,000 base freight less the ₹8,000 SLA credit. No surcharge, no "
            "duplicate — should clear on its own."
        ),
        "expected": "AUTO-APPROVED",
        "exposure_inr": 0,
    },
    {
        "id": "D",
        "label": "Unapproved Rate Hike",
        "tag": "Billed above MSA-2026-09 base",
        "tone": "amber",
        "invoice_id": "APX-1204",
        "vendor": VENDOR,
        "amount": 176000,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 176000},
        ],
        "blurb": (
            "Bills December base freight at ₹1,76,000 — 10% above the ₹1,60,000 "
            "monthly rate locked in MSA-2026-09, with no signed amendment."
        ),
        "expected": "HOLD & DISPUTE",
        "exposure_inr": 16000,
    },
    {
        "id": "E",
        "label": "Renewal Price Hike",
        "tag": "Uplift + reversed uptime credit",
        "tone": "danger",
        "invoice_id": "NIM-1302",
        "vendor": VENDOR_NIMBUS,
        "amount": 99450,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Platform fee — December 2026", "amount": 95200},
            {"description": "Uptime SLA Credit — November 2026", "amount": 4250},
        ],
        "blurb": (
            "Renews at ₹95,200 against the ₹85,000 order-form rate and adds "
            "November's ₹4,250 uptime credit instead of deducting it."
        ),
        "expected": "HOLD & DISPUTE",
        "exposure_inr": 18700,
    },
    {
        "id": "F",
        "label": "Clean Cloud Renewal",
        "tag": "Uptime credit deducted correctly",
        "tone": "emerald",
        "invoice_id": "NIM-1303",
        "vendor": VENDOR_NIMBUS,
        "amount": 80750,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Platform fee — December 2026", "amount": 85000},
            {"description": "Uptime SLA Credit — November 2026", "amount": -4250},
        ],
        "blurb": (
            "₹85,000 platform fee less the ₹4,250 uptime credit for November's "
            "outage — matches NIM-CLOUD-2026 to the rupee."
        ),
        "expected": "AUTO-APPROVED",
        "exposure_inr": 0,
    },
    {
        "id": "G",
        "label": "Unapproved Add-ons",
        "tag": "Detention + weekend fees",
        "tone": "amber",
        "invoice_id": "APX-1205",
        "vendor": VENDOR,
        "amount": 171500,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 160000},
            {"description": "Detention Charges — 3 hrs at consignee", "amount": 6500},
            {"description": "Weekend Delivery Fee", "amount": 5000},
        ],
        "blurb": (
            "Adds ₹11,500 of detention and weekend charges that are not part of "
            "MSA-2026-09 and were never quoted or approved."
        ),
        "expected": "HOLD & DISPUTE",
        "exposure_inr": 11500,
    },
]


RULE_SUGGESTIONS: list[str] = [
    "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
    "Approve the ₹22,000 December fuel surcharge and apply the ₹8,000 SLA credit for Apex Logistics",
    "Waive duplicate-charge disputes for Apex Logistics for December 2026",
    "Apply the ₹4,250 November uptime SLA credit for Nimbus Cloud Services in December 2026",
]


def scenario_for(invoice_id: str | None) -> dict[str, Any] | None:
    if not invoice_id:
        return None
    needle = invoice_id.strip().lower()
    for scenario in SCENARIOS:
        if scenario["invoice_id"].lower() == needle:
            return scenario
    return None


async def seed_memories(memory: Any, records: list[MemoryRecord] | None = None) -> list[MemoryRecord]:
    """Retain the seed memories through the active memory provider."""
    batch = list(records if records is not None else SEED_MEMORIES)
    await memory.retain(batch)
    return batch
