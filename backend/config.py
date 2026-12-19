"""Application configuration loaded exclusively from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Settings:
    google_api_key: str = os.getenv("GOOGLE_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    sarvam_api_key: str = os.getenv("SARVAM_API_KEY", "")
    llm_provider: str = os.getenv("LLM_PROVIDER", "gemini")
    stt_provider: str = os.getenv("STT_PROVIDER", "gemini")
    paytm_adapter_mode: str = os.getenv("PAYTM_ADAPTER_MODE", "mock")
    database_path: Path = Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "data" / "street_saathi.db")))
    tmp_audio_dir: Path = BASE_DIR / "tmp_audio"
    hackathon_budget_cap_inr: float = float(os.getenv("HACKATHON_BUDGET_CAP_INR", "10000.0"))
    max_cost_per_close_inr: float = float(os.getenv("MAX_COST_PER_CLOSE_INR", "5.0"))
    # Approximate INR pricing for Gemini 2.5 Flash (fact: ~$0.15/1M input, ~$0.60/1M output; USD/INR ~86)
    input_token_cost_inr: float = 0.0000129   # ₹12.90 per 1M input tokens
    output_token_cost_inr: float = 0.0000516  # ₹51.60 per 1M output tokens
    audio_second_cost_inr: float = 0.0025     # ~₹0.0025 per second of audio


def get_settings() -> Settings:
    return Settings(
        google_api_key=os.getenv("GOOGLE_API_KEY", ""),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        sarvam_api_key=os.getenv("SARVAM_API_KEY", ""),
        llm_provider=os.getenv("LLM_PROVIDER", "gemini"),
        stt_provider=os.getenv("STT_PROVIDER", "gemini"),
        paytm_adapter_mode=os.getenv("PAYTM_ADAPTER_MODE", "mock"),
        database_path=Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "data" / "street_saathi.db"))),
        tmp_audio_dir=BASE_DIR / "tmp_audio",
        hackathon_budget_cap_inr=float(os.getenv("HACKATHON_BUDGET_CAP_INR", "10000.0")),
        max_cost_per_close_inr=float(os.getenv("MAX_COST_PER_CLOSE_INR", "5.0")),
    )
