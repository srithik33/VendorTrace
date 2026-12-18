"""VendorTrace - FastAPI backend.

Endpoints
---------
GET  /api/health
GET  /api/status
GET  /api/timeline
GET  /api/scenarios
POST /api/process-invoice
POST /api/learn-rule
POST /api/reset-demo

The autonomous decision engine lives in ``agent.py``; Hindsight / fallback
memory lives in ``memory.py``; seed data and demo scenarios live in
``seed_data.py``.
"""

from __future__ import annotations

import asyncio
import re
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any

import uvicorn
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from agent import (
    GroqAgent,
    analyze_invoice,
    build_email,
    build_followup,
    build_stateless_log,
    build_tool_log,
    inr,
    normalize_line_items,
    parse_rule_text,
    stateless_analysis,
)
from config import Settings
from memory import (
    HindsightMemory,
    MemoryMirror,
    MemoryRecord,
    SafeMemory,
    slugify,
)
from models import InvoiceRequest, LearnRuleRequest
from seed_data import (
    RULE_SUGGESTIONS,
    SCENARIOS,
    SEED_MEMORIES,
    VENDOR,
    VENDOR_NIMBUS,
    scenario_for,
    seed_memories,
)


GENERIC_VENDOR_WORDS = {
    "pvt",
    "private",
    "ltd",
    "limited",
    "llp",
    "inc",
    "incorporated",
    "corp",
    "corporation",
    "logistics",
    "supplies",
    "supply",
    "industrial",
    "industries",
    "solutions",
    "services",
    "traders",
    "trading",
    "company",
    "enterprises",
}


def _filter_vendor_memories(
    memories: list[dict[str, Any]], vendor: str
) -> list[dict[str, Any]]:
    """Keep only memories that actually belong to this vendor.

    Semantic recall can return facts for other vendors; the policy engine must
    never cite another vendor's contract, invoice or delivery history.
    """
    tokens = [
        token
        for token in re.findall(r"[a-z0-9]+", vendor.lower())
        if len(token) > 2 and token not in GENERIC_VENDOR_WORDS
    ]
    if not tokens:
        return []
    relevant: list[dict[str, Any]] = []
    for memory in memories:
        meta = memory.get("metadata") if isinstance(memory.get("metadata"), dict) else {}
        tags = memory.get("tags") or []
        tag_text = " ".join(str(tag) for tag in tags) if isinstance(tags, list) else str(tags)
        haystack = (
            f"{memory.get('title', '')} {memory.get('content', '')} "
            f"{tag_text} {meta.get('vendor', '')}"
        ).lower()
        if any(token in haystack for token in tokens):
            relevant.append(memory)
    return relevant


class Runtime:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.mirror = MemoryMirror(settings.data_dir / "memories.json")
        self.memory: SafeMemory | None = None
        self.llm = GroqAgent(settings)
        self.followups: dict[str, dict[str, Any]] = {}
        self._seed_lock = asyncio.Lock()

    # -- lifecycle -----------------------------------------------------
    async def start(self) -> None:
        self.mirror.load()
        primary = HindsightMemory(self.settings) if self.settings.hindsight_enabled else None
        self.memory = SafeMemory(self.settings, self.mirror, primary)
        await self.memory.start()
        if self.memory.provider == "fallback" and not self.memory.fallback.records:
            self.memory.fallback.records = [
                MemoryRecord(
                    id=item["id"],
                    date=item["date"],
                    category=item["category"],
                    title=item["title"],
                    content=item["content"],
                    source=item["source"],
                    tags=list(item.get("tags", [])),
                    metadata=dict(item.get("metadata", {})),
                )
                for item in self.mirror.all()
            ]
        await self.ensure_seed()

    async def shutdown(self) -> None:
        if self.memory is not None:
            await self.memory.close()

    async def ensure_seed(self) -> None:
        if self.memory is None or not self.settings.seed_on_start:
            return
        async with self._seed_lock:
            stored_ids = {record.id for record in self.mirror.records}
            missing = [record for record in SEED_MEMORIES if record.id not in stored_ids]
            if not missing:
                return

            # Seed whatever this vendor ledger is missing: all seeds on a fresh
            # install, or only newly introduced memories when upgrading.
            await seed_memories(self.memory, missing)
            self.mirror.add(missing)

    # -- helpers -------------------------------------------------------
    def memory_info(self) -> dict[str, Any]:
        return self.memory.info() if self.memory else {"provider": "fallback", "live": False}

    def _cited_memories(
        self, ids: list[str], recalled: list[dict[str, Any]]
    ) -> list[dict[str, Any]]:
        by_id = {str(item.get("id")): item for item in recalled}
        out: list[dict[str, Any]] = []
        for record_id in ids:
            item = by_id.get(record_id)
            if item is None:
                record = self.mirror.get(record_id)
                if record is not None:
                    item = record.to_public()
            if item is not None:
                out.append(item)
        out.sort(key=lambda item: (str(item.get("date", "")), str(item.get("id", ""))))
        return out

    # -- operations ----------------------------------------------------
    async def timeline(self) -> dict[str, Any]:
        memories = self.mirror.all()
        counts: dict[str, int] = {}
        for memory in memories:
            counts[memory["category"]] = counts.get(memory["category"], 0) + 1
        return {
            "memories": memories,
            "count": len(memories),
            "by_category": counts,
            "memory": self.memory_info(),
            "llm": self.llm.info(),
            "rules": [m for m in memories if m["category"] == "rule"],
            "rule_suggestions": RULE_SUGGESTIONS,
        }

    async def process(self, request: InvoiceRequest) -> dict[str, Any]:
        assert self.memory is not None
        started = time.perf_counter()
        invoice = request.model_dump()
        invoice["invoice_id"] = request.invoice_id.strip()
        invoice["vendor"] = request.vendor.strip()
        invoice["amount"] = float(request.amount)
        invoice["invoice_date"] = (
            request.invoice_date or self.settings.today
        )[:10]
        invoice["notes"] = request.notes or ""

        scenario = scenario_for(invoice["invoice_id"])
        line_items = normalize_line_items(request.line_items)
        if not line_items and scenario:
            line_items = normalize_line_items(scenario.get("line_items"))
        invoice["line_items"] = line_items

        query = (
            f"{invoice['vendor']} invoice {invoice['invoice_id']} contract exception "
            f"surcharge SLA credit duplicate delivery human override rule {invoice['notes']}"
        )
        recalled = await self.memory.recall(query, limit=12)
        memories = _filter_vendor_memories(recalled, invoice["vendor"])
        # Hindsight recall is semantic and may omit a relevant record. Top up
        # with this vendor's canonical memories from the local mirror so the
        # policy engine always sees that vendor's full history (and only it).
        seen_ids = {str(item.get("id")) for item in memories}
        for record in self.mirror.all():
            if str(record.get("id")) in seen_ids:
                continue
            if _filter_vendor_memories([record], invoice["vendor"]):
                memories.append(record)
                seen_ids.add(str(record.get("id")))
        reflection = (
            await self.memory.reflect(
                f"Summarise the contract terms, approvals and their expiry, paid-invoice "
                f"history, delivery credits and any learned human override rules that "
                f"govern December 2026 invoices from {invoice['vendor']}."
            )
            if memories
            else None
        )
        provider_label = "Hindsight" if self.memory.provider == "hindsight" else "local"

        if request.use_hindsight:
            analysis = analyze_invoice(
                invoice,
                memories,
                self.settings.today,
                scenario,
                reflection,
            )
            agent_mode = "policy"
            llm_model: str | None = None
            plan = await self.llm.plan(
                invoice, analysis, memories, request.auto_pilot
            )
            if plan:
                agent_mode = "groq"
                llm_model = str(plan.get("model") or self.settings.groq_model)
                if plan.get("reasoning"):
                    analysis["reasoning"] = str(plan["reasoning"])
                try:
                    confidence = int(plan.get("confidence", analysis["confidence"]))
                except (TypeError, ValueError):
                    confidence = int(analysis["confidence"])
                floor = 80 if analysis["decision"] == "hold" else 88
                analysis["confidence"] = max(floor, min(99, confidence))

            cited = self._cited_memories(analysis["evidence_ids"], memories)
            evidence_dates = sorted(
                {
                    str(item.get("date"))
                    for item in cited
                    if item.get("date")
                }
            )
            if not evidence_dates:
                evidence_dates = list(analysis.get("evidence_dates") or [])
            analysis["evidence_dates"] = evidence_dates

            email = build_email(
                invoice,
                analysis,
                self.settings,
                request.auto_pilot,
                plan.get("email") if plan else None,
            )
            followup = (
                build_followup(invoice, request.auto_pilot)
                if analysis["decision"] == "hold"
                else None
            )
            if followup and request.auto_pilot:
                self.followups[invoice["invoice_id"]] = followup
            tool_log = build_tool_log(
                analysis,
                invoice,
                request.auto_pilot,
                len(memories),
                provider_label,
                reflection,
                agent_mode,
                llm_model,
                followup,
                email_to=email.get("to") if email else None,
            )
            response = {
                "ok": True,
                "decision": analysis["decision"],
                "verdict_label": analysis["label"],
                "confidence": analysis["confidence"],
                "variance_inr": round(float(analysis["variance_inr"]), 2),
                "saved_inr": round(float(analysis["saved_inr"]), 2),
                "reasoning": analysis["reasoning"],
                "evidence_dates": evidence_dates,
                "evidence_ids": analysis["evidence_ids"],
                "cited_memories": cited,
                "has_contract": bool(analysis.get("has_contract")),
                "contract_label": analysis.get("contract_label"),
                "contract_terms": analysis.get("contract_terms"),
                "base_label": analysis.get("base_label"),
                "sla_reference": analysis.get("sla_reference"),
                "sla_short": analysis.get("sla_short"),
                "sla_date": analysis.get("sla_date"),
                "payment_terms": analysis.get("payment_terms"),
                "duplicate_ref": analysis.get("duplicate_ref"),
                "duplicate_label": analysis.get("duplicate_label"),
                "duplicate_paid_date": analysis.get("duplicate_paid_date"),
                "tool_execution_log": tool_log,
                "email_draft": email,
                "followup": followup,
                "breakdown": analysis["breakdown"],
                "findings": analysis["findings"],
                "rules_applied": analysis["rules_applied"],
                "mode": "hindsight",
                "agent_mode": agent_mode,
                "llm_model": llm_model,
                "memory_provider": self.memory.provider,
                "reflection": reflection,
                "counterfactual": None,
                "invoice": invoice,
                "requires_approval": bool(
                    analysis["decision"] == "hold" and not request.auto_pilot
                ),
            }
        else:
            counter = analyze_invoice(
                invoice,
                memories,
                self.settings.today,
                scenario,
                reflection,
            )
            analysis = stateless_analysis(invoice, scenario)
            agent_mode = "policy"
            llm_model = None
            stateless = await self.llm.stateless_reasoning(invoice)
            if stateless:
                analysis["reasoning"] = str(stateless.get("reasoning") or analysis["reasoning"])
                agent_mode = "groq"
                llm_model = str(stateless.get("model") or self.settings.groq_model)
            counterfactual = {
                "decision": counter["decision"],
                "verdict_label": counter["label"],
                "variance_inr": round(float(counter["variance_inr"]), 2),
                "saved_inr": round(float(counter["saved_inr"]), 2),
                "evidence_dates": list(counter.get("evidence_dates") or []),
                "findings": [f.get("label") for f in counter.get("findings", [])],
                "summary": (
                    f"Hindsight memory would have flagged ₹{inr(counter['variance_inr'])} and "
                    f"recommended {counter['label']}."
                    if counter["decision"] == "hold"
                    else f"Hindsight memory agrees: {counter['label']}."
                ),
            }
            response = {
                "ok": True,
                "decision": analysis["decision"],
                "verdict_label": analysis["label"],
                "confidence": analysis["confidence"],
                "variance_inr": 0,
                "saved_inr": 0,
                "reasoning": analysis["reasoning"],
                "evidence_dates": [],
                "evidence_ids": [],
                "cited_memories": [],
                "has_contract": False,
                "contract_label": None,
                "contract_terms": None,
                "base_label": None,
                "sla_reference": None,
                "sla_short": None,
                "sla_date": None,
                "payment_terms": None,
                "duplicate_ref": None,
                "duplicate_label": None,
                "duplicate_paid_date": None,
                "tool_execution_log": build_stateless_log(invoice),
                "email_draft": None,
                "followup": None,
                "breakdown": analysis["breakdown"],
                "findings": analysis["findings"],
                "rules_applied": [],
                "mode": "stateless",
                "agent_mode": agent_mode,
                "llm_model": llm_model,
                "memory_provider": self.memory.provider,
                "reflection": None,
                "counterfactual": counterfactual,
                "invoice": invoice,
                "requires_approval": False,
            }

        response["duration_ms"] = int(round((time.perf_counter() - started) * 1000))
        return response

    async def learn_rule(self, request: LearnRuleRequest) -> dict[str, Any]:
        assert self.memory is not None
        category = (request.category or "Human Override").strip()[:60]
        parsed = parse_rule_text(request.rule_text, category, self.settings.today)
        rule_vendor = parsed.get("vendor")
        if rule_vendor == "nimbus-cloud":
            vendor_name = VENDOR_NIMBUS
            vendor_tags = ["vendor:nimbus-cloud"]
        elif rule_vendor == "apex-logistics":
            vendor_name = VENDOR
            vendor_tags = ["vendor:apex-logistics"]
        else:
            # Rules that do not name a vendor apply to every vendor on file.
            vendor_name = "All vendors"
            vendor_tags = ["vendor:apex-logistics", "vendor:nimbus-cloud"]
        record_id = f"rule-{slugify(request.rule_text)[:36]}-{uuid.uuid4().hex[:6]}"
        record = MemoryRecord(
            id=record_id,
            date=self.settings.today,
            category="rule",
            title=f"Human override · {category}",
            content=request.rule_text,
            source="Human override · live learning",
            tags=["rule", "human-override", *vendor_tags],
            metadata={
                "record_type": "override-rule",
                "override_category": category,
                "vendor": vendor_name,
                "rule": parsed,
                "learned_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            },
        )
        receipt = await self.memory.retain([record])
        self.mirror.add([record])
        return {
            "ok": True,
            "retained": True,
            "rule": record.to_public(),
            "parsed": parsed,
            "memory": {
                **receipt,
                "provider": self.memory.provider,
                "live": self.memory.provider == "hindsight",
            },
            "timeline_count": len(self.mirror.records),
        }

    async def reset(self) -> dict[str, Any]:
        assert self.memory is not None
        reset_info = await self.memory.reset()
        await self.memory.retain(SEED_MEMORIES)
        self.mirror.replace(SEED_MEMORIES)
        self.followups.clear()
        memories = self.mirror.all()
        return {
            "ok": True,
            "reset": {
                "deleted": reset_info.get("deleted"),
                "seeded": len(SEED_MEMORIES),
                "provider": self.memory.provider,
            },
            "memories": memories,
            "count": len(memories),
            "memory": self.memory_info(),
        }


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    runtime = Runtime(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.runtime = runtime
        await runtime.start()
        try:
            yield
        finally:
            await runtime.shutdown()

    app = FastAPI(
        title="VendorTrace",
        description="Autonomous Accounts Payable & Vendor Dispute Agent with Hindsight memory",
        version="1.0.0",
        lifespan=lifespan,
    )
    app.state.runtime = runtime
    app.state.settings = settings

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError):
        return JSONResponse(
            status_code=400,
            content={
                "error": {
                    "code": "INVALID_REQUEST",
                    "message": "The request body is missing or invalid.",
                    "details": jsonable_encoder(exc.errors()),
                }
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_handler(request: Request, exc: Exception):
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": str(exc)[:300],
                }
            },
        )

    @app.get("/")
    async def root():
        return {
            "name": "VendorTrace",
            "version": "1.0.0",
            "docs": "/docs",
            "endpoints": [
                "GET /api/health",
                "GET /api/status",
                "GET /api/timeline",
                "GET /api/scenarios",
                "POST /api/process-invoice",
                "POST /api/learn-rule",
                "POST /api/reset-demo",
            ],
        }

    @app.get("/api/health")
    async def health():
        return {
            "ok": True,
            "service": "vendortrace",
            "memory": runtime.memory_info().get("provider") if runtime.memory else "fallback",
            "memory_live": bool(runtime.memory_info().get("live")),
            "llm": runtime.llm.info().get("provider"),
            "bank_id": settings.hindsight_bank_id,
        }

    @app.get("/api/status")
    async def status():
        memories = runtime.mirror.all()
        counts: dict[str, int] = {}
        for memory in memories:
            counts[memory["category"]] = counts.get(memory["category"], 0) + 1
        return {
            "ok": True,
            "app": {
                "name": "VendorTrace",
                "version": "1.0.0",
                "today": settings.today,
            },
            "memory": runtime.memory_info(),
            "llm": runtime.llm.info(),
            "stats": {
                "memories": len(memories),
                "rules": counts.get("rule", 0),
                "by_category": counts,
                "scenarios": len(SCENARIOS),
            },
        }

    @app.get("/api/timeline")
    async def timeline():
        return await runtime.timeline()

    @app.get("/api/scenarios")
    async def scenarios():
        return {
            "scenarios": SCENARIOS,
            "rule_suggestions": RULE_SUGGESTIONS,
            "vendor_email": settings.vendor_email,
        }

    @app.post("/api/process-invoice")
    async def process_invoice(payload: InvoiceRequest):
        result = await runtime.process(payload)
        return result

    @app.post("/api/learn-rule")
    async def learn_rule(payload: LearnRuleRequest):
        return await runtime.learn_rule(payload)

    @app.post("/api/reset-demo")
    async def reset_demo():
        return await runtime.reset()

    return app


app = create_app()


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
