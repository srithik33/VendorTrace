"""Seed memories and one-click demo scenarios for PayGuard AI.

The four seed memories are the longitudinal ground truth for Apex Logistics
Pvt. Ltd.  They are retained in Hindsight (or the in-memory fallback) on first
start and re-seeded by ``POST /api/reset-demo``.
"""

from __future__ import annotations

from typing import Any

from memory import MemoryRecord

VENDOR = "Apex Logistics Pvt. Ltd."


SEED_MEMORIES: list[MemoryRecord] = [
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
            "surcharge_threshold_pct": 3,
            "payment_terms": "Net-30",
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
        },
    ),
]


SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "A",
        "label": "The Killer Demo",
        "tag": "Expired surcharge + missing credit",
        "tone": "danger",
        "invoice_id": "APX-1201",
        "vendor": VENDOR,
        "amount": 190000,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 160000},
            {"description": "Fuel Surcharge — re-billed from October exception", "amount": 22000},
            {"description": "SLA Credit Adjustment — SH-449 (added instead of deducted)", "amount": 8000},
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
        "tag": "Already billed in #APX-1102",
        "tone": "amber",
        "invoice_id": "APX-1202",
        "vendor": VENDOR,
        "amount": 172500,
        "invoice_date": "2026-12-17",
        "line_items": [
            {"description": "Base Freight — December 2026", "amount": 160000},
            {"description": "Loading & Handling — already billed in #APX-1102", "amount": 12500},
        ],
        "blurb": (
            "Duplicates the ₹12,500 Loading & Handling line item that was already "
            "settled in invoice #APX-1102."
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
]


RULE_SUGGESTIONS: list[str] = [
    "Approve 5% peak-season surcharge for Apex Logistics in December 2026",
    "Approve the ₹22,000 December fuel surcharge and apply the ₹8,000 SLA credit for Apex Logistics",
    "Waive duplicate-charge disputes for Apex Logistics for December 2026",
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
