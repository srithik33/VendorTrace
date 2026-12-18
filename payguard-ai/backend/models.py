"""Pydantic request models with defensive, demo-friendly validation."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


class LineItemInput(BaseModel):
    model_config = ConfigDict(extra="allow")

    description: str = ""
    amount: float | None = None
    quantity: float | None = None
    unit_price: float | None = None

    @field_validator("description", mode="before")
    @classmethod
    def _description(cls, value: Any) -> str:
        if value is None:
            return ""
        return str(value)


class InvoiceRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    invoice_id: str = Field(min_length=1, max_length=80)
    vendor: str = Field(
        default="Apex Logistics Pvt. Ltd.", min_length=1, max_length=140
    )
    amount: float = Field(gt=0, le=100_000_000)
    line_items: list[LineItemInput | str] | str | None = None
    use_hindsight: bool = True
    auto_pilot: bool = True
    invoice_date: str | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("invoice_id", "vendor", mode="before")
    @classmethod
    def _strip(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("invoice_date", mode="before")
    @classmethod
    def _date(cls, value: Any) -> str | None:
        if value in (None, ""):
            return None
        return str(value).strip()[:10]


class LearnRuleRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    rule_text: str = Field(min_length=3, max_length=1200)
    category: str = Field(default="Human Override", max_length=60)

    @field_validator("rule_text", "category", mode="before")
    @classmethod
    def _strip(cls, value: Any) -> str:
        return str(value or "").strip()


class ResetRequest(BaseModel):
    model_config = ConfigDict(extra="allow")

    reseed: bool = True
