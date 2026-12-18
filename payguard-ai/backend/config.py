"""Configuration for PayGuard AI.

All values come from environment variables (or ``backend/.env``).  The app is
deliberately usable with *zero* credentials: if Hindsight or Groq keys are
missing, the deterministic fallback engines take over so a live demo never
crashes.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    hindsight_base_url: str = "https://api.hindsight.vectorize.io"
    hindsight_api_key: str = ""
    hindsight_bank_id: str = "payguard_ap_001"
    hindsight_timeout_seconds: float = 35.0
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_fallback_model: str = "qwen/qwen3-32b"
    today: str = "2026-12-17"
    seed_on_start: bool = True
    cors_origins: tuple[str, ...] = (
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    )
    data_dir: Path = BASE_DIR / "data"
    vendor_email: str = "accounts@apexlogistics.example"

    @property
    def hindsight_enabled(self) -> bool:
        return bool(self.hindsight_api_key.strip())

    @property
    def groq_enabled(self) -> bool:
        return bool(self.groq_api_key.strip())

    @classmethod
    def from_env(cls) -> "Settings":
        origins = tuple(
            item.strip()
            for item in os.getenv(
                "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
            ).split(",")
            if item.strip()
        )
        data_dir = Path(
            os.getenv("PAYGUARD_DATA_DIR", str(BASE_DIR / "data"))
        ).expanduser()
        return cls(
            hindsight_base_url=os.getenv(
                "HINDSIGHT_BASE_URL", "https://api.hindsight.vectorize.io"
            ).rstrip("/"),
            hindsight_api_key=os.getenv("HINDSIGHT_API_KEY", "").strip(),
            hindsight_bank_id=os.getenv(
                "HINDSIGHT_BANK_ID", "payguard_ap_001"
            ).strip(),
            hindsight_timeout_seconds=float(
                os.getenv("HINDSIGHT_TIMEOUT_SECONDS", "35")
            ),
            groq_api_key=os.getenv("GROQ_API_KEY", "").strip(),
            groq_model=os.getenv("GROQ_MODEL", "openai/gpt-oss-120b").strip(),
            groq_fallback_model=os.getenv(
                "GROQ_FALLBACK_MODEL", "qwen/qwen3-32b"
            ).strip(),
            today=os.getenv("PAYGUARD_TODAY", "2026-12-17").strip(),
            seed_on_start=_as_bool(os.getenv("SEED_ON_START"), True),
            cors_origins=origins or cls.cors_origins,
            data_dir=data_dir,
            vendor_email=os.getenv(
                "VENDOR_EMAIL", "accounts@apexlogistics.example"
            ).strip(),
        )
