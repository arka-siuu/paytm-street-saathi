"""Application configuration loaded from environment variables.

A `.env` file at the repo root is read once at import time. Variables already
set in the real environment always win over values in `.env`.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def load_env_file(path: Path = BASE_DIR / ".env") -> None:
    """Minimal .env loader (KEY=VALUE lines, '#' comments, optional quotes)."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[len("export "):]
        key, _, value = line.partition("=")
        key, value = key.strip(), value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        if key and key not in os.environ:
            os.environ[key] = value


load_env_file()


@dataclass(frozen=True)
class Settings:
    google_api_key: str = os.getenv("GOOGLE_API_KEY", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    sarvam_api_key: str = os.getenv("SARVAM_API_KEY", "")
    sarvam_stt_model: str = os.getenv("SARVAM_STT_MODEL", "saarika:v2.5")
    openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "")
    openrouter_model: str = os.getenv("OPENROUTER_MODEL", "google/gemini-3.1-flash-lite")
    openrouter_stt_model: str = os.getenv("OPENROUTER_STT_MODEL", "")
    ollama_url: str = os.getenv("OLLAMA_URL", "http://127.0.0.1:11434")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b")
    ollama_num_thread: int = int(os.getenv("OLLAMA_NUM_THREAD", "4"))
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


def _secret(name: str) -> str:
    """Read an API key, treating template placeholders like 'your_gemini_api_key_here' as unset."""
    value = os.getenv(name, "").strip()
    if value.lower().startswith("your_") or value.lower().endswith("_here"):
        return ""
    return value


def get_settings() -> Settings:
    return Settings(
        google_api_key=_secret("GOOGLE_API_KEY"),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        sarvam_api_key=_secret("SARVAM_API_KEY"),
        sarvam_stt_model=os.getenv("SARVAM_STT_MODEL", "saarika:v2.5"),
        openrouter_api_key=_secret("OPENROUTER_API_KEY"),
        openrouter_model=os.getenv("OPENROUTER_MODEL", "google/gemini-3.1-flash-lite"),
        openrouter_stt_model=os.getenv("OPENROUTER_STT_MODEL", ""),
        ollama_url=os.getenv("OLLAMA_URL", "http://127.0.0.1:11434"),
        ollama_model=os.getenv("OLLAMA_MODEL", "qwen2.5:1.5b"),
        ollama_num_thread=int(os.getenv("OLLAMA_NUM_THREAD", "4")),
        llm_provider=os.getenv("LLM_PROVIDER", "gemini"),
        stt_provider=os.getenv("STT_PROVIDER", "gemini"),
        paytm_adapter_mode=os.getenv("PAYTM_ADAPTER_MODE", "mock"),
        database_path=Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "data" / "street_saathi.db"))),
        tmp_audio_dir=BASE_DIR / "tmp_audio",
        hackathon_budget_cap_inr=float(os.getenv("HACKATHON_BUDGET_CAP_INR", "10000.0")),
        max_cost_per_close_inr=float(os.getenv("MAX_COST_PER_CLOSE_INR", "5.0")),
    )
