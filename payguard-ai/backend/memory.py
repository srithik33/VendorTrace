"""Memory layer for VendorTrace.

Two interchangeable providers implement the same tiny contract:

* ``HindsightMemory`` — talks to Hindsight Cloud / self-hosted over REST
  (``retain`` → ``recall`` → ``reflect``).
* ``FallbackMemory`` — a deterministic, in-process store that keeps the demo
  alive when no key is configured or the network is unavailable.

``SafeMemory`` wraps both: if Hindsight fails at start-up *or mid-demo* it
degrades to the fallback, records the reason, and keeps answering from the
local mirror so the stage demo never crashes.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from config import Settings

VENDOR_NAME = "Apex Logistics Pvt. Ltd."


# ---------------------------------------------------------------------------
# Records + mirror
# ---------------------------------------------------------------------------


def slugify(value: str) -> str:
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.strip().lower())
    return value.strip("-") or "record"


@dataclass
class MemoryRecord:
    id: str
    date: str
    category: str
    title: str
    content: str
    source: str = "Hindsight"
    tags: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_public(self, score: float | None = None) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "date": self.date,
            "category": self.category,
            "title": self.title,
            "content": self.content,
            "source": self.source,
            "tags": list(self.tags),
            "metadata": dict(self.metadata),
        }
        if score is not None:
            data["score"] = round(float(score), 4)
        return data

    def retain_item(self) -> dict[str, Any]:
        # Hindsight metadata values must be strings; every other field is
        # carried in the content as well so facts survive extraction.
        vendor = str(self.metadata.get("vendor") or VENDOR_NAME)
        flat_meta: dict[str, str] = {
            "memory_id": self.id,
            "record_type": "payguard-memory",
            "category": self.category,
            "date": self.date,
            "title": self.title,
            "source": self.source,
            "vendor": vendor,
        }
        for key, value in self.metadata.items():
            if isinstance(value, (str, int, float, bool)):
                flat_meta[key] = str(value)
            elif value is not None:
                flat_meta[key] = json.dumps(value, ensure_ascii=False)
        return {
            "content": f"[{self.date}] {self.title}. {self.content}",
            "context": (
                "VendorTrace accounts-payable memory for vendor "
                f"{vendor} (contracts, exceptions, invoices, "
                "delivery logs and human override rules)."
            ),
            "timestamp": f"{self.date}T09:00:00Z",
            "document_id": f"payguard-{self.id}",
            "tags": [
                "payguard",
                f"category:{self.category}",
                f"memory:{self.id}",
                *self.tags,
            ],
            "metadata": flat_meta,
        }


class MemoryMirror:
    """Durable local mirror so the timeline + fallback always know the facts."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.records: list[MemoryRecord] = []

    def load(self) -> None:
        if not self.path.exists():
            self.records = []
            return
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            self.records = [MemoryRecord(**item) for item in raw.get("memories", [])]
        except Exception:
            self.records = []

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "version": 1,
            "memories": [
                {
                    "id": r.id,
                    "date": r.date,
                    "category": r.category,
                    "title": r.title,
                    "content": r.content,
                    "source": r.source,
                    "tags": r.tags,
                    "metadata": r.metadata,
                }
                for r in self.records
            ],
        }
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self.path)

    def all(self) -> list[dict[str, Any]]:
        return [r.to_public() for r in sorted(self.records, key=lambda r: (r.date, r.id))]

    def get(self, record_id: str | None) -> MemoryRecord | None:
        if not record_id:
            return None
        for record in self.records:
            if record.id == record_id:
                return record
        return None

    def add(self, records: list[MemoryRecord]) -> None:
        incoming = {r.id: r for r in records}
        self.records = [r for r in self.records if r.id not in incoming] + list(records)
        self.save()

    def replace(self, records: list[MemoryRecord]) -> None:
        self.records = list(records)
        self.save()

    def clear(self) -> None:
        self.records = []
        self.save()


# ---------------------------------------------------------------------------
# Hindsight REST helpers
# ---------------------------------------------------------------------------


class HindsightError(RuntimeError):
    pass


def _safe_json(response: httpx.Response) -> Any:
    try:
        return response.json()
    except Exception:
        return {}


def extract_items(payload: Any) -> list[Any]:
    """Normalise the many shapes a recall response can take."""
    if payload is None:
        return []
    if isinstance(payload, list):
        return payload
    if not isinstance(payload, dict):
        return []
    for key in ("results", "memories", "items", "data", "facts", "observations", "chunks"):
        value = payload.get(key)
        if isinstance(value, list):
            return value
        if isinstance(value, dict):
            nested = extract_items(value)
            if nested:
                return nested
    return []


def _item_content(item: Any) -> str:
    if isinstance(item, str):
        return item
    if not isinstance(item, dict):
        return ""
    for key in ("content", "text", "memory", "fact", "chunk", "summary", "observation"):
        value = item.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _item_tags(item: Any) -> list[str]:
    if not isinstance(item, dict):
        return []
    tags = item.get("tags")
    if isinstance(tags, list):
        return [str(t) for t in tags]
    return []


def _item_memory_id(item: Any) -> str | None:
    if not isinstance(item, dict):
        return None
    meta = item.get("metadata") or {}
    if isinstance(meta, dict) and meta.get("memory_id"):
        return str(meta["memory_id"])
    for tag in _item_tags(item):
        if tag.startswith("memory:"):
            return tag.split(":", 1)[1]
    doc = item.get("document_id") or item.get("documentId")
    if isinstance(doc, str):
        if doc.startswith("payguard-"):
            return doc[len("payguard-"):]
        return doc
    return None


def _item_date(item: Any, fallback: str) -> str:
    if not isinstance(item, dict):
        return fallback
    meta = item.get("metadata") or {}
    candidates = []
    if isinstance(meta, dict):
        candidates.append(meta.get("date"))
    for key in ("date", "timestamp", "created_at", "mentioned_at", "occurred_at"):
        candidates.append(item.get(key))
    for candidate in candidates:
        if isinstance(candidate, str) and candidate.strip():
            match = re.search(r"(\d{4}-\d{2}-\d{2})", candidate)
            if match:
                return match.group(1)
    content = _item_content(item)
    match = re.search(r"(\d{4}-\d{2}-\d{2})", content)
    return match.group(1) if match else fallback


def _item_category(item: Any) -> str:
    if not isinstance(item, dict):
        return "memory"
    meta = item.get("metadata") or {}
    if isinstance(meta, dict) and meta.get("category"):
        return str(meta["category"])
    for tag in _item_tags(item):
        if tag.startswith("category:"):
            return tag.split(":", 1)[1]
    content = _item_content(item).lower()
    for category, words in (
        ("contract", ("master service agreement", "contract", "msa-", "order form")),
        ("exception", ("cfo approved", "one-time", "exception")),
        ("invoice", ("invoice #", "paid for")),
        ("delivery", ("shipment #", "sla penalty", "damaged pallet", "uptime", "sla credit")),
        ("rule", ("human override", "learned rule")),
    ):
        if any(word in content for word in words):
            return category
    return "memory"


def _item_score(item: Any) -> float:
    if not isinstance(item, dict):
        return 0.5
    for key in ("score", "relevance", "similarity", "weight"):
        value = item.get(key)
        if isinstance(value, (int, float)):
            return float(value)
    scores = item.get("scores")
    if isinstance(scores, dict):
        for key in ("final", "score", "combined", "semantic", "reranker"):
            value = scores.get(key)
            if isinstance(value, (int, float)):
                return float(value)
        numbers = [v for v in scores.values() if isinstance(v, (int, float))]
        if numbers:
            return float(max(numbers))
    return 0.5


def normalize_recalled(
    items: list[Any], mirror: MemoryMirror, today: str
) -> list[dict[str, Any]]:
    """Map Hindsight facts back to canonical records (dedupe by memory id)."""
    out: dict[str, dict[str, Any]] = {}
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            item = {"content": str(item)}
        mid = _item_memory_id(item)
        score = _item_score(item)
        record = mirror.get(mid)
        if record is None and mid is None:
            # Recall results from Hindsight carry the original ``document_id``
            # / tags on observations; fall back to matching the text against
            # the canonical mirror so citations stay stable.
            text = _item_content(item).lower()
            hits = [
                rec
                for rec in mirror.records
                if rec.title.lower() in text
                or (rec.date[:10] in text and rec.category[:5] in text)
                or (
                    rec.id == "apex-msa-2026-09"
                    and "1,60,000" in text
                    and ("base" in text or "msa" in text or "contract" in text)
                )
                or (rec.id == "apex-cfo-exception-2026-10" and "22,000" in text)
                or (rec.id == "apex-delivery-sh-449" and "8,000" in text and "sla" in text)
                or (rec.id == "apex-invoice-1102" and "apx-1102" in text)
            ]
            if len(hits) == 1:
                record = hits[0]
        if record is None:
            content = _item_content(item)
            if not content:
                continue
            record = MemoryRecord(
                id=mid or f"recalled-{index + 1}",
                date=_item_date(item, today),
                category=_item_category(item),
                title="Recalled memory",
                content=content,
                source="Hindsight recall",
                tags=_item_tags(item),
                metadata=item.get("metadata") if isinstance(item.get("metadata"), dict) else {},
            )
        existing = out.get(record.id)
        if existing is None or score > float(existing.get("score", 0)):
            out[record.id] = record.to_public(score=score)
    return sorted(out.values(), key=lambda r: (r.get("date", ""), r.get("id", "")))


def _tokens(text: str) -> set[str]:
    return {
        token
        for token in re.findall(r"[a-z0-9]+", text.lower())
        if len(token) > 2 and token not in {"the", "and", "for", "with", "from", "that", "this"}
    }


# ---------------------------------------------------------------------------
# Hindsight provider
# ---------------------------------------------------------------------------


class HindsightMemory:
    provider = "hindsight"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.bank = settings.hindsight_bank_id
        self.base_url = settings.hindsight_base_url.rstrip("/")
        self.client = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=httpx.Timeout(settings.hindsight_timeout_seconds),
            headers={
                "Authorization": f"Bearer {settings.hindsight_api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
        )

    async def close(self) -> None:
        await self.client.aclose()

    def _bank_path(self, suffix: str = "") -> str:
        return f"/v1/default/banks/{self.bank}{suffix}"

    async def _create_bank(self) -> None:
        payload = {
            "name": self.bank,
            "reflect_mission": (
                "You are the accounts-payable memory for VendorTrace. Recall exact "
                "contract terms, approval scope and expiry, paid-invoice line items, "
                "SLA credit agreements and human override rules for vendors."
            ),
            "retain_mission": (
                "Extract durable accounts-payable facts: contract rates and approval "
                "thresholds, one-time exceptions with their exact month, invoice and "
                "payment details, delivery SLA credits with amounts and dates, and "
                "human override rules."
            ),
        }
        response = await self.client.put(self._bank_path(), json=payload)
        if response.status_code in (200, 201, 204, 409):
            return
        # Some deployments accept POST instead of PUT.
        response = await self.client.post(self._bank_path(), json=payload)
        if response.status_code in (200, 201, 204, 409):
            return
        raise HindsightError(
            f"create bank failed ({response.status_code}): {response.text[:240]}"
        )

    async def ensure_bank(self) -> None:
        """Create the bank if it does not exist yet.

        The REST surface exposes ``GET /v1/default/banks`` (with a search
        filter) rather than ``GET /v1/default/banks/{bank_id}``.
        """
        try:
            response = await self.client.get(
                "/v1/default/banks", params={"q": self.bank, "limit": 100}
            )
        except httpx.HTTPError as exc:
            raise HindsightError(f"unreachable: {exc}") from exc
        if response.status_code in (401, 403):
            raise HindsightError(f"authentication failed ({response.status_code})")
        if response.status_code >= 400:
            raise HindsightError(
                f"bank check failed ({response.status_code}): {response.text[:240]}"
            )
        data = _safe_json(response)
        banks = data.get("banks") if isinstance(data, dict) else None
        if isinstance(banks, list):
            for item in banks:
                if isinstance(item, dict) and item.get("bank_id") == self.bank:
                    return
            await self._create_bank()

    async def retain(self, records: list[MemoryRecord]) -> dict[str, Any]:
        items = [record.retain_item() for record in records]
        paths = [self._bank_path("/memories/retain"), self._bank_path("/memories")]
        last_error = "no retain endpoint"
        for path in paths:
            for body in ({"items": items, "async": False}, {"items": items}):
                response = await self.client.post(path, json=body)
                if response.status_code in (404, 405):
                    break
                if response.status_code == 422 and "async" in body:
                    continue
                if response.status_code >= 400:
                    last_error = f"{response.status_code}: {response.text[:240]}"
                    continue
                data = _safe_json(response)
                return {
                    "retained": True,
                    "provider": "hindsight",
                    "items_count": len(items),
                    "operation_id": self._operation_id(data),
                    "endpoint": path,
                }
        # Last resort: one-by-one on the canonical memories endpoint.
        for item in items:
            response = await self.client.post(
                self._bank_path("/memories"), json={"items": [item], "async": False}
            )
            if response.status_code >= 400:
                raise HindsightError(f"retain failed — {last_error}")
        return {
            "retained": True,
            "provider": "hindsight",
            "items_count": len(items),
            "operation_id": None,
            "endpoint": self._bank_path("/memories"),
        }

    @staticmethod
    def _operation_id(data: Any) -> str | None:
        if isinstance(data, dict):
            for key in ("operation_id", "operationId", "id"):
                value = data.get(key)
                if isinstance(value, str) and value:
                    return value
        return None

    async def recall(self, query: str, limit: int = 8) -> list[Any]:
        body = {
            "query": query,
            "budget": "high",
            "max_tokens": 4096,
            "query_timestamp": f"{self.settings.today}T12:00:00Z",
        }
        paths = [self._bank_path("/memories/recall"), self._bank_path("/recall")]
        last_error = "no recall endpoint"
        for path in paths:
            response = await self.client.post(path, json=body)
            if response.status_code in (404, 405):
                continue
            if response.status_code >= 400:
                last_error = f"{response.status_code}: {response.text[:240]}"
                continue
            return extract_items(_safe_json(response))[: max(limit * 3, limit)]
        raise HindsightError(f"recall failed — {last_error}")

    async def reflect(self, query: str) -> str | None:
        body = {"query": query, "budget": "high"}
        paths = [self._bank_path("/memories/reflect"), self._bank_path("/reflect")]
        for path in paths:
            try:
                response = await self.client.post(path, json=body)
            except httpx.HTTPError:
                continue
            if response.status_code in (404, 405):
                continue
            if response.status_code >= 400:
                continue
            data = _safe_json(response)
            if isinstance(data, str) and data.strip():
                return data.strip()
            if isinstance(data, dict):
                for key in ("answer", "reflection", "text", "content", "summary", "response"):
                    value = data.get(key)
                    if isinstance(value, str) and value.strip():
                        return value.strip()
                    if isinstance(value, dict):
                        nested = value.get("text") or value.get("content")
                        if isinstance(nested, str) and nested.strip():
                            return nested.strip()
        return None

    async def reset(self) -> dict[str, Any]:
        deleted: int | None = None
        response = await self.client.delete(self._bank_path())
        if response.status_code < 400:
            data = _safe_json(response)
            if isinstance(data, dict):
                for key in ("deleted_count", "deleted", "count", "memories_deleted"):
                    value = data.get(key)
                    if isinstance(value, int):
                        deleted = value
                        break
        elif response.status_code != 404:
            raise HindsightError(
                f"reset failed ({response.status_code}): {response.text[:240]}"
            )
        await self._create_bank()
        return {"deleted": deleted, "provider": "hindsight"}


# ---------------------------------------------------------------------------
# Local fallback provider
# ---------------------------------------------------------------------------


class FallbackMemory:
    provider = "fallback"

    def __init__(self) -> None:
        self.records: list[MemoryRecord] = []
        self._lock = asyncio.Lock()

    async def retain(self, records: list[MemoryRecord]) -> dict[str, Any]:
        async with self._lock:
            incoming = {r.id: r for r in records}
            self.records = [
                r for r in self.records if r.id not in incoming
            ] + list(records)
        return {
            "retained": True,
            "provider": "fallback",
            "items_count": len(records),
            "operation_id": None,
        }

    async def recall(self, query: str, limit: int = 8) -> list[dict[str, Any]]:
        query_tokens = _tokens(query)
        scored: list[tuple[float, MemoryRecord]] = []
        for record in self.records:
            text = f"{record.title} {record.content} {record.category} {' '.join(record.tags)}"
            tokens = _tokens(text)
            overlap = len(query_tokens & tokens) / max(1, len(query_tokens))
            vendor_tag_tokens: set[str] = set()
            for tag in record.tags:
                if tag.startswith("vendor:"):
                    vendor_tag_tokens |= _tokens(tag.split(":", 1)[1].replace("-", " "))
            vendor_boost = 0.35 if (query_tokens & vendor_tag_tokens) else 0.0
            rule_boost = 0.25 if record.category == "rule" else 0.0
            score = overlap + vendor_boost + rule_boost
            if score > 0.02:
                scored.append((score, record))
        if not scored:
            scored = [(0.01, record) for record in self.records]
        scored.sort(key=lambda pair: (-pair[0], pair[1].date, pair[1].id))
        return [record.to_public(score=score) for score, record in scored[:limit]]

    async def reflect(self, query: str) -> str:
        top = await self.recall(query, limit=3)
        if not top:
            return "No memories retained yet."
        snippets = [f"{item['date']} · {item['title']}" for item in top]
        return "Across the memory timeline: " + "; ".join(snippets) + "."

    async def reset(self) -> dict[str, Any]:
        async with self._lock:
            count = len(self.records)
            self.records = []
        return {"deleted": count, "provider": "fallback"}

    async def close(self) -> None:
        return None


# ---------------------------------------------------------------------------
# Safe wrapper
# ---------------------------------------------------------------------------


class SafeMemory:
    def __init__(
        self,
        settings: Settings,
        mirror: MemoryMirror,
        primary: HindsightMemory | None = None,
    ) -> None:
        self.settings = settings
        self.mirror = mirror
        self.fallback = FallbackMemory()
        self.primary = primary
        self.provider = "hindsight" if primary is not None else "fallback"
        self.fallback_reason: str | None = None

    async def start(self) -> bool:
        if self.primary is not None:
            try:
                await self.primary.ensure_bank()
                self.provider = "hindsight"
                return True
            except Exception as exc:  # noqa: BLE001 - degrade for the demo
                self.fallback_reason = _short_error(exc)
                await self._degrade()
        self.provider = "fallback"
        return False

    async def _degrade(self) -> None:
        if self.primary is not None:
            try:
                await self.primary.close()
            except Exception:  # noqa: BLE001
                pass
        self.primary = None
        self.provider = "fallback"
        self.fallback.records = [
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

    async def retain(self, records: list[MemoryRecord]) -> dict[str, Any]:
        if self.primary is not None:
            try:
                return await self.primary.retain(records)
            except Exception as exc:  # noqa: BLE001
                self.fallback_reason = _short_error(exc)
                await self._degrade()
        return await self.fallback.retain(records)

    async def recall(self, query: str, limit: int = 8) -> list[dict[str, Any]]:
        if self.primary is not None:
            try:
                raw = await self.primary.recall(query, limit=limit)
                return normalize_recalled(raw, self.mirror, self.settings.today)
            except Exception as exc:  # noqa: BLE001
                self.fallback_reason = _short_error(exc)
                await self._degrade()
        return await self.fallback.recall(query, limit=limit)

    async def reflect(self, query: str) -> str | None:
        if self.primary is not None:
            try:
                return await self.primary.reflect(query)
            except Exception as exc:  # noqa: BLE001
                self.fallback_reason = _short_error(exc)
                await self._degrade()
        return await self.fallback.reflect(query)

    async def reset(self) -> dict[str, Any]:
        if self.primary is not None:
            try:
                return await self.primary.reset()
            except Exception as exc:  # noqa: BLE001
                self.fallback_reason = _short_error(exc)
                await self._degrade()
        return await self.fallback.reset()

    async def close(self) -> None:
        if self.primary is not None:
            try:
                await self.primary.close()
            except Exception:  # noqa: BLE001
                pass

    def info(self) -> dict[str, Any]:
        return {
            "provider": self.provider,
            "live": self.provider == "hindsight",
            "bank_id": self.settings.hindsight_bank_id,
            "base_url": self.settings.hindsight_base_url if self.provider == "hindsight" else None,
            "fallback_reason": self.fallback_reason,
            "label": "Hindsight Cloud" if self.provider == "hindsight" else "Local fallback store",
        }


def _short_error(exc: Exception) -> str:
    text = f"{type(exc).__name__}: {exc}"
    return text[:280]
