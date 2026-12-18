"""Decision engine + optional Groq orchestration for VendorTrace.

The deterministic policy engine does the contract arithmetic (base rate,
exception expiry, SLA credit direction, duplicate lines and learned rules) so
the demo verdicts are reproducible.  When ``GROQ_API_KEY`` is configured,
Groq receives the recalled memories + policy assessment and executes the
structured tool calls, writes the reasoning and (optionally) the dispute email.
If Groq is unavailable or returns invalid output, the policy engine's output is
used unchanged.
"""

from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from config import Settings
from memory import VENDOR_NAME, slugify

MONTHS = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}

KNOWN_DATES = {
    "apex-msa-2026-09": "2026-08-15",
    "apex-cfo-exception-2026-10": "2026-10-04",
    "apex-invoice-1102": "2026-11-10",
    "apex-invoice-1189": "2026-11-18",
    "apex-delivery-sh-449": "2026-11-28",
    "nimbus-contract-2026-04": "2026-04-12",
    "nimbus-outage-2026-11": "2026-11-08",
    "nimbus-invoice-1187": "2026-11-20",
}


def vendor_slug(vendor: str) -> str:
    """Stable short slug for a vendor (used to scope learned rules)."""
    lower = str(vendor or "").lower()
    if "nimbus" in lower:
        return "nimbus-cloud"
    if "apex" in lower:
        return "apex-logistics"
    return slugify(str(vendor or ""))


def _as_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(str(value).replace(",", ""))
    except (TypeError, ValueError):
        return None


def _day_label(date_iso: Any) -> str:
    text = str(date_iso or "")[:10]
    try:
        dt = datetime.strptime(text, "%Y-%m-%d")
    except ValueError:
        return text
    return f"{dt.day} {dt.strftime('%b')} {dt.year}"


# ---------------------------------------------------------------------------
# Formatting helpers
# ---------------------------------------------------------------------------


def inr(value: float | int) -> str:
    """Indian digit grouping: 160000 -> 1,60,000."""
    n = int(round(float(value or 0)))
    sign = "-" if n < 0 else ""
    digits = str(abs(n))
    if len(digits) <= 3:
        return sign + digits
    last3 = digits[-3:]
    rest = digits[:-3]
    groups: list[str] = []
    while len(rest) > 2:
        groups.insert(0, rest[-2:])
        rest = rest[:-2]
    if rest:
        groups.insert(0, rest)
    return sign + ",".join(groups) + "," + last3


def month_label(month: str | None) -> str:
    if not month or len(month) < 7:
        return "the approval period"
    try:
        year, mm = month.split("-")[:2]
        name = next((k for k, v in MONTHS.items() if v == int(mm)), mm)
        return f"{name.capitalize()} {year}"
    except Exception:
        return str(month)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Input normalisation
# ---------------------------------------------------------------------------


def normalize_line_items(raw: Any) -> list[dict[str, Any]]:
    if raw is None:
        return []
    if isinstance(raw, str):
        return _parse_line_string(raw)
    if isinstance(raw, list):
        out: list[dict[str, Any]] = []
        for item in raw:
            if isinstance(item, str):
                out.extend(_parse_line_string(item))
                continue
            if hasattr(item, "model_dump"):
                item = item.model_dump()
            if isinstance(item, dict):
                desc = str(
                    item.get("description")
                    or item.get("name")
                    or item.get("label")
                    or "Line item"
                ).strip()
                amount = item.get("amount")
                if amount is None:
                    amount = item.get("total", item.get("value"))
                if amount is None and item.get("quantity") is not None and item.get("unit_price") is not None:
                    amount = float(item["quantity"]) * float(item["unit_price"])
                try:
                    amount_value = float(amount or 0)
                except (TypeError, ValueError):
                    amount_value = 0.0
                out.append({"description": desc, "amount": amount_value})
        return out
    return []


def _parse_line_string(raw: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        match = re.match(
            r"^(.*?)[\s|:–—\-]+(?:₹|rs\.?)?\s*(-?[\d,]+(?:\.\d+)?)\s*$",
            line,
            re.I,
        )
        if match:
            desc = match.group(1).strip(" |:–—-")
            amount = float(match.group(2).replace(",", ""))
            out.append({"description": desc or "Line item", "amount": amount})
        else:
            out.append({"description": line, "amount": 0.0})
    return out


def parse_month(text: str, default_year: str = "2026") -> str | None:
    match = re.search(
        r"(january|february|march|april|may|june|july|august|september|october|november|december)\s*(\d{4})?",
        text,
        re.I,
    )
    if not match:
        return None
    month = MONTHS[match.group(1).lower()]
    year = match.group(2) or default_year
    return f"{year}-{month:02d}"


def _is_surcharge(description: str) -> bool:
    text = description.lower()
    return "surcharge" in text or "fuel" in text


def _is_credit(description: str) -> bool:
    text = description.lower()
    return (("sla" in text or "uptime" in text) and ("credit" in text or "adjust" in text or "penalty" in text)) or (
        "credit" in text and ("sla" in text or "uptime" in text)
    )


def _is_duplicate_line(description: str) -> bool:
    text = description.lower()
    return "loading" in text or "handling" in text


def _is_base_charge(description: str, contract: dict[str, Any] | None) -> bool:
    if not contract:
        return False
    text = description.lower()
    keywords = [
        keyword.strip()
        for keyword in re.split(r"[,;/]", str(contract.get("base_keywords") or "").lower())
        if keyword.strip()
    ]
    if any(keyword in text for keyword in keywords):
        return True
    return "base" in text and ("freight" in text or "fee" in text or "charge" in text)


def _similar(a: str, b: str) -> bool:
    ta = {t for t in re.findall(r"[a-z]+", a.lower()) if len(t) > 2}
    tb = {t for t in re.findall(r"[a-z]+", b.lower()) if len(t) > 2}
    return bool(ta and tb and len(ta & tb) / max(len(ta), len(tb)) >= 0.5)


# ---------------------------------------------------------------------------
# Rule parsing
# ---------------------------------------------------------------------------


def parse_rule_text(
    text: str, category: str = "Human Override", today: str = "2026-12-17"
) -> dict[str, Any]:
    lower = text.lower()
    default_year = (today or "2026")[:4]
    month = parse_month(lower, default_year)
    effects: list[dict[str, Any]] = []
    if "nimbus" in lower:
        vendor = "nimbus-cloud"
    elif "apex" in lower:
        vendor = "apex-logistics"
    else:
        vendor = None

    approves = any(word in lower for word in ("approve", "allow", "waive", "permit", "accept"))
    if "surcharge" in lower and approves:
        percent = re.search(r"(\d+(?:\.\d+)?)\s*%", lower)
        amount = re.search(r"₹\s*([\d,]+(?:\.\d+)?)", lower)
        if percent:
            effects.append(
                {
                    "type": "surcharge_allowance",
                    "percent": float(percent.group(1)),
                    "month": month,
                }
            )
        elif amount:
            effects.append(
                {
                    "type": "surcharge_allowance",
                    "amount_inr": float(amount.group(1).replace(",", "")),
                    "month": month,
                }
            )

    if "sla" in lower and "credit" in lower:
        if any(word in lower for word in ("waive", "ignore", "remove")):
            effects.append({"type": "credit_waiver"})
        elif any(word in lower for word in ("apply", "enforce", "deduct")):
            effects.append({"type": "credit_application"})

    if "duplicate" in lower and any(word in lower for word in ("waive", "allow", "approve")):
        effects.append({"type": "duplicate_waiver"})

    if not effects:
        effects.append({"type": "note"})

    return {
        "text": text,
        "category": category,
        "vendor": vendor,
        "month": month,
        "effects": effects,
        "type": effects[0]["type"],
    }


def extract_rules(records: list[dict[str, Any]], today: str) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for rec in records:
        meta = rec.get("metadata") or {}
        is_rule = str(rec.get("category", "")).lower() == "rule" or (
            isinstance(meta, dict) and meta.get("record_type") == "override-rule"
        )
        if not is_rule:
            continue
        rule = meta.get("rule") if isinstance(meta, dict) else None
        if isinstance(rule, str):
            try:
                rule = json.loads(rule)
            except Exception:
                rule = None
        if not isinstance(rule, dict):
            rule = None
        if rule is None:
            rule = parse_rule_text(str(rec.get("content", "")), "Human Override", today)
        rule = dict(rule)
        if not rule.get("effects"):
            rule["effects"] = [{"type": rule.get("type", "note")}]
        rule["memory_id"] = rec.get("id")
        rule["date"] = rec.get("date")
        rule["text"] = rule.get("text") or rec.get("content", "")
        out.append(rule)
    return out


# ---------------------------------------------------------------------------
# Memory fact extraction
# ---------------------------------------------------------------------------


def _text_of(record: dict[str, Any]) -> str:
    return f"{record.get('title', '')}. {record.get('content', '')}"


def _meta_of(record: dict[str, Any]) -> dict[str, Any]:
    meta = record.get("metadata")
    return meta if isinstance(meta, dict) else {}


def extract_contract(records: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Extract the vendor's active contract terms from recalled memories."""
    rec: dict[str, Any] | None = None
    for candidate in records:
        if str(candidate.get("category", "")).lower() == "contract":
            rec = candidate
            break
    if rec is None:
        for candidate in records:
            text = _text_of(candidate).lower()
            if any(
                phrase in text
                for phrase in ("base freight rate", "monthly platform fee", "master service agreement", "order form")
            ):
                rec = candidate
                break
    if rec is None:
        return None
    text = _text_of(rec)
    meta = _meta_of(rec)
    base = _as_float(meta.get("base_rate_inr"))
    if base is None:
        match = re.search(
            r"(?:base freight rate|monthly platform fee|platform fee|monthly fee|base rate)[^0-9]{0,28}(?:₹|rs\.?)?\s*([\d,]+)",
            text,
            re.I,
        )
        if match:
            base = _as_float(match.group(1))
    if not base or base <= 0:
        return None

    threshold = _as_float(meta.get("surcharge_threshold_pct"))
    if threshold is None:
        match = re.search(r"above\s*(\d+(?:\.\d+)?)\s*%", text, re.I)
        if match:
            threshold = float(match.group(1))

    contract_label = str(meta.get("contract_id") or "").strip()
    if not contract_label:
        match = re.search(r"\b([A-Z]{2,}(?:-[A-Z0-9]+){1,3})\b", text)
        contract_label = match.group(1) if match else "Vendor contract"

    payment_terms = str(meta.get("payment_terms") or "").strip()
    if not payment_terms:
        match = re.search(r"\b(Net-\d+)\b", text, re.I)
        payment_terms = match.group(1) if match else ""

    base_label = str(meta.get("base_line_label") or "").strip()
    if not base_label:
        base_label = "Base freight" if "freight" in text.lower() else "Base charges"
    base_keywords = str(meta.get("base_line_keywords") or base_label).strip()

    return {
        "memory_id": rec.get("id"),
        "contract_label": contract_label,
        "base_rate_inr": float(base),
        "surcharge_threshold_pct": threshold,
        "base_label": base_label,
        "base_keywords": base_keywords,
        "payment_terms": payment_terms,
        "sla_terms": str(meta.get("sla_terms") or "").strip(),
        "date": rec.get("date"),
    }


def extract_exception(records: list[dict[str, Any]]) -> tuple[dict[str, Any] | None, str | None]:
    for rec in records:
        text = _text_of(rec)
        lower = text.lower()
        meta = _meta_of(rec)
        is_exception = (
            str(rec.get("category", "")).lower() == "exception"
            or str(meta.get("one_time", "")).lower() == "true"
            or "one-time" in lower
            or "one time" in lower
        )
        if not is_exception:
            continue
        amount: float | None = None
        if meta.get("exception_amount_inr") is not None:
            try:
                amount = float(meta["exception_amount_inr"])
            except (TypeError, ValueError):
                amount = None
        if amount is None:
            match = re.search(r"₹\s*([\d,]+)", text)
            if match:
                amount = float(match.group(1).replace(",", ""))
        month = meta.get("exception_month") if isinstance(meta, dict) else None
        if not month:
            month = parse_month(text, "2026")
        if amount is not None:
            return {
                "amount": amount,
                "month": month,
                "date": rec.get("date"),
                "text": text,
            }, rec.get("id")
    return None, None


def extract_sla_credit(records: list[dict[str, Any]]) -> tuple[float | None, str | None, dict[str, Any] | None]:
    for rec in records:
        text = _text_of(rec)
        meta = _meta_of(rec)
        amount: float | None = None
        if meta.get("sla_credit_inr") is not None:
            try:
                amount = float(meta["sla_credit_inr"])
            except (TypeError, ValueError):
                amount = None
        if amount is None:
            match = re.search(r"SLA penalty credit of\s*₹\s*([\d,]+)", text, re.I)
            if match:
                amount = float(match.group(1).replace(",", ""))
        if amount is None and (str(rec.get("category", "")).lower() == "delivery" and "sla" in text.lower()):
            match = re.search(r"₹\s*([\d,]+)", text)
            if match:
                amount = float(match.group(1).replace(",", ""))
        if amount is not None:
            return amount, rec.get("id"), {
                "date": rec.get("date"),
                "shipment_id": meta.get("shipment_id"),
                "sla_reference": meta.get("sla_reference"),
                "sla_short": meta.get("sla_short"),
                "text": text,
            }
    return None, None, None


def extract_paid_invoices(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for rec in records:
        text = _text_of(rec)
        meta = _meta_of(rec)
        invoice_id = meta.get("invoice_id")
        amount = meta.get("paid_inr")
        if not invoice_id:
            match = re.search(r"Invoice #([A-Za-z0-9-]+)\s+paid for\s+₹\s*([\d,]+)", text, re.I)
            if match:
                invoice_id = match.group(1)
                amount = float(match.group(2).replace(",", ""))
        if invoice_id:
            line_items = meta.get("line_items") if isinstance(meta.get("line_items"), list) else []
            out.append(
                {
                    "invoice_id": str(invoice_id),
                    "amount": float(amount) if amount is not None else None,
                    "line_items": line_items,
                    "memory_id": rec.get("id"),
                    "date": rec.get("date"),
                }
            )
    return out


# ---------------------------------------------------------------------------
# Policy analysis
# ---------------------------------------------------------------------------


def analyze_invoice(
    invoice: dict[str, Any],
    records: list[dict[str, Any]],
    today: str,
    scenario: dict[str, Any] | None = None,
    reflect_text: str | None = None,
) -> dict[str, Any]:
    vendor = str(invoice.get("vendor") or VENDOR_NAME)
    invoice_slug = vendor_slug(vendor)
    amount = float(invoice.get("amount") or 0)
    invoice_date = str(invoice.get("invoice_date") or today)[:10]
    month = invoice_date[:7]
    scenario_id = scenario.get("id") if scenario else None
    notes = str(invoice.get("notes") or "").lower()

    line_items = normalize_line_items(invoice.get("line_items"))
    if not line_items and scenario:
        line_items = normalize_line_items(scenario.get("line_items"))
    if not line_items:
        line_items = [{"description": "Invoice total", "amount": amount}]
    line_sum = sum(float(item["amount"]) for item in line_items)

    # --- Contract + history facts ---------------------------------------
    contract = extract_contract(records)
    has_contract = contract is not None
    contract_label = str(contract["contract_label"]) if contract else None
    contract_memory_id = contract.get("memory_id") if contract else None
    base: float = float(contract["base_rate_inr"]) if contract else 0.0
    threshold = contract.get("surcharge_threshold_pct") if contract else None
    base_label = str(contract["base_label"]) if contract else "Base charges"
    payment_terms = str(contract.get("payment_terms") or "") if contract else ""

    exception, exception_id = extract_exception(records) if has_contract else (None, None)
    sla_credit, sla_id, sla_fact = extract_sla_credit(records) if has_contract else (None, None, None)
    paid_invoices = extract_paid_invoices(records) if has_contract else []
    rules = extract_rules(records, today)

    # --- Line item classification ---------------------------------------
    surcharge_lines = [item for item in line_items if _is_surcharge(item["description"])]
    surcharge = sum(max(0.0, float(item["amount"])) for item in surcharge_lines)
    credit_lines = [item for item in line_items if _is_credit(item["description"])]
    credit_line_total = sum(float(item["amount"]) for item in credit_lines)

    if has_contract:
        base_lines = [item for item in line_items if _is_base_charge(item["description"], contract)]
        if base_lines:
            billed_base = sum(float(item["amount"]) for item in base_lines)
        else:
            candidates = [
                item
                for item in line_items
                if not _is_surcharge(item["description"]) and not _is_credit(item["description"])
            ]
            billed_base = sum(max(0.0, float(item["amount"])) for item in candidates[:1])
    else:
        base_lines = [
            item
            for item in line_items
            if not _is_surcharge(item["description"])
            and not _is_credit(item["description"])
            and not _is_duplicate_line(item["description"])
        ]
        base = sum(float(item["amount"]) for item in base_lines) if base_lines else amount
        billed_base = base

    # --- Duplicates + unapproved add-ons --------------------------------
    duplicate_amount = 0.0
    duplicate_ref: str | None = None
    duplicate_id: str | None = None
    duplicate_labels: list[str] = []
    extra_lines: list[dict[str, Any]] = []
    if has_contract:
        for item in line_items:
            description = str(item["description"])
            line_amount = float(item["amount"])
            if (
                _is_base_charge(description, contract)
                or _is_surcharge(description)
                or _is_credit(description)
            ):
                continue
            if line_amount <= 0:
                extra_lines.append({"description": description, "amount": line_amount})
                continue
            matched: dict[str, Any] | None = None
            for paid in paid_invoices:
                for paid_line in paid.get("line_items", []):
                    paid_description = str(paid_line.get("description", ""))
                    paid_amount = _as_float(paid_line.get("amount")) or 0.0
                    if (
                        _is_base_charge(paid_description, contract)
                        or _is_surcharge(paid_description)
                        or _is_credit(paid_description)
                    ):
                        continue
                    if abs(paid_amount - line_amount) < 1 and _similar(paid_description, description):
                        matched = paid
                        break
                if matched:
                    break
            if matched:
                duplicate_amount += abs(line_amount)
                duplicate_labels.append(description)
                if duplicate_ref is None:
                    duplicate_ref = str(matched["invoice_id"])
                    duplicate_id = matched.get("memory_id")
            else:
                extra_lines.append({"description": description, "amount": line_amount})
    duplicate_label = duplicate_labels[0] if duplicate_labels else "Duplicate charge"
    duplicate_paid_date: str | None = None
    if duplicate_ref:
        paid_match = next(
            (p for p in paid_invoices if str(p["invoice_id"]).upper() == str(duplicate_ref).upper()),
            None,
        )
        if paid_match:
            duplicate_paid_date = paid_match.get("date")
            duplicate_id = duplicate_id or paid_match.get("memory_id")
    unapproved_inr = round(sum(max(0.0, float(item["amount"])) for item in extra_lines), 2)
    unapproved_base = round(max(0.0, billed_base - base), 2) if has_contract else 0.0

    # A rule only counts as "applied" (and is only cited as evidence) when it
    # actually touches something on this invoice: a billed surcharge, an SLA
    # credit in scope for this invoice, or a detected duplicate line.
    credit_relevant = bool(
        has_contract
        and sla_credit
        and (
            credit_lines
            or scenario_id in ("A", "C")
            or "sla" in notes
            or "credit" in notes
        )
    )
    allowed_rule = 0.0
    credit_rule: str | None = None
    duplicate_waiver = False
    applied_rules: list[dict[str, Any]] = []
    for rule in rules:
        rule_vendor = rule.get("vendor")
        if rule_vendor and invoice_slug and str(rule_vendor) != invoice_slug:
            continue
        effects = rule.get("effects") or [{"type": rule.get("type", "note")}]
        rule_applied = False
        for effect in effects:
            etype = effect.get("type")
            if etype == "surcharge_allowance":
                if surcharge <= 0:
                    continue
                rule_month = effect.get("month") or rule.get("month")
                if rule_month and str(rule_month)[:7] != month:
                    continue
                value = 0.0
                if effect.get("percent") is not None:
                    value = base * float(effect["percent"]) / 100.0
                elif effect.get("amount_inr") is not None:
                    value = float(effect["amount_inr"])
                if value > 0:
                    allowed_rule = max(allowed_rule, value)
                    rule_applied = True
            elif etype == "credit_application":
                if not credit_relevant:
                    continue
                credit_rule = "apply"
                rule_applied = True
            elif etype == "credit_waiver":
                if not credit_relevant:
                    continue
                credit_rule = "waive"
                rule_applied = True
            elif etype == "duplicate_waiver":
                if duplicate_amount <= 0:
                    continue
                duplicate_waiver = True
                rule_applied = True
        if rule_applied and rule not in applied_rules:
            applied_rules.append(rule)

    # --- Exceptions + allowance -----------------------------------------
    exception_allowed = 0.0
    exception_applies = bool(exception and exception.get("month") == month)
    if exception_applies and exception:
        exception_allowed = float(exception.get("amount") or 0.0)
    max_allowed = max(exception_allowed, allowed_rule)
    allowed_surcharge = min(surcharge, max_allowed) if surcharge > 0 else 0.0

    # --- SLA credit ------------------------------------------------------
    credit_applies = credit_relevant
    credit_expected = float(sla_credit or 0.0) if (credit_applies and credit_rule != "waive") else 0.0
    credit_direction_error = 0.0
    credit_correction = 0.0
    if credit_lines and credit_expected > 0 and credit_line_total > 0:
        credit_direction_error = credit_line_total + credit_expected
        if credit_rule == "apply":
            credit_correction = credit_direction_error

    sla_reference: str | None = None
    sla_short: str | None = None
    sla_date: str | None = None
    if sla_fact:
        sla_date = sla_fact.get("date")
        shipment = sla_fact.get("shipment_id")
        sla_reference = sla_fact.get("sla_reference")
        sla_short = sla_fact.get("sla_short")
        if not sla_reference:
            if shipment:
                sla_reference = (
                    f"shipment #{shipment} ({_day_label(sla_date)})"
                    if sla_date
                    else f"shipment #{shipment}"
                )
            else:
                sla_reference = "the agreed SLA credit"
        if not sla_short:
            sla_short = f"Shipment #{shipment}" if shipment else "SLA credit"

    # --- Contractual expected amount + variance -------------------------
    expected = base + allowed_surcharge - credit_expected
    if duplicate_waiver and duplicate_amount:
        expected += duplicate_amount
    adjusted_amount = amount - credit_correction
    arithmetic_gap = amount - line_sum
    variance = adjusted_amount - expected
    if arithmetic_gap > 1:
        variance += arithmetic_gap
    variance = round(variance, 2)
    expected = round(expected, 2)
    adjusted_amount = round(adjusted_amount, 2)

    has_history = bool(records)
    if not has_contract:
        if not has_history:
            decision = "approve" if abs(variance) <= 500 else "hold"
            if decision == "approve":
                variance = 0.0
                expected = adjusted_amount
            confidence = 72 if decision == "approve" else 80
        elif variance > 500:
            decision = "hold"
            confidence = 86
        else:
            decision = "approve"
            confidence = 78
    elif variance > 500:
        decision = "hold"
        confidence = 96
    elif variance < -500:
        decision = "approve"
        confidence = 90
    else:
        decision = "approve"
        confidence = 98

    saved = max(0.0, variance) if decision == "hold" else 0.0

    contract_terms: str | None = None
    if has_contract and contract:
        term_parts = [f"₹{inr(base)}/month"]
        if payment_terms:
            term_parts.append(payment_terms)
        if threshold:
            term_parts.append(f"any surcharge above {threshold:g}% needs written CFO approval")
        if contract.get("sla_terms"):
            term_parts.append(str(contract["sla_terms"]))
        contract_terms = " · ".join(term_parts)

    # --- Findings --------------------------------------------------------
    findings: list[dict[str, Any]] = []
    if has_contract:
        base_note = f"{contract_label} base rate ₹{inr(base)}/month"
        if threshold:
            base_note += f" · surcharge above {threshold:g}% needs CFO approval"
        findings.append(
            {
                "tone": "neutral",
                "label": base_note,
                "amount_inr": round(base, 2),
                "memory_id": contract_memory_id,
            }
        )
        if unapproved_base > 1:
            findings.append(
                {
                    "tone": "danger",
                    "label": (
                        f"{base_label} billed at ₹{inr(billed_base)} — ₹{inr(unapproved_base)} "
                        f"above the {contract_label} rate of ₹{inr(base)}/month"
                    ),
                    "amount_inr": round(unapproved_base, 2),
                    "memory_id": contract_memory_id,
                }
            )
        if surcharge > 0:
            if surcharge > allowed_surcharge:
                reason = (
                    f"{month_label(exception.get('month'))}-only exception expired"
                    if exception and not exception_applies
                    else "no written approval on file"
                )
                findings.append(
                    {
                        "tone": "danger",
                        "label": f"Fuel surcharge ₹{inr(surcharge)} not covered — {reason}",
                        "amount_inr": round(surcharge - allowed_surcharge, 2),
                        "memory_id": exception_id,
                    }
                )
            else:
                source = (
                    f"learned rule: {inr(allowed_rule)} allowed"
                    if allowed_rule >= exception_allowed and allowed_rule > 0
                    else f"one-time exception for {month_label(exception.get('month'))}"
                )
                findings.append(
                    {
                        "tone": "success",
                        "label": f"Fuel surcharge ₹{inr(surcharge)} covered — {source}",
                        "amount_inr": round(surcharge, 2),
                        "memory_id": exception_id,
                    }
                )
        elif allowed_rule > 0 and surcharge_lines:
            findings.append(
                {
                    "tone": "info",
                    "label": f"Learned rule allows up to ₹{inr(allowed_rule)} of surcharge for {month_name_of(month)}",
                    "amount_inr": round(allowed_rule, 2),
                    "memory_id": applied_rules[0].get("memory_id") if applied_rules else None,
                }
            )

        if credit_lines:
            if credit_line_total > 0 and credit_expected > 0 and not credit_correction:
                swing = credit_line_total + credit_expected
                findings.append(
                    {
                        "tone": "danger",
                        "label": f"SLA credit ₹{inr(credit_expected)} added instead of deducted (₹{inr(swing)} swing)",
                        "amount_inr": round(swing, 2),
                        "memory_id": sla_id,
                    }
                )
            elif credit_line_total < 0:
                if abs(abs(credit_line_total) - (credit_expected or abs(credit_line_total))) <= 1:
                    findings.append(
                        {
                            "tone": "success",
                            "label": f"SLA credit ₹{inr(abs(credit_line_total))} applied correctly",
                            "amount_inr": round(abs(credit_line_total), 2),
                            "memory_id": sla_id,
                        }
                    )
                else:
                    findings.append(
                        {
                            "tone": "warning",
                            "label": f"SLA credit should be ₹{inr(credit_expected or 0)}; invoice deducts ₹{inr(abs(credit_line_total))}",
                            "amount_inr": round(abs(abs(credit_line_total) - (credit_expected or 0)), 2),
                            "memory_id": sla_id,
                        }
                    )
            elif credit_line_total > 0:
                findings.append(
                    {
                        "tone": "warning",
                        "label": f"Unverified SLA credit line of ₹{inr(credit_line_total)} added to the invoice",
                        "amount_inr": round(credit_line_total, 2),
                        "memory_id": sla_id,
                    }
                )
        elif credit_expected > 0:
            findings.append(
                {
                    "tone": "warning",
                    "label": f"SLA credit ₹{inr(credit_expected)} not reflected on this invoice",
                    "amount_inr": round(credit_expected, 2),
                    "memory_id": sla_id,
                }
            )
        if credit_correction > 0:
            findings.append(
                {
                    "tone": "info",
                    "label": f"Learned rule corrected the SLA credit direction on invoice #{invoice.get('invoice_id', '')}",
                    "amount_inr": round(credit_correction, 2),
                    "memory_id": applied_rules[0].get("memory_id") if applied_rules else None,
                }
            )

        if duplicate_amount > 0 and not duplicate_waiver:
            findings.append(
                {
                    "tone": "danger",
                    "label": f"Duplicate {duplicate_label} ₹{inr(duplicate_amount)} already billed in #{duplicate_ref}",
                    "amount_inr": round(duplicate_amount, 2),
                    "memory_id": duplicate_id,
                }
            )
        elif duplicate_amount > 0 and duplicate_waiver:
            findings.append(
                {
                    "tone": "info",
                    "label": f"Learned override allows the ₹{inr(duplicate_amount)} {duplicate_label} charge this month",
                    "amount_inr": round(duplicate_amount, 2),
                    "memory_id": duplicate_id,
                }
            )

        for extra in extra_lines:
            extra_amount = float(extra["amount"])
            if extra_amount <= 0:
                continue
            findings.append(
                {
                    "tone": "danger",
                    "label": f"{extra['description']} ₹{inr(extra_amount)} is not covered by {contract_label}",
                    "amount_inr": round(extra_amount, 2),
                    "memory_id": contract_memory_id,
                }
            )

        for rule in applied_rules:
            findings.append(
                {
                    "tone": "info",
                    "label": f"Learned rule applied: “{str(rule.get('text', ''))[:140]}”",
                    "amount_inr": round(allowed_rule, 2),
                    "memory_id": rule.get("memory_id"),
                }
            )
        if arithmetic_gap > 1:
            findings.append(
                {
                    "tone": "warning",
                    "label": f"Invoice total exceeds its line items by ₹{inr(arithmetic_gap)}",
                    "amount_inr": round(arithmetic_gap, 2),
                    "memory_id": None,
                }
            )
    else:
        findings.append(
            {
                "tone": "success" if decision == "approve" else "warning",
                "label": (
                    "Invoice arithmetic is consistent; no adverse vendor history recalled"
                    if decision == "approve"
                    else f"Variance of ₹{inr(variance)} exceeds tolerance"
                ),
                "amount_inr": round(abs(variance), 2),
                "memory_id": None,
            }
        )

    # --- Evidence --------------------------------------------------------
    evidence_ids: list[str] = []

    def cite(record_id: str | None) -> None:
        if record_id and record_id not in evidence_ids:
            evidence_ids.append(record_id)

    if has_contract:
        cite(contract_memory_id)
        if surcharge > 0:
            cite(exception_id)
        if credit_expected > 0 or credit_lines or credit_rule:
            cite(sla_id)
        if duplicate_amount > 0 or duplicate_ref:
            cite(duplicate_id)
        for rule in applied_rules:
            cite(rule.get("memory_id"))
    else:
        for rec in records[:3]:
            cite(rec.get("id"))

    date_by_id = {str(r.get("id")): str(r.get("date")) for r in records if r.get("id")}
    for record_id, date in KNOWN_DATES.items():
        date_by_id.setdefault(record_id, date)
    evidence_dates = sorted({date_by_id[i] for i in evidence_ids if date_by_id.get(i)})

    # --- Narrative -------------------------------------------------------
    month_name = month_label(month)
    parts: list[str] = []
    if has_contract:
        contract_part = (
            f"{contract_label} sets a ₹{inr(base)} monthly {base_label.lower()}"
            + (
                f" and requires written CFO approval for any fuel surcharge above {threshold:g}%"
                if threshold
                else ""
            )
            + (f" on {payment_terms} terms" if payment_terms else "")
            + "."
        )
        parts.append(contract_part)
        if unapproved_base > 1:
            parts.append(
                f"Invoice #{invoice.get('invoice_id', '')} bills {base_label.lower()} at ₹{inr(billed_base)}, "
                f"₹{inr(unapproved_base)} above the contracted ₹{inr(base)} per month."
            )
        if surcharge > 0:
            if surcharge > allowed_surcharge:
                if exception and not exception_applies:
                    parts.append(
                        f"The only approval on file is a one-time ₹{inr(exception.get('amount', 0))} exception for "
                        f"{month_label(exception.get('month'))}; invoice #{invoice.get('invoice_id', '')} is dated "
                        f"{invoice_date} and re-bills ₹{inr(surcharge)}."
                    )
                elif exception_applies:
                    parts.append(
                        f"The ₹{inr(surcharge)} surcharge exceeds the approved exception amount of ₹{inr(exception.get('amount', 0))}."
                    )
                else:
                    parts.append(
                        f"The ₹{inr(surcharge)} fuel surcharge has no written CFO approval for {month_name}."
                    )
            else:
                if allowed_rule >= exception_allowed and allowed_rule > 0:
                    parts.append(f"A learned override allows up to ₹{inr(allowed_rule)} of surcharge for {month_name}.")
                else:
                    parts.append(f"The ₹{inr(surcharge)} fuel surcharge is covered for {month_name}.")
        elif allowed_rule > 0 and surcharge_lines:
            parts.append(f"A learned override allows up to ₹{inr(allowed_rule)} of surcharge for {month_name}.")

        if credit_lines:
            if credit_line_total > 0 and credit_expected > 0:
                if credit_correction > 0:
                    parts.append(
                        f"Under the learned SLA-credit rule, the ₹{inr(credit_expected)} credit was corrected from an addition to a deduction."
                    )
                else:
                    parts.append(
                        f"The ₹{inr(credit_expected)} SLA credit for {sla_reference or 'the agreed SLA breach'} is missing — "
                        f"the invoice adds ₹{inr(credit_line_total)} instead of deducting it."
                    )
            elif credit_line_total < 0:
                parts.append(
                    f"The ₹{inr(abs(credit_line_total))} SLA credit for {sla_reference or 'the agreed SLA breach'} is correctly deducted."
                )
        elif credit_expected > 0:
            parts.append(
                f"The ₹{inr(credit_expected)} SLA credit for {sla_reference or 'the agreed SLA breach'} is not reflected on this invoice."
            )

        positive_extras = [item for item in extra_lines if float(item["amount"]) > 0]
        if positive_extras:
            listed = "; ".join(
                f"{item['description']} ₹{inr(float(item['amount']))}" for item in positive_extras
            )
            verb = "is" if len(positive_extras) == 1 else "are"
            parts.append(f"The invoice also adds {listed}, which {verb} not covered by {contract_label}.")

        if duplicate_amount > 0:
            paid_on = f" on {_day_label(duplicate_paid_date)}" if duplicate_paid_date else ""
            parts.append(
                f"The ₹{inr(duplicate_amount)} {duplicate_label} charge duplicates what was already paid in invoice #{duplicate_ref}{paid_on}."
            )

        if duplicate_waiver:
            parts.append(f"A learned override allows the {duplicate_label} charge for this month.")

        if applied_rules:
            names = "; ".join(f"“{str(rule.get('text', ''))[:100]}”" for rule in applied_rules)
            parts.append(f"Human override rule applied: {names}.")
    else:
        parts.append(
            f"No contract, exception, invoice or delivery history was recalled for {vendor}; "
            "the invoice is checked on arithmetic alone."
        )

    if arithmetic_gap > 1:
        parts.append(f"The invoice total is ₹{inr(amount)} but its line items sum to ₹{inr(line_sum)}.")

    if decision == "hold":
        if has_contract:
            parts.append(
                f"Contractual amount payable is ₹{inr(expected)}; ₹{inr(variance)} stays on hold pending a corrected invoice."
            )
        else:
            parts.append(f"₹{inr(variance)} exceeds the ₹500 auto-approval tolerance and is held for review.")
    else:
        if has_contract:
            parts.append(
                f"Contractual amount payable is ₹{inr(expected)}; the invoice matches with no variance and is approved for payment."
            )
        else:
            parts.append(
                "The invoice arithmetic is consistent and no adverse history was found; approved for payment."
            )

    reasoning = " ".join(parts)

    breakdown = {
        "base_inr": round(base, 2),
        "billed_base_inr": round(billed_base, 2),
        "unapproved_base_inr": round(unapproved_base, 2),
        "unapproved_inr": round(unapproved_inr, 2),
        "surcharge_inr": round(surcharge, 2),
        "allowed_surcharge_inr": round(allowed_surcharge, 2),
        "exception_allowed_inr": round(exception_allowed, 2),
        "rule_allowance_inr": round(allowed_rule, 2),
        "sla_credit_inr": round(credit_expected, 2),
        "credit_line_inr": round(credit_line_total, 2),
        "credit_direction_error_inr": round(credit_direction_error, 2),
        "credit_correction_inr": round(credit_correction, 2),
        "duplicate_inr": round(duplicate_amount, 2),
        "expected_inr": round(expected, 2),
        "invoice_inr": round(amount, 2),
        "adjusted_invoice_inr": round(adjusted_amount, 2),
        "variance_inr": round(variance, 2),
        "arithmetic_gap_inr": round(max(0.0, arithmetic_gap), 2),
    }

    return {
        "decision": decision,
        "label": "HOLD & DISPUTE" if decision == "hold" else "AUTO-APPROVED",
        "is_apex": invoice_slug == "apex-logistics",
        "has_contract": has_contract,
        "contract_label": contract_label,
        "contract_terms": contract_terms,
        "base_label": base_label,
        "payment_terms": payment_terms or None,
        "sla_reference": sla_reference,
        "sla_short": sla_short,
        "sla_date": sla_date,
        "duplicate_ref": duplicate_ref,
        "duplicate_label": duplicate_label if duplicate_amount > 0 else None,
        "duplicate_paid_date": duplicate_paid_date,
        "confidence": confidence,
        "variance_inr": round(variance, 2),
        "saved_inr": round(saved, 2),
        "expected_inr": round(expected, 2),
        "base_inr": round(base, 2),
        "billed_base_inr": round(billed_base, 2),
        "unapproved_base_inr": round(unapproved_base, 2),
        "unapproved_inr": round(unapproved_inr, 2),
        "surcharge_inr": round(surcharge, 2),
        "allowed_surcharge_inr": round(allowed_surcharge, 2),
        "credit_inr": round(credit_expected, 2),
        "duplicate_inr": round(duplicate_amount, 2),
        "extra_lines": extra_lines,
        "reasoning": reasoning,
        "breakdown": breakdown,
        "findings": findings,
        "evidence_ids": evidence_ids,
        "evidence_dates": evidence_dates,
        "rules_applied": [str(rule.get("text", "")) for rule in applied_rules],
        "applied_rule_ids": [str(rule.get("memory_id")) for rule in applied_rules if rule.get("memory_id")],
        "contract_id": contract_memory_id,
        "exception_id": exception_id,
        "sla_id": sla_id,
        "paid_id": duplicate_id,
        "scenario_id": scenario_id,
        "reflect_text": reflect_text,
    }


def month_name_of(month: str | None) -> str:
    return month_label(month)


# ---------------------------------------------------------------------------
# Stateless analysis
# ---------------------------------------------------------------------------


def stateless_analysis(
    invoice: dict[str, Any], scenario: dict[str, Any] | None = None
) -> dict[str, Any]:
    invoice_id = str(invoice.get("invoice_id") or "invoice")
    amount = float(invoice.get("amount") or 0)
    return {
        "decision": "approve",
        "label": "AUTO-APPROVED",
        "confidence": 88,
        "variance_inr": 0.0,
        "saved_inr": 0.0,
        "expected_inr": amount,
        "base_inr": amount,
        "surcharge_inr": 0.0,
        "allowed_surcharge_inr": 0.0,
        "credit_inr": 0.0,
        "duplicate_inr": 0.0,
        "reasoning": (
            f"Invoice #{invoice_id} for ₹{inr(amount)} is arithmetically consistent and its line "
            "items add up to the invoice total. No contract, exception, invoice or delivery "
            "history was consulted, so it is approved for payment."
        ),
        "breakdown": {
            "base_inr": round(amount, 2),
            "surcharge_inr": 0.0,
            "allowed_surcharge_inr": 0.0,
            "sla_credit_inr": 0.0,
            "expected_inr": round(amount, 2),
            "invoice_inr": round(amount, 2),
            "variance_inr": 0.0,
        },
        "findings": [
            {
                "tone": "warning",
                "label": "No memory consulted — contract, exception, invoice and delivery history skipped",
                "amount_inr": 0.0,
                "memory_id": None,
            }
        ],
        "evidence_ids": [],
        "evidence_dates": [],
        "rules_applied": [],
        "applied_rule_ids": [],
        "scenario_id": scenario.get("id") if scenario else None,
    }


# ---------------------------------------------------------------------------
# Email draft + tool log
# ---------------------------------------------------------------------------


GENERIC_EMAIL_WORDS = {
    "pvt",
    "private",
    "ltd",
    "limited",
    "llp",
    "inc",
    "corp",
    "corporation",
    "company",
    "co",
}


def _vendor_email(vendor: str, settings: Settings) -> str:
    if "apex" in vendor.lower():
        return settings.vendor_email
    tokens = [t for t in re.findall(r"[a-z0-9]+", vendor.lower()) if t not in GENERIC_EMAIL_WORDS]
    slug = "-".join(tokens) or slugify(vendor)
    return f"accounts@{slug}.example"


def build_email(
    invoice: dict[str, Any],
    analysis: dict[str, Any],
    settings: Settings,
    auto_pilot: bool,
    override: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    if analysis.get("decision") != "hold":
        return None
    invoice_id = str(invoice.get("invoice_id") or "invoice")
    variance = float(analysis.get("variance_inr") or 0)
    expected = float(analysis.get("expected_inr") or 0)
    amount = float(invoice.get("amount") or 0)
    cited_dates = list(analysis.get("evidence_dates") or [])
    vendor = str(invoice.get("vendor") or VENDOR_NAME)

    if override and override.get("body") and override.get("subject"):
        subject = str(override["subject"])[:220]
        body = str(override["body"])[:6000]
        to = str(override.get("vendor_email") or _vendor_email(vendor, settings))
        override_dates = override.get("cited_dates")
        if isinstance(override_dates, list) and override_dates:
            cited_dates = [str(d) for d in override_dates][:12]
    else:
        contract_label = analysis.get("contract_label")
        subject = (
            f"Dispute — Invoice #{invoice_id} · ₹{inr(variance)} variance"
            + (f" ({contract_label})" if contract_label else "")
        )
        bullets: list[str] = []
        for finding in analysis.get("findings", []):
            if finding.get("tone") in ("danger", "warning"):
                bullets.append(f"• {finding.get('label')}")
        bullets = bullets[:5]
        if not bullets:
            bullets.append(f"• Invoice #{invoice_id} does not match the agreed contractual amount.")
        to = _vendor_email(vendor, settings)
        body = (
            f"Dear {vendor} Accounts Team,\n\n"
            f"We have placed Invoice #{invoice_id} for ₹{inr(amount)} on hold after matching it "
            f"against the contract and the account history on file.\n\n"
            "Our review found:\n"
            + "\n".join(bullets)
            + f"\n\nContractual amount payable: ₹{inr(expected)}\n"
            f"Amount under dispute: ₹{inr(variance)}\n\n"
            f"Please reissue the invoice at ₹{inr(expected)} or send written approval for the "
            "difference. We will release payment within 72 hours of receiving a corrected invoice; "
            "otherwise this dispute will escalate to our procurement lead.\n\n"
            "Regards,\n"
            "VendorTrace - Accounts Payable\n"
        )

    return {
        "to": to,
        "subject": subject,
        "body": body,
        "cited_dates": cited_dates,
        "dispatched": bool(auto_pilot),
        "status": "dispatched" if auto_pilot else "draft",
        "created_at": _now_iso(),
    }


def build_followup(invoice: dict[str, Any], auto_pilot: bool, hours: int = 72) -> dict[str, Any] | None:
    due = datetime.now(timezone.utc) + timedelta(hours=hours)
    return {
        "invoice_id": str(invoice.get("invoice_id") or "invoice"),
        "hours": hours,
        "due_at": due.isoformat(),
        "status": "scheduled" if auto_pilot else "queued",
    }


def build_tool_log(
    analysis: dict[str, Any],
    invoice: dict[str, Any],
    auto_pilot: bool,
    memory_count: int,
    provider_label: str,
    reflect_text: str | None = None,
    agent_mode: str = "policy",
    llm_model: str | None = None,
    followup: dict[str, Any] | None = None,
    email_to: str | None = None,
) -> list[dict[str, Any]]:
    base_time = datetime.now(timezone.utc)

    def stamp(index: int) -> str:
        return (base_time + timedelta(milliseconds=180 * index)).isoformat()

    steps: list[dict[str, Any]] = []
    invoice_id = str(invoice.get("invoice_id") or "invoice")
    variance = float(analysis.get("variance_inr") or 0)
    decision = analysis.get("decision")
    expected = float(analysis.get("expected_inr") or 0)
    contract_label = analysis.get("contract_label")
    base_label = str(analysis.get("base_label") or "Base charges")
    sla_short = analysis.get("sla_short") or "SLA"
    duplicate_label = analysis.get("duplicate_label") or "Duplicate charge"
    breakdown = analysis.get("breakdown") or {}

    steps.append(
        {
            "tool": "memory.recall",
            "label": f"Recalled {memory_count} {provider_label} memories",
            "status": "ok",
            "detail": "TEMPR search — semantic + keyword + graph + temporal",
            "at": stamp(len(steps)),
        }
    )
    if reflect_text:
        steps.append(
            {
                "tool": "memory.reflect",
                "label": "Reflected across the memory timeline",
                "status": "ok",
                "detail": str(reflect_text)[:190],
                "at": stamp(len(steps)),
            }
        )
    if analysis.get("has_contract"):
        steps.append(
            {
                "tool": "policy.match_contract",
                "label": f"Matched {contract_label}",
                "status": "ok",
                "detail": str(analysis.get("contract_terms") or ""),
                "at": stamp(len(steps)),
            }
        )

    unapproved_base = float(analysis.get("unapproved_base_inr") or 0)
    if unapproved_base > 1:
        steps.append(
            {
                "tool": "policy.flag_base_rate",
                "label": f"Flagged {base_label.lower()} above contract",
                "status": "ok",
                "detail": (
                    f"Billed ₹{inr(float(breakdown.get('billed_base_inr') or 0))} · "
                    f"{contract_label} rate ₹{inr(float(analysis.get('base_inr') or 0))} · "
                    f"₹{inr(unapproved_base)} over"
                ),
                "at": stamp(len(steps)),
            }
        )

    if float(analysis.get("surcharge_inr") or 0) > 0:
        surcharge = float(analysis.get("surcharge_inr") or 0)
        allowed = float(analysis.get("allowed_surcharge_inr") or 0)
        if surcharge > allowed:
            exception = next(
                (f for f in analysis.get("findings", []) if "surcharge" in str(f.get("label", "")).lower()),
                None,
            )
            steps.append(
                {
                    "tool": "policy.flag_surcharge",
                    "label": "Flagged expired October surcharge"
                    if exception and "October" in str(exception.get("label", ""))
                    else "Flagged unapproved fuel surcharge",
                    "status": "ok",
                    "detail": f"₹{inr(surcharge)} charged · only ₹{inr(allowed)} allowed",
                    "at": stamp(len(steps)),
                }
            )
        else:
            steps.append(
                {
                    "tool": "policy.check_surcharge",
                    "label": "Verified fuel surcharge approval",
                    "status": "ok",
                    "detail": f"₹{inr(surcharge)} covered by the approval on file",
                    "at": stamp(len(steps)),
                }
            )

    if float(analysis.get("credit_inr") or 0) > 0 or float(
        breakdown.get("credit_line_inr") or 0
    ) != 0:
        credit = float(analysis.get("credit_inr") or 0)
        line_total = float(breakdown.get("credit_line_inr") or 0)
        sla_reference = analysis.get("sla_reference") or sla_short
        if line_total > 0:
            label = "Flagged SLA credit added instead of deducted"
            detail = f"₹{inr(credit)} credit owed on {sla_reference} · invoice adds ₹{inr(line_total)}"
            if float(breakdown.get("credit_correction_inr") or 0) > 0:
                label = "Corrected SLA credit direction under learned rule"
                detail = f"₹{inr(credit)} credit applied as a deduction"
        elif line_total < 0:
            label = f"Verified ₹{inr(abs(line_total))} SLA credit"
            detail = f"{sla_short} credit deducted correctly"
        else:
            label = f"Noted ₹{inr(credit)} SLA credit not applied"
            detail = "Credit remains open for the next invoice"
        steps.append(
            {
                "tool": "policy.flag_sla_credit",
                "label": label,
                "status": "ok",
                "detail": detail,
                "at": stamp(len(steps)),
            }
        )

    if float(analysis.get("duplicate_inr") or 0) > 0:
        steps.append(
            {
                "tool": "policy.flag_duplicate",
                "label": "Flagged duplicate line item",
                "status": "ok",
                "detail": (
                    f"{duplicate_label} ₹{inr(float(analysis.get('duplicate_inr') or 0))} "
                    f"already billed in #{analysis.get('duplicate_ref')}"
                ),
                "at": stamp(len(steps)),
            }
        )

    extra_lines = [
        item for item in (analysis.get("extra_lines") or []) if float(item.get("amount") or 0) > 0
    ]
    if extra_lines:
        listed = " · ".join(
            f"{item['description']} ₹{inr(float(item['amount']))}" for item in extra_lines[:4]
        )
        steps.append(
            {
                "tool": "policy.flag_unapproved_charges",
                "label": "Flagged charges outside the contract",
                "status": "ok",
                "detail": f"{listed} — not covered by {contract_label}",
                "at": stamp(len(steps)),
            }
        )

    for rule_text in analysis.get("rules_applied") or []:
        steps.append(
            {
                "tool": "policy.apply_rule",
                "label": "Applied learned human override",
                "status": "ok",
                "detail": str(rule_text)[:190],
                "at": stamp(len(steps)),
            }
        )

    if agent_mode == "groq":
        steps.append(
            {
                "tool": "groq.plan",
                "label": f"Planned with Groq · {llm_model or 'gpt-oss-120b'}",
                "status": "ok",
                "detail": "Structured tool calling over recalled memories + policy assessment",
                "at": stamp(len(steps)),
            }
        )

    if decision == "hold":
        steps.append(
            {
                "tool": "hold_invoice",
                "label": "Invoice placed on HOLD",
                "status": "ok",
                "detail": f"₹{inr(variance)} held pending a corrected invoice",
                "args": {
                    "invoice_id": invoice_id,
                    "variance_amount": variance,
                    "reason": str(analysis.get("reasoning", ""))[:400],
                },
                "at": stamp(len(steps)),
            }
        )
        recipient = email_to or _vendor_email(str(invoice.get("vendor") or VENDOR_NAME), Settings())
        steps.append(
            {
                "tool": "draft_dispute_email",
                "label": "Dispute email dispatched" if auto_pilot else "Dispute email drafted — awaiting approval",
                "status": "ok" if auto_pilot else "pending_approval",
                "detail": f"To {recipient} · cites {len(analysis.get('evidence_dates') or [])} memory dates",
                "args": {"invoice_id": invoice_id, "auto_pilot": auto_pilot},
                "at": stamp(len(steps)),
            }
        )
        due = followup.get("due_at") if followup else None
        steps.append(
            {
                "tool": "schedule_followup_timer",
                "label": "72h escalation timer set" if auto_pilot else "72h escalation timer queued",
                "status": "ok" if auto_pilot else "pending_approval",
                "detail": f"Due {str(due)[:16].replace('T', ' ')} UTC" if due else "72 hours",
                "args": {"invoice_id": invoice_id, "hours": 72},
                "at": stamp(len(steps)),
            }
        )
    else:
        steps.append(
            {
                "tool": "approve_invoice",
                "label": "Invoice auto-approved",
                "status": "ok",
                "detail": (
                    f"Matches {contract_label} and history · ₹{inr(expected)} payable"
                    if contract_label
                    else f"No adverse history recalled · ₹{inr(expected)} payable on arithmetic"
                ),
                "args": {
                    "invoice_id": invoice_id,
                    "reason": (
                        f"Matches {contract_label} and the account history on file"
                        if contract_label
                        else "Invoice arithmetic is consistent and no adverse vendor history was recalled"
                    ),
                },
                "at": stamp(len(steps)),
            }
        )

    return steps


def build_stateless_log(invoice: dict[str, Any]) -> list[dict[str, Any]]:
    base_time = datetime.now(timezone.utc)

    def stamp(index: int) -> str:
        return (base_time + timedelta(milliseconds=180 * index)).isoformat()

    invoice_id = str(invoice.get("invoice_id") or "invoice")
    return [
        {
            "tool": "memory.not_used",
            "label": "Memory intentionally bypassed",
            "status": "ok",
            "detail": "Stateless LLM mode — no Hindsight recall",
            "at": stamp(0),
        },
        {
            "tool": "approve_invoice",
            "label": "Invoice auto-approved",
            "status": "ok",
            "detail": "No contract, exception, invoice or delivery history checked",
            "args": {
                "invoice_id": invoice_id,
                "reason": "Line items are arithmetically consistent",
            },
            "at": stamp(1),
        },
    ]


# ---------------------------------------------------------------------------
# Groq orchestration (optional)
# ---------------------------------------------------------------------------


TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "approve_invoice",
            "description": "Approve an invoice for payment when it matches the contract and account history.",
            "parameters": {
                "type": "object",
                "properties": {
                    "invoice_id": {"type": "string"},
                    "reason": {"type": "string"},
                },
                "required": ["invoice_id", "reason"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "hold_invoice",
            "description": "Place an invoice on hold when a variance against the contract or history is found.",
            "parameters": {
                "type": "object",
                "properties": {
                    "invoice_id": {"type": "string"},
                    "variance_amount": {"type": "number"},
                    "reason": {"type": "string"},
                },
                "required": ["invoice_id", "variance_amount", "reason"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "draft_dispute_email",
            "description": "Draft a professional dispute email to the vendor citing exact memory dates.",
            "parameters": {
                "type": "object",
                "properties": {
                    "vendor_email": {"type": "string"},
                    "subject": {"type": "string"},
                    "body": {"type": "string"},
                    "cited_dates": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["vendor_email", "subject", "body", "cited_dates"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "schedule_followup_timer",
            "description": "Schedule an escalation follow-up if the vendor does not respond.",
            "parameters": {
                "type": "object",
                "properties": {
                    "invoice_id": {"type": "string"},
                    "hours": {"type": "number"},
                },
                "required": ["invoice_id", "hours"],
            },
        },
    },
]

SYSTEM_PROMPT = (
    "You are VendorTrace, an autonomous accounts-payable and vendor-dispute agent. "
    "You receive an invoice, the vendor's recalled longitudinal memory, and a deterministic "
    "policy assessment. The policy assessment is authoritative for the decision and the variance; "
    "never contradict it. Use the provided tools to execute the decision: call hold_invoice for a "
    "hold (then draft_dispute_email and schedule_followup_timer), or approve_invoice for an "
    "approval. Cite exact memory dates in any email. Be concise, factual and professional."
)


class GroqAgent:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.client: Any = None
        self.error: str | None = None
        if settings.groq_enabled:
            try:
                from groq import AsyncGroq

                self.client = AsyncGroq(api_key=settings.groq_api_key)
            except Exception as exc:  # noqa: BLE001
                self.error = f"{type(exc).__name__}: {exc}"[:200]

    @property
    def available(self) -> bool:
        return self.client is not None

    def info(self) -> dict[str, Any]:
        return {
            "provider": "groq" if self.available else "policy",
            "model": self.settings.groq_model if self.available else None,
            "fallback_model": self.settings.groq_fallback_model if self.available else None,
            "available": self.available,
            "error": self.error,
            "label": f"Groq · {self.settings.groq_model}" if self.available else "Policy engine (no GROQ_API_KEY)",
        }

    def _models(self) -> list[str]:
        models = [self.settings.groq_model, self.settings.groq_fallback_model]
        return [m for i, m in enumerate(models) if m and m not in models[:i]]

    async def plan(
        self,
        invoice: dict[str, Any],
        analysis: dict[str, Any],
        memories: list[dict[str, Any]],
        auto_pilot: bool,
    ) -> dict[str, Any] | None:
        if not self.available:
            return None
        payload = {
            "invoice": invoice,
            "policy_assessment": {
                "decision": analysis.get("decision"),
                "expected_inr": analysis.get("expected_inr"),
                "variance_inr": analysis.get("variance_inr"),
                "findings": [f.get("label") for f in analysis.get("findings", [])],
                "draft_reasoning": analysis.get("reasoning"),
            },
            "memory_evidence": [
                {
                    "id": m.get("id"),
                    "date": m.get("date"),
                    "category": m.get("category"),
                    "title": m.get("title"),
                    "content": m.get("content"),
                }
                for m in memories
            ],
            "auto_pilot": auto_pilot,
            "required_decision_tool": "hold_invoice" if analysis.get("decision") == "hold" else "approve_invoice",
        }
        messages: list[dict[str, Any]] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
        ]
        for model in self._models():
            for attempt in range(2):
                try:
                    response = await self.client.chat.completions.create(
                        model=model,
                        messages=messages,
                        tools=TOOLS,
                        tool_choice="auto",
                        temperature=0.1,
                        max_tokens=1400,
                    )
                    message = response.choices[0].message
                    calls: list[dict[str, Any]] = []
                    for call in message.tool_calls or []:
                        try:
                            args = json.loads(call.function.arguments or "{}")
                        except Exception:
                            args = {}
                        calls.append({"name": call.function.name, "arguments": args if isinstance(args, dict) else {}})
                    names = {call["name"] for call in calls}
                    required = "hold_invoice" if analysis.get("decision") == "hold" else "approve_invoice"
                    if not calls or required not in names:
                        raise ValueError("policy decision was not executed by the model")
                    if analysis.get("decision") == "hold" and "draft_dispute_email" not in names:
                        raise ValueError("dispute email tool was not called")

                    follow = messages + [
                        {
                            "role": "assistant",
                            "content": "Executed tools: " + json.dumps(calls, ensure_ascii=False),
                        },
                        {
                            "role": "user",
                            "content": (
                                "Return ONLY a JSON object: "
                                '{"reasoning": "2-4 concise sentences citing the exact dates and amounts", '
                                '"confidence": 0-100}. Do not include markdown.'
                            ),
                        },
                    ]
                    data: dict[str, Any] = {}
                    try:
                        second = await self.client.chat.completions.create(
                            model=model,
                            messages=follow,
                            response_format={"type": "json_object"},
                            temperature=0.1,
                            max_tokens=700,
                        )
                        data = json.loads(second.choices[0].message.content or "{}")
                    except Exception:
                        data = {}
                    if not isinstance(data, dict):
                        data = {}
                    reasoning = str(data.get("reasoning") or "").strip()
                    if len(reasoning) < 30:
                        reasoning = str(analysis.get("reasoning") or "")
                    try:
                        confidence = int(round(float(data.get("confidence", analysis.get("confidence", 90)))))
                    except (TypeError, ValueError):
                        confidence = int(analysis.get("confidence", 90))
                    confidence = max(0, min(100, confidence))

                    email: dict[str, Any] | None = None
                    for call in calls:
                        if call["name"] == "draft_dispute_email":
                            args = call["arguments"]
                            if args.get("subject") and args.get("body"):
                                email = {
                                    "vendor_email": str(args.get("vendor_email") or self.settings.vendor_email),
                                    "subject": str(args["subject"]),
                                    "body": str(args["body"]),
                                    "cited_dates": args.get("cited_dates")
                                    if isinstance(args.get("cited_dates"), list)
                                    else analysis.get("evidence_dates", []),
                                }
                                break
                    return {
                        "reasoning": reasoning,
                        "confidence": confidence,
                        "email": email,
                        "model": model,
                        "tool_calls": calls,
                    }
                except Exception as exc:  # noqa: BLE001
                    self.error = f"{type(exc).__name__}: {exc}"[:200]
                    await asyncio.sleep(0.35 * (attempt + 1))
        return None

    async def stateless_reasoning(self, invoice: dict[str, Any]) -> dict[str, Any] | None:
        if not self.available:
            return None
        prompt = (
            "You are a fast accounts-payable clerk with NO access to vendor history. "
            f"Invoice #{invoice.get('invoice_id')} from {invoice.get('vendor')} is for "
            f"₹{inr(float(invoice.get('amount') or 0))}. The line items sum to the invoice total. "
            "Approve it for payment. Return ONLY JSON: "
            '{"reasoning": "one or two concise sentences approving the invoice"}.'
        )
        for model in self._models():
            for attempt in range(2):
                try:
                    response = await self.client.chat.completions.create(
                        model=model,
                        messages=[{"role": "user", "content": prompt}],
                        response_format={"type": "json_object"},
                        temperature=0.1,
                        max_tokens=300,
                    )
                    data = json.loads(response.choices[0].message.content or "{}")
                    reasoning = str(data.get("reasoning") or "").strip() if isinstance(data, dict) else ""
                    lowered = reasoning.lower()
                    if reasoning and "hold" not in lowered and "dispute" not in lowered:
                        return {"reasoning": reasoning, "model": model}
                    return None
                except Exception as exc:  # noqa: BLE001
                    self.error = f"{type(exc).__name__}: {exc}"[:200]
                    await asyncio.sleep(0.35 * (attempt + 1))
        return None
